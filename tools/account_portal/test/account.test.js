import assert from 'node:assert/strict';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';

import { PASSWORD, seededDb, withServer } from '../testing/helpers.js';

const NEW_PASSWORD = 'Br4ndNew-Pass';

function hashOf(pool, login) {
    return pool.accounts.find((row) => row.login === login).password;
}

test('password change: full flow', async () => {
    await withServer({}, async ({ client, pool }) => {
        const browser = client();
        const otherDevice = client();
        await browser.login('Alice');
        await otherDevice.login('Alice');
        const before = hashOf(pool, 'Alice');
        const sidBefore = browser.cookies.get('portal_sid');

        const res = await browser.post('/account/password', { current: PASSWORD, password: NEW_PASSWORD, confirm: NEW_PASSWORD }, { from: '/account' });
        assert.equal(res.status, 303);
        assert.equal(res.location, '/account');

        // Stored exactly like the login server stores it: "$2a$", cost 12, 60 characters
        const after = hashOf(pool, 'Alice');
        assert.notEqual(after, before);
        assert.match(after, /^\$2a\$12\$[./A-Za-z0-9]{53}$/);
        assert.equal(await bcrypt.compare(NEW_PASSWORD, after), true);
        assert.equal(await bcrypt.compare(PASSWORD, after), false);

        // Nobody else's password moved
        assert.equal(await bcrypt.compare(PASSWORD, hashOf(pool, 'Bob')), true);

        // This browser stays signed in under a new session id; the other device is signed out
        assert.notEqual(browser.cookies.get('portal_sid'), sidBefore);
        const page = await browser.get('/account');
        assert.equal(page.status, 200);
        assert.match(page.body, /Your password has been changed/);
        assert.equal((await otherDevice.get('/account')).status, 303);

        // The old password no longer signs in, the new one does
        assert.equal((await client().login('Alice', PASSWORD)).status, 401);
        assert.equal((await client().login('Alice', NEW_PASSWORD)).status, 303);
    });
});

test('password change: bad input changes nothing', async () => {
    await withServer({}, async ({ client, pool }) => {
        const browser = client();
        await browser.login('Alice');
        const before = hashOf(pool, 'Alice');
        const attempt = (fields) => browser.post('/account/password', fields, { from: '/account' });

        const cases = [
            [{ current: 'wrong-current', password: NEW_PASSWORD, confirm: NEW_PASSWORD }, /current password is not correct/],
            [{ current: PASSWORD, password: NEW_PASSWORD, confirm: 'different-one' }, /Passwords do not match/],
            [{ current: PASSWORD, password: 'short', confirm: 'short' }, /must be 8 to 32 characters/],
            [{ current: PASSWORD, password: 'a'.repeat(33), confirm: 'a'.repeat(33) }, /must be 8 to 32 characters/],
            [{ current: PASSWORD, password: 'has a space in it', confirm: 'has a space in it' }, /with no spaces/],
            [{ current: PASSWORD, password: PASSWORD, confirm: PASSWORD }, /different from the current/],
        ];
        for (const [fields, message] of cases) {
            const res = await attempt(fields);
            assert.equal(res.status, 400);
            assert.match(res.body, message);
        }
        assert.equal(hashOf(pool, 'Alice'), before);
    });
});

test('password change: needs a session and a csrf token', async () => {
    await withServer({}, async ({ client, pool }) => {
        const before = hashOf(pool, 'Alice');
        const fields = { current: PASSWORD, password: NEW_PASSWORD, confirm: NEW_PASSWORD };

        const anonymous = await client().post('/account/password', fields, { from: '/login' });
        assert.equal(anonymous.status, 303);
        assert.equal(anonymous.location, '/login');

        const browser = client();
        await browser.login('Alice');
        assert.equal((await browser.post('/account/password', fields, { csrf: false })).status, 403);

        // A token from another visitor's session is no good either
        const bob = client();
        await bob.login('Bob');
        const bobToken = /name="_csrf" value="([^"]+)"/.exec((await bob.get('/account')).body)[1];
        const stolen = await browser.request('/account/password', {
            method: 'POST',
            body: new URLSearchParams({ ...fields, _csrf: bobToken }),
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        });
        assert.equal(stolen.status, 403);

        assert.equal(hashOf(pool, 'Alice'), before);
    });
});

test('password change: only ever touches the signed-in account', async () => {
    await withServer({}, async ({ client, pool }) => {
        const browser = client();
        await browser.login('Bob');
        const aliceBefore = hashOf(pool, 'Alice');

        // Extra fields naming another account are ignored
        const res = await browser.post(
            '/account/password',
            { current: PASSWORD, password: NEW_PASSWORD, confirm: NEW_PASSWORD, id: '1000', accountId: '1000', accid: '1000', username: 'Alice', login: 'Alice' },
            { from: '/account' },
        );
        assert.equal(res.status, 303);
        assert.equal(hashOf(pool, 'Alice'), aliceBefore);
        assert.equal(await bcrypt.compare(NEW_PASSWORD, hashOf(pool, 'Bob')), true);

        const update = pool.statements.filter((entry) => entry.sql.startsWith('UPDATE accounts SET password'));
        assert.equal(update.length, 1);
        assert.equal(update[0].params[1], 1001);
    });
});

test('password change: repeated wrong guesses are rate limited', async () => {
    await withServer({}, async ({ client, pool }) => {
        const browser = client();
        await browser.login('Alice');
        const before = hashOf(pool, 'Alice');
        let last;
        for (let i = 0; i < 9; i++) {
            last = await browser.post('/account/password', { current: `guess-${i}`, password: NEW_PASSWORD, confirm: NEW_PASSWORD }, { from: '/account' });
        }
        assert.equal(last.status, 429);
        const blocked = await browser.post('/account/password', { current: PASSWORD, password: NEW_PASSWORD, confirm: NEW_PASSWORD }, { from: '/account' });
        assert.equal(blocked.status, 429);
        assert.equal(hashOf(pool, 'Alice'), before);
    });
});

test('email change: needs the current password and a valid address', async () => {
    await withServer({}, async ({ client, pool }) => {
        const browser = client();
        await browser.login('Alice');
        const row = pool.accounts.find((entry) => entry.login === 'Alice');
        const attempt = (fields, csrf = true) => browser.post('/account/email', fields, { from: '/account', csrf });

        assert.equal((await attempt({ email: 'alice@example.com', 'email-password': 'wrong' })).status, 400);
        assert.equal((await attempt({ email: 'not-an-email', 'email-password': PASSWORD })).status, 400);
        assert.equal((await attempt({ email: 'alice@example.com', 'email-password': PASSWORD }, false)).status, 403);
        assert.equal(row.current_email, '');

        const ok = await attempt({ email: 'alice@example.com', 'email-password': PASSWORD });
        assert.equal(ok.status, 303);
        assert.equal(row.current_email, 'alice@example.com');
        assert.equal(row.registration_email, ''); // the original address is kept as it was
        assert.equal(pool.accounts.find((entry) => entry.login === 'Bob').current_email, '');
        assert.match((await browser.get('/account')).body, /alice@example\.com/);

        const cleared = await attempt({ email: '', 'email-password': PASSWORD });
        assert.equal(cleared.status, 303);
        assert.equal(row.current_email, '');
    });
});

test('account page shows only this account', async () => {
    const pool = seededDb();
    pool.accounts.find((row) => row.login === 'Bob').current_email = 'bob-private@example.com';
    await withServer({ pool }, async ({ client }) => {
        const browser = client();
        await browser.login('Alice');
        const page = await browser.get('/account');
        assert.match(page.body, /Alice/);
        assert.match(page.body, /Althea/);
        assert.doesNotMatch(page.body, /bob-private|Bobson/);
        assert.doesNotMatch(page.body, /\$2a\$/);
    });
});
