import mysql from 'mysql2/promise';

import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();

const pool = mysql.createPool({
    ...config.db,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 50,
    charset: 'utf8mb4',
    // The portal's own dates are stored and read as UTC
    timezone: 'Z',
});

const app = createApp({ config, pool });

const server = app.listen(config.port, config.host, () => {
    console.log(`Portal listening on http://${config.host}:${config.port}`);
    if (!config.turnstileSiteKey || !config.turnstileSecretKey) {
        console.warn('Captcha is disabled (TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY not set).');
    }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
        server.close(() => pool.end().finally(() => process.exit(0)));
    });
}
