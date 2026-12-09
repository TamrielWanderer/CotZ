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
