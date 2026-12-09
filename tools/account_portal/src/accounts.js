import bcrypt from 'bcryptjs';

import { verifyTotp as defaultVerifyTotp } from './security.js';

// Values from src/login/auth_session.h
const ACCOUNT_STATUS_NORMAL = 1;
const ACCOUNT_STATUS_BANNED = 2;
const ACCOUNT_PRIVILEGE_USER = 1;
const MIN_ACCOUNT_ID = 1000;
const BCRYPT_COST = 12; // same work factor as the server's BCrypt::generateHash

export class UsernameTakenError extends Error {
    constructor() {
        super('Username is already taken');
        this.name = 'UsernameTakenError';
    }
}

// The login server hashes with libbcrypt, which writes "$2a$" hashes.
// bcryptjs writes "$2b$"; the two are the same algorithm, so the prefix is
// rewritten to match exactly what the server itself would have stored.
export async function hashPassword(password) {
    const hash = await bcrypt.hash(password, BCRYPT_COST);
    return hash.replace(/^\$2[aby]\$/, '$2a$');
}

// Creates an account the same way the login server's LOGIN_CREATE does:
// next free id (never below 1000), bcrypt password, normal status, user privilege.
export async function createAccount(pool, { username, password, email = '' }) {
    const passwordHash = await hashPassword(password);
    const conn = await pool.getConnection();
    let locked = false;

    try {
        // Serialise portal signups so two requests cannot pick the same id or name.
        const [lockRows] = await conn.query("SELECT GET_LOCK('xi_account_portal_create', 10) AS got");
        locked = Number(lockRows[0]?.got) === 1;
        if (!locked) {
            throw new Error('Could not obtain the account creation lock');
        }

        // The accounts table uses a case-insensitive collation, so "Bob" and "bob" collide here.
        const [existing] = await conn.execute('SELECT id FROM accounts WHERE login = ? LIMIT 1', [username]);
        if (existing.length > 0) {
            throw new UsernameTakenError();
        }

        // The game loader can still create accounts at the same moment, so retry on an id clash.
        for (let attempt = 0; attempt < 5; attempt++) {
            const [maxRows] = await conn.query('SELECT COALESCE(MAX(id), 0) AS max_id FROM accounts');
            const id = Math.max(Number(maxRows[0].max_id) + 1, MIN_ACCOUNT_ID);

            try {
                await conn.execute(
                    'INSERT INTO accounts (id, login, password, current_email, registration_email, timecreate, timelastmodify, status, priv) ' +
                        'VALUES (?, ?, ?, ?, ?, NOW(), NOW(), ?, ?)',
                    [id, username, passwordHash, email, email, ACCOUNT_STATUS_NORMAL, ACCOUNT_PRIVILEGE_USER],
                );
                return { id, username };
            } catch (err) {
                if (err?.code !== 'ER_DUP_ENTRY') {
                    throw err;
                }
            }
        }

        throw new Error('Could not allocate an account id');
    } finally {
        if (locked) {
            await conn.query("SELECT RELEASE_LOCK('xi_account_portal_create')").catch(() => {});
        }
        conn.release();
    }
}

// A valid hash of a random string. Compared against when the account does not
// exist, so that a wrong name takes as long to reject as a wrong password.
const DUMMY_HASH = '$2a$12$wT/Kt8Qj..vx37CWiwKPfueioNx7Gx1IR7E01xAwdADlZOD4tyBRm';

const BCRYPT_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

// Checks a sign-in the way the login server does (validatePassword and the
// status test in LOGIN_ATTEMPT), without the legacy PASSWORD() upgrade path.
// Returns { ok: true, account } or { ok: false, reason } where reason is one of
// invalid, legacy, disabled, otp_required, otp_invalid.
export async function authenticate(pool, { username, password, otp = '' }, { verifyTotp = defaultVerifyTotp, checkOtp = true } = {}) {
    const [rows] = await pool.execute('SELECT id, login, password, status FROM accounts WHERE login = ? LIMIT 1', [username]);
    const row = rows[0];

    if (!row || !BCRYPT_RE.test(row.password)) {
        await bcrypt.compare(password, DUMMY_HASH);
        // Accounts from very old databases hold a MySQL PASSWORD() hash until
        // their first sign-in through the game launcher upgrades it.
        const legacy = Boolean(row) && row.password !== '';
        return { ok: false, reason: legacy ? 'legacy' : 'invalid' };
    }

    if (!(await bcrypt.compare(password, row.password))) {
        return { ok: false, reason: 'invalid' };
    }

    const status = Number(row.status);
    if (!(status & ACCOUNT_STATUS_NORMAL) || status & ACCOUNT_STATUS_BANNED) {
        return { ok: false, reason: 'disabled' };
    }

    const account = { id: Number(row.id), username: row.login };

    if (!checkOtp) {
        return { ok: true, account };
    }

    // Accounts with a validated authenticator need its code here too
    const [totpRows] = await pool.execute('SELECT secret, validated FROM accounts_totp WHERE accid = ? LIMIT 1', [account.id]);
    if (totpRows[0] && Number(totpRows[0].validated) === 1) {
        if (!otp) {
            return { ok: false, reason: 'otp_required' };
        }
        if (!verifyTotp(totpRows[0].secret, otp)) {
            return { ok: false, reason: 'otp_invalid' };
        }
    }

    return { ok: true, account };
}

export async function getAccount(pool, accountId) {
    const [rows] = await pool.execute(
        'SELECT id, login, current_email, registration_email, timecreate, timelastmodify, status FROM accounts WHERE id = ? LIMIT 1',
        [accountId],
    );
    const row = rows[0];
    if (!row) {
        return null;
    }
    return {
        id: Number(row.id),
        username: row.login,
        email: row.current_email || '',
        registrationEmail: row.registration_email || '',
        created: row.timecreate,
        lastModified: row.timelastmodify,
        active: Boolean(Number(row.status) & ACCOUNT_STATUS_NORMAL) && !(Number(row.status) & ACCOUNT_STATUS_BANNED),
    };
}

// Both updates are limited to the given account id, which always comes from
// the server-side session and never from the request.
export async function changePassword(pool, accountId, newPassword) {
    const passwordHash = await hashPassword(newPassword);
    const [result] = await pool.execute('UPDATE accounts SET password = ?, timelastmodify = NOW() WHERE id = ?', [passwordHash, accountId]);
    return result.affectedRows === 1;
}

export async function changeEmail(pool, accountId, email) {
    const [result] = await pool.execute('UPDATE accounts SET current_email = ?, timelastmodify = NOW() WHERE id = ?', [email, accountId]);
    return result.affectedRows === 1;
}
