import crypto from 'node:crypto';

function int(value, fallback) {
    const n = Number.parseInt(value ?? '', 10);
    return Number.isFinite(n) ? n : fallback;
}

// Only https links are ever written into a page.
function httpsUrl(value) {
    try {
        const url = new URL(value ?? '');
        return url.protocol === 'https:' ? url.href : '';
    } catch {
        return '';
    }
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

// MySQL 8 and some MariaDB setups sign users in with sha256_password or
// caching_sha2_password. Those need either TLS or the database's RSA public key.
// Fetching that key over a plain connection is only safe when nobody can sit
// between the portal and the database, so it is automatic for a database on this
// same machine and opt-in everywhere else.
export function dbSecurityOptions(env, host) {
    const options = {};

    const tls = (env.XI_NETWORK_SQL_TLS || 'off').toLowerCase();
    if (tls === 'on') {
        // Encrypted, but accepts the database's self-signed certificate
        options.ssl = { rejectUnauthorized: false };
    } else if (tls === 'verify') {
        options.ssl = { rejectUnauthorized: true };
    } else if (tls !== 'off') {
        throw new Error(`XI_NETWORK_SQL_TLS must be off, on or verify (got "${tls}")`);
    }

    const retrieval = (env.XI_NETWORK_SQL_ALLOW_PUBLIC_KEY_RETRIEVAL || 'auto').toLowerCase();
    if (retrieval === 'true') {
        options.allowPublicKeyRetrieval = true;
    } else if (retrieval === 'auto') {
        options.allowPublicKeyRetrieval = LOCAL_HOSTS.has(host.toLowerCase());
    } else if (retrieval !== 'false') {
        throw new Error(`XI_NETWORK_SQL_ALLOW_PUBLIC_KEY_RETRIEVAL must be auto, true or false (got "${retrieval}")`);
    }

    return options;
}

export function loadConfig(env = process.env) {
    let secret = env.PORTAL_SECRET;
    if (!secret) {
        secret = crypto.randomBytes(32).toString('hex');
        console.warn('PORTAL_SECRET is not set. Using a random one; open forms stop working after a restart.');
    }

    const dbHost = env.XI_NETWORK_SQL_HOST || '127.0.0.1';

    return {
        port: int(env.PORT, 8080),
        host: env.HOST || '0.0.0.0',
        serverName: env.SERVER_NAME || 'CotZ',
        secret,
        trustProxy: int(env.TRUST_PROXY, 0),
        signupsPerHour: int(env.SIGNUPS_PER_HOUR, 3),
        loginAttempts: int(env.LOGIN_ATTEMPTS, 10),
        sessionIdleMinutes: int(env.SESSION_IDLE_MINUTES, 120),
        sessionMaxHours: int(env.SESSION_MAX_HOURS, 12),
        // Characters at or above this chars.gmlevel may manage news and events
        adminGmLevel: Math.max(1, int(env.ADMIN_GM_LEVEL, 1)),
        // Shown on the connect page
        serverAddress: env.SERVER_ADDRESS || '',
        discordUrl: httpsUrl(env.DISCORD_URL),
        // Login server probed for the online or offline badge
        gameHost: env.GAME_HOST || '127.0.0.1',
        gamePort: int(env.GAME_PORT, 54231),
        turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
        turnstileSecretKey: env.TURNSTILE_SECRET_KEY || '',
        db: {
            host: dbHost,
            port: int(env.XI_NETWORK_SQL_PORT, 3306),
            // Accept both the server's own names and the Docker compose MARIADB_* names
            user: env.XI_NETWORK_SQL_LOGIN || env.MARIADB_USER || 'root',
            password: env.XI_NETWORK_SQL_PASSWORD ?? env.MARIADB_PASSWORD ?? '',
            database: env.XI_NETWORK_SQL_DATABASE || env.MARIADB_DATABASE || 'xidb',
            ...dbSecurityOptions(env, dbHost),
        },
    };
}
