import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FailureTracker, generateTotp, SessionStore, verifyTotp } from '../src/security.js';
import { account, PASSWORD, seededDb, withServer } from '../testing/helpers.js';

const TOTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"

test('totp matches the RFC 6238 test vector and allows one step of drift', () => {
    assert.equal(generateTotp(TOTP_SECRET, 59), '287082');
    assert.equal(generateTotp(TOTP_SECRET, 1111111109), '081804');
    const now = 1111111109 * 1000;
    assert.equal(verifyTotp(TOTP_SECRET, '081804', now), true);
    assert.equal(verifyTotp(TOTP_SECRET, '081804', now + 30 * 1000), true);
    assert.equal(verifyTotp(TOTP_SECRET, '081804', now + 90 * 1000), false);
    assert.equal(verifyTotp(TOTP_SECRET, '000000', now), false);
    assert.equal(verifyTotp(TOTP_SECRET, 'abcdef', now), false);
    assert.equal(verifyTotp('not base32 !', '081804', now), false);
});

test('session store expires idle and old sessions', () => {
    const store = new SessionStore({ idleMs: 1000, maxAgeMs: 5000 });
    const { id, session } = store.create({ accountId: 7 }, 0);
    assert.ok(session.csrf.length >= 32);
    assert.equal(store.get(id, 500).accountId, 7);
    assert.equal(store.get(id, 1400).accountId, 7); // activity at 500 moved the idle window
    assert.equal(store.get(id, 2500), undefined);
    assert.equal(store.get(id, 2600), undefined);

    const long = store.create({ accountId: 8 }, 0);
    for (let t = 900; t <= 4500; t += 900) {
        assert.ok(store.get(long.id, t));
    }
    assert.equal(store.get(long.id, 5100), undefined); // fixed lifetime reached

    assert.equal(store.get('nope'), undefined);
    assert.equal(store.get(undefined), undefined);
});

test('session store ends the other sessions of an account', () => {
    const store = new SessionStore();
    const a = store.create({ accountId: 1 });
    const b = store.create({ accountId: 1 });
    const c = store.create({ accountId: 2 });
    store.destroyForAccount(1, a.id);
    assert.ok(store.get(a.id));
    assert.equal(store.get(b.id), undefined);
    assert.ok(store.get(c.id));
});

test('failure tracker locks after the limit and unlocks after the window', () => {
    const tracker = new FailureTracker({ limit: 2, windowMs: 1000 });
    tracker.recordFailure('bob', 0);
    assert.equal(tracker.isLocked('bob', 10), false);
    tracker.recordFailure('bob', 20);
    assert.equal(tracker.isLocked('bob', 30), true);
    assert.equal(tracker.isLocked('alice', 30), false);
    assert.equal(tracker.isLocked('bob', 1100), false);
});

test('sign in: wrong password is refused, right password starts a session', async () => {
    await withServer({}, async ({ client }) => {
        const browser = client();

        const wrong = await browser.login('Alice', 'not-the-password');
        assert.equal(wrong.status, 401);
        assert.match(wrong.body, /Wrong username or password/);
        assert.equal(browser.cookies.has('portal_sid'), false);
        assert.equal((await browser.get('/characters')).status, 303);

        const unknown = await browser.login('Nobody');
        assert.equal(unknown.status, 401);
        assert.match(unknown.body, /Wrong username or password/);

        const ok = await browser.login('alice'); // names are not case sensitive, as in the game
        assert.equal(ok.status, 303);
        assert.equal(ok.location, '/characters');

        const cookie = browser.setCookies.find((line) => line.startsWith('portal_sid='));
        assert.match(cookie, /HttpOnly/i);
        assert.match(cookie, /SameSite=Lax/i);
        assert.doesNotMatch(cookie, /Secure/i); // plain http in this test

        const page = await browser.get('/characters');
        assert.equal(page.status, 200);
        assert.match(page.body, /Althea/);
        assert.equal(page.headers.get('cache-control'), 'no-store');
    });
});

test('sign in: session cookie is marked secure behind https', async () => {
    await withServer({ config: { trustProxy: 1 } }, async ({ base }) => {
        const page = await fetch(`${base}/login`, { headers: { 'X-Forwarded-Proto': 'https' } });
        const csrfCookie = page.headers.getSetCookie().find((line) => line.startsWith('portal_csrf='));
        assert.match(csrfCookie, /Secure/i);
        assert.match(csrfCookie, /HttpOnly/i);
        const token = /name="_csrf" value="([^"]+)"/.exec(await page.text())[1];
        const res = await fetch(`${base}/login`, {
            method: 'POST',
            redirect: 'manual',
            headers: { 'X-Forwarded-Proto': 'https', 'Content-Type': 'application/x-www-form-urlencoded', Cookie: csrfCookie.split(';')[0] },
            body: new URLSearchParams({ username: 'Alice', password: PASSWORD, _csrf: token }),
        });
        assert.equal(res.status, 303);
        assert.match(res.headers.getSetCookie().find((line) => line.startsWith('portal_sid=')), /Secure/i);
    });
});

test('sign in: banned, inactive and legacy accounts are refused', async () => {
    const pool = seededDb();
    pool.accounts.push(account(2000, 'Banned', { status: 2 }));
    pool.accounts.push(account(2001, 'BannedToo', { status: 3 }));
    pool.accounts.push(account(2002, 'Inactive', { status: 0 }));
    pool.accounts.push(account(2003, 'Legacy', { password: '*2470C0C06DEE42FD1618BB99005ADCA2EC9D1E19' }));
    await withServer({ pool, config: { loginAttempts: 50 } }, async ({ client }) => {
        for (const name of ['Banned', 'BannedToo', 'Inactive']) {
            const browser = client();
            const res = await browser.login(name);
            assert.equal(res.status, 403, name);
            assert.match(res.body, /cannot sign in/);
            assert.equal(browser.cookies.has('portal_sid'), false);
        }
        const legacy = await client().login('Legacy', 'password');
        assert.equal(legacy.status, 401);
    });
});

test('sign in: a ban ends a session that is already open', async () => {
    await withServer({}, async ({ client, pool }) => {
        const browser = client();
        await browser.login('Alice');
        assert.equal((await browser.get('/account')).status, 200);
        pool.accounts.find((row) => row.login === 'Alice').status = 2;
        const after = await browser.get('/account');
        assert.equal(after.status, 303);
        assert.equal(after.location, '/login');
        assert.equal((await browser.get('/characters')).status, 303);
    });
});

test('sign in: needs a valid csrf token', async () => {
    await withServer({}, async ({ client }) => {
        const browser = client();
        const missing = await browser.post('/login', { username: 'Alice', password: PASSWORD }, { csrf: false });
        assert.equal(missing.status, 403);

        await browser.get('/login'); // sets the cookie
        const forged = await browser.request('/login', {
            method: 'POST',
            body: new URLSearchParams({ username: 'Alice', password: PASSWORD, _csrf: '1.2.3' }),
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        });
        assert.equal(forged.status, 403);
        assert.equal(browser.cookies.has('portal_sid'), false);
    });
});

test('sign in: attempts are rate limited per address and per name', async () => {
    await withServer({ config: { loginAttempts: 3 } }, async ({ client }) => {
        const browser = client();
        for (let i = 0; i < 3; i++) {
            assert.equal((await browser.login('Alice', `wrong-${i}`)).status, 401);
        }
        // Even the right password is refused once the limit is reached
        const locked = await browser.login('Alice');
        assert.equal(locked.status, 429);
        assert.match(locked.body, /Too many sign-in attempts/);
        assert.equal(browser.cookies.has('portal_sid'), false);
    });
});

test('sign in: accounts with an authenticator need its code', async () => {
    const pool = seededDb({ totp: [{ accid: 1000, secret: TOTP_SECRET, recovery_code: 'X', validated: 1 }] });
    await withServer({ pool }, async ({ client }) => {
        const browser = client();
        const step = await browser.login('Alice');
        assert.equal(step.status, 200);
        assert.match(step.body, /name="otp"/);
        assert.equal(browser.cookies.has('portal_sid'), false);

        const bad = await browser.login('Alice', PASSWORD, { otp: '000000' });
        assert.equal(bad.status, 401);

        const code = generateTotp(TOTP_SECRET, Math.floor(Date.now() / 1000));
        const ok = await browser.login('Alice', PASSWORD, { otp: code });
        assert.equal(ok.status, 303);
    });
});

test('sign in: only local pages are accepted as the return address', async () => {
    await withServer({}, async ({ client }) => {
        const gate = await client().get('/account');
        assert.equal(gate.location, '/login?next=%2Faccount');

        const local = await client().login('Alice', PASSWORD, { next: '/account' });
        assert.equal(local.location, '/account');

        for (const next of ['https://evil.example/', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
            const res = await client().login('Alice', PASSWORD, { next });
            assert.equal(res.location, '/characters', next);
        }
    });
});

test('sign out ends the session and needs the csrf token', async () => {
    await withServer({}, async ({ client }) => {
        const browser = client();
        await browser.login('Alice');

        const forged = await browser.post('/logout', {}, { csrf: false });
        assert.equal(forged.status, 403);
        assert.equal((await browser.get('/characters')).status, 200);

        const sid = browser.cookies.get('portal_sid');
        const out = await browser.post('/logout', {}, { from: '/characters' });
        assert.equal(out.status, 303);
        assert.equal(out.location, '/login?out=1');

        // The old cookie value is dead on the server, not just removed from the browser
        browser.cookies.set('portal_sid', sid);
        assert.equal((await browser.get('/characters')).status, 303);
    });
});

test('sign in gives the session a new id each time', async () => {
    await withServer({}, async ({ client }) => {
        const browser = client();
        await browser.login('Alice');
        const first = browser.cookies.get('portal_sid');
        await browser.post('/logout', {}, { from: '/characters' });
        await browser.login('Alice');
        assert.notEqual(browser.cookies.get('portal_sid'), first);
    });
});

test('passwords never reach the page or the log', async () => {
    const lines = [];
    const original = { log: console.log, warn: console.warn, error: console.error };
    for (const level of Object.keys(original)) {
        console[level] = (...args) => lines.push(args.join(' '));
    }
    try {
        await withServer({}, async ({ client }) => {
            const browser = client();
            const wrong = await browser.login('Alice', 'Wr0ng-Secret-Value');
            assert.doesNotMatch(wrong.body, /Wr0ng-Secret-Value/);
            await browser.login('Alice');
            const res = await browser.post('/account/password', { current: PASSWORD, password: 'N3w-Secret-Value', confirm: 'N3w-Secret-Value' }, { from: '/account' });
            assert.equal(res.status, 303);
        });
    } finally {
        Object.assign(console, original);
    }
    const all = lines.join('\n');
    assert.match(all, /Signed in: <Alice>/);
    assert.match(all, /Password changed: <Alice>/);
    assert.doesNotMatch(all, /Wr0ng-Secret-Value|N3w-Secret-Value|Sup3rSecret/);
    assert.doesNotMatch(all, /\$2a\$/);
});
