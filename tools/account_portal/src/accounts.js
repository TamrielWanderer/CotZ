import bcrypt from 'bcryptjs';

// Values from src/login/auth_session.h
const ACCOUNT_STATUS_NORMAL = 1;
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
