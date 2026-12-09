import crypto from 'node:crypto';

const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;

// Stateless CSRF tokens: "<expiry>.<nonce>.<hmac>", sent both as a cookie and
// as a request header (double submit). Nothing is stored on the server.
export function issueCsrfToken(secret, now = Date.now()) {
    const body = `${now + TOKEN_TTL_MS}.${crypto.randomBytes(16).toString('hex')}`;
    return `${body}.${sign(secret, body)}`;
}

export function verifyCsrfToken(secret, token, now = Date.now()) {
    if (typeof token !== 'string') {
        return false;
    }
    const parts = token.split('.');
    if (parts.length !== 3) {
        return false;
    }
    const [expiry, nonce, mac] = parts;
    const expected = sign(secret, `${expiry}.${nonce}`);
    const a = Buffer.from(mac);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return false;
    }
    return Number(expiry) > now;
}

function sign(secret, body) {
    return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

export function readCookie(req, name) {
    const header = req.headers.cookie;
    if (!header) {
        return undefined;
    }
    for (const part of header.split(';')) {
        const idx = part.indexOf('=');
        if (idx > 0 && part.slice(0, idx).trim() === name) {
            return decodeURIComponent(part.slice(idx + 1).trim());
        }
    }
    return undefined;
}

// Verifies a Cloudflare Turnstile response. Fails closed on any error.
export async function verifyTurnstile(secretKey, responseToken, remoteIp, fetchImpl = fetch) {
    if (typeof responseToken !== 'string' || responseToken === '' || responseToken.length > 2048) {
        return false;
    }
    try {
        const body = new URLSearchParams({ secret: secretKey, response: responseToken });
        if (remoteIp) {
            body.set('remoteip', remoteIp);
        }
        const res = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST',
            body,
            signal: AbortSignal.timeout(8000),
        });
        const data = await res.json();
        return data?.success === true;
    } catch {
        return false;
    }
}

function hashSessionId(id) {
    return crypto.createHash('sha256').update(id).digest('hex');
}

// Server-side sessions kept in memory. The browser only holds a random id;
// the store is keyed by a hash of it, so a memory dump does not reveal usable ids.
// Sessions end after an idle timeout or a fixed lifetime, whichever comes first.
export class SessionStore {
    constructor({ idleMs = 2 * 60 * 60 * 1000, maxAgeMs = 12 * 60 * 60 * 1000, maxSessions = 10000 } = {}) {
        this.idleMs = idleMs;
        this.maxAgeMs = maxAgeMs;
        this.maxSessions = maxSessions;
        this.sessions = new Map();
    }

    create(data, now = Date.now()) {
        this.prune(now);
        if (this.sessions.size >= this.maxSessions) {
            // Drop the oldest session rather than refuse new sign-ins
            this.sessions.delete(this.sessions.keys().next().value);
        }
        const id = crypto.randomBytes(32).toString('base64url');
        const session = {
            ...data,
            csrf: crypto.randomBytes(32).toString('base64url'),
            createdAt: now,
            lastSeen: now,
        };
        this.sessions.set(hashSessionId(id), session);
        return { id, session };
    }

    get(id, now = Date.now()) {
        if (typeof id !== 'string' || id === '' || id.length > 128) {
            return undefined;
        }
        const key = hashSessionId(id);
        const session = this.sessions.get(key);
        if (!session) {
            return undefined;
        }
        if (now - session.lastSeen > this.idleMs || now - session.createdAt > this.maxAgeMs) {
            this.sessions.delete(key);
            return undefined;
        }
        session.lastSeen = now;
        return session;
    }

    destroy(id) {
        if (typeof id === 'string' && id !== '') {
            this.sessions.delete(hashSessionId(id));
        }
    }

    // Used after a password change so stolen sessions stop working.
    destroyForAccount(accountId, exceptId) {
        const keep = exceptId ? hashSessionId(exceptId) : '';
        for (const [key, session] of this.sessions) {
            if (session.accountId === accountId && key !== keep) {
                this.sessions.delete(key);
            }
        }
    }

    prune(now = Date.now()) {
        for (const [key, session] of this.sessions) {
            if (now - session.lastSeen > this.idleMs || now - session.createdAt > this.maxAgeMs) {
                this.sessions.delete(key);
            }
        }
    }
}

// Counts failed sign-ins per account name so one name cannot be guessed at
// from many addresses. The per-address limit is handled by express-rate-limit.
export class FailureTracker {
    constructor({ limit = 10, windowMs = 15 * 60 * 1000 } = {}) {
        this.limit = limit;
        this.windowMs = windowMs;
        this.entries = new Map();
    }

    isLocked(key, now = Date.now()) {
        const entry = this.entries.get(key);
        if (!entry) {
            return false;
        }
        if (now - entry.first > this.windowMs) {
            this.entries.delete(key);
            return false;
        }
        return entry.count >= this.limit;
    }

    recordFailure(key, now = Date.now()) {
        if (this.entries.size > 50000) {
            this.entries.clear();
        }
        const entry = this.entries.get(key);
        if (!entry || now - entry.first > this.windowMs) {
            this.entries.set(key, { count: 1, first: now });
            return;
        }
        entry.count += 1;
    }

    reset(key) {
        this.entries.delete(key);
    }
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(text) {
    const bytes = [];
    let buffer = 0;
    let bitsLeft = 0;
    for (const ch of String(text).toUpperCase()) {
        if (ch === '=' || ch === ' ' || ch === '-' || ch === '_') {
            continue;
        }
        const value = BASE32_ALPHABET.indexOf(ch);
        if (value === -1) {
            throw new Error('Invalid Base32 character');
        }
        buffer = ((buffer << 5) | value) & 0xfff;
        bitsLeft += 5;
        if (bitsLeft >= 8) {
            bitsLeft -= 8;
            bytes.push((buffer >> bitsLeft) & 0xff);
        }
    }
    return Buffer.from(bytes);
}

// Same code the login server computes in src/login/otp_helpers.h:
// HMAC-SHA1, 30 second steps, 6 digits.
export function generateTotp(base32Secret, epochSeconds) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(epochSeconds / 30)));
    const hash = crypto.createHmac('sha1', base32Decode(base32Secret)).update(counter).digest();
    const offset = hash[hash.length - 1] & 0x0f;
    const code = (hash.readUInt32BE(offset) & 0x7fffffff) % 1000000;
    return String(code).padStart(6, '0');
}

// Accepts one step either side of now, like the login server does.
export function verifyTotp(base32Secret, code, now = Date.now()) {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
        return false;
    }
    const seconds = Math.floor(now / 1000);
    let matched = false;
    try {
        for (const drift of [0, -30, 30]) {
            const expected = Buffer.from(generateTotp(base32Secret, seconds + drift));
            if (crypto.timingSafeEqual(expected, Buffer.from(code))) {
                matched = true;
            }
        }
    } catch {
        return false;
    }
    return matched;
}
