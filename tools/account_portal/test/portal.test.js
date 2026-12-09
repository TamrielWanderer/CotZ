import assert from 'node:assert/strict';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';

import { createAccount, hashPassword, UsernameTakenError } from '../src/accounts.js';
import { createApp } from '../src/app.js';
import { dbSecurityOptions } from '../src/config.js';
import { issueCsrfToken, verifyCsrfToken } from '../src/security.js';
import { validateSignup } from '../src/validation.js';

const good = { username: 'Tarutaru_01', password: 'Sup3rSecret!', confirm: 'Sup3rSecret!', email: '' };

test('validation accepts a normal signup', () => {
    assert.equal(validateSignup(good).ok, true);
});

test('validation rejects bad input', () => {
    assert.ok(validateSignup({ ...good, username: 'ab' }).errors.username);
    assert.ok(validateSignup({ ...good, username: 'a'.repeat(17) }).errors.username);
    assert.ok(validateSignup({ ...good, username: "bob'; --" }).errors.username);
    assert.ok(validateSignup({ ...good, password: 'short', confirm: 'short' }).errors.password);
    assert.ok(validateSignup({ ...good, password: 'a'.repeat(33), confirm: 'a'.repeat(33) }).errors.password);
    assert.ok(validateSignup({ ...good, password: 'has a space', confirm: 'has a space' }).errors.password);
    assert.ok(validateSignup({ ...good, confirm: 'different1' }).errors.confirm);
    assert.ok(validateSignup({ ...good, email: 'nope' }).errors.email);
    assert.ok(validateSignup({ username: 5, password: null }).errors.username);
});

test('password hash matches what the login server stores', async () => {
    const hash = await hashPassword('Sup3rSecret!');
    assert.match(hash, /^\$2a\$12\$/);
    assert.equal(hash.length, 60); // fits accounts.password varchar(64)
    assert.equal(await bcrypt.compare('Sup3rSecret!', hash), true);
    assert.equal(await bcrypt.compare('wrong', hash), false);
});

test('csrf tokens verify, expire and resist tampering', () => {
    const token = issueCsrfToken('secret', 1000);
    assert.equal(verifyCsrfToken('secret', token, 2000), true);
    assert.equal(verifyCsrfToken('other', token, 2000), false);
    assert.equal(verifyCsrfToken('secret', token, 1000 + 3 * 60 * 60 * 1000), false);
    assert.equal(verifyCsrfToken('secret', token.replace(/^\d+/, '99999999999999'), 2000), false);
    assert.equal(verifyCsrfToken('secret', undefined), false);
});

// Minimal stand-in for a mysql2 pool backed by an in-memory accounts list.
function fakePool(rows = []) {
    const conn = {
        async query(sql) {
            if (sql.includes('GET_LOCK')) return [[{ got: 1 }]];
            if (sql.includes('RELEASE_LOCK')) return [[{}]];
            if (sql.includes('MAX(id)')) return [[{ max_id: rows.reduce((m, r) => Math.max(m, r.id), 0) }]];
            throw new Error(`unexpected query: ${sql}`);
        },
        async execute(sql, params) {
            if (sql.startsWith('SELECT id FROM accounts')) {
                return [rows.filter((r) => r.login.toLowerCase() === params[0].toLowerCase())];
            }
            if (sql.startsWith('INSERT INTO accounts')) {
                const [id, login, password, current_email, registration_email, status, priv] = params;
                rows.push({ id, login, password, current_email, registration_email, status, priv });
                return [{ affectedRows: 1 }];
            }
            throw new Error(`unexpected statement: ${sql}`);
        },
        release() {},
    };
    return { rows, getConnection: async () => conn };
}

test('createAccount starts ids at 1000 and then increments', async () => {
    const pool = fakePool();
    assert.equal((await createAccount(pool, { username: 'first', password: 'Sup3rSecret!' })).id, 1000);
    assert.equal((await createAccount(pool, { username: 'second', password: 'Sup3rSecret!' })).id, 1001);
    assert.equal(pool.rows[0].status, 1);
    assert.equal(pool.rows[0].priv, 1);
    assert.match(pool.rows[0].password, /^\$2a\$12\$/);
});

test('createAccount refuses a taken name, ignoring case', async () => {
    const pool = fakePool([{ id: 1000, login: 'Shantotto' }]);
    await assert.rejects(createAccount(pool, { username: 'shantotto', password: 'Sup3rSecret!' }), UsernameTakenError);
    assert.equal(pool.rows.length, 1);
});

async function withServer(options, fn) {
    const config = { secret: 'test-secret', serverName: 'Test', trustProxy: 0, signupsPerHour: 2, turnstileSiteKey: '', turnstileSecretKey: '', ...options.config };
    const pool = options.pool ?? fakePool();
    const app = createApp({ config, pool, verifyTurnstile: options.verifyTurnstile });
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const { csrfToken } = await (await fetch(`${base}/api/config`)).json();
    const post = (body, token = csrfToken) =>
        fetch(`${base}/api/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'X-CSRF-Token': token, Cookie: `portal_csrf=${encodeURIComponent(token)}` } : {}),
            },
            body: JSON.stringify(body),
        });
    try {
        await fn({ base, post, pool });
    } finally {
        server.close();
    }
}

test('http: full signup flow', async () => {
    await withServer({}, async ({ base, post, pool }) => {
        const page = await fetch(base);
        assert.equal(page.status, 200);
        assert.match(await page.text(), /Create your account/);
        assert.ok(page.headers.get('content-security-policy'));

        const created = await post(good);
        assert.equal(created.status, 201);
        assert.equal(pool.rows.length, 1);
        assert.equal(pool.rows[0].login, 'Tarutaru_01');

        const taken = await post({ ...good, username: 'tarutaru_01' });
        assert.equal(taken.status, 409);

        const invalid = await post({ ...good, username: 'x' });
        assert.equal(invalid.status, 400);
        assert.ok((await invalid.json()).fields.username);
    });
});

test('http: rejects missing or forged csrf token', async () => {
    await withServer({}, async ({ post, pool }) => {
        assert.equal((await post(good, null)).status, 403);
        assert.equal((await post(good, '1.2.3')).status, 403);
        assert.equal(pool.rows.length, 0);
    });
});

test('http: honeypot blocks bots', async () => {
    await withServer({}, async ({ post, pool }) => {
        assert.equal((await post({ ...good, website: 'http://spam.example' })).status, 400);
        assert.equal(pool.rows.length, 0);
    });
});

test('http: captcha is enforced when configured', async () => {
    const verifyTurnstile = async (secret, token) => token === 'pass';
    const config = { turnstileSiteKey: 'site', turnstileSecretKey: 'secret' };
    await withServer({ config, verifyTurnstile }, async ({ post, pool }) => {
        assert.equal((await post({ ...good, captcha: 'fail' })).status, 400);
        assert.equal(pool.rows.length, 0);
        assert.equal((await post({ ...good, captcha: 'pass' })).status, 201);
    });
});

test('http: signups per address are rate limited', async () => {
    await withServer({}, async ({ post }) => {
        assert.equal((await post({ ...good, username: 'one_1' })).status, 201);
        assert.equal((await post({ ...good, username: 'two_2' })).status, 201);
        assert.equal((await post({ ...good, username: 'three_3' })).status, 429);
    });
});

test('database security options', () => {
    assert.deepEqual(dbSecurityOptions({}, '127.0.0.1'), { allowPublicKeyRetrieval: true });
    assert.deepEqual(dbSecurityOptions({}, 'localhost'), { allowPublicKeyRetrieval: true });
    assert.deepEqual(dbSecurityOptions({}, 'db.example.com'), { allowPublicKeyRetrieval: false });
    assert.deepEqual(dbSecurityOptions({ XI_NETWORK_SQL_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true' }, 'database'), {
        allowPublicKeyRetrieval: true,
    });
    assert.deepEqual(dbSecurityOptions({ XI_NETWORK_SQL_ALLOW_PUBLIC_KEY_RETRIEVAL: 'false' }, '127.0.0.1'), {});
    assert.deepEqual(dbSecurityOptions({ XI_NETWORK_SQL_TLS: 'on' }, 'db.example.com').ssl, { rejectUnauthorized: false });
    assert.deepEqual(dbSecurityOptions({ XI_NETWORK_SQL_TLS: 'verify' }, 'db.example.com').ssl, { rejectUnauthorized: true });
    assert.throws(() => dbSecurityOptions({ XI_NETWORK_SQL_TLS: 'maybe' }, 'x'));
});
