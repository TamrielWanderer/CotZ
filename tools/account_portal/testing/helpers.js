import bcrypt from 'bcryptjs';

import { createApp } from '../src/app.js';
import { createFakeDb } from './fake_db.js';

export const PASSWORD = 'Sup3rSecret!';

// Low cost keeps the tests quick; the format is what the login server stores.
export function testHash(password) {
    return bcrypt.hashSync(password, 4).replace(/^\$2[aby]\$/, '$2a$');
}

export function account(id, login, extra = {}) {
    return {
        id,
        login,
        password: testHash(PASSWORD),
        current_email: '',
        registration_email: '',
        status: 1,
        priv: 1,
        timecreate: new Date('2026-01-01T00:00:00Z'),
        timelastmodify: new Date('2026-01-01T00:00:00Z'),
        ...extra,
    };
}

// Two players and one staff member, each with characters.
export function seededDb(extra = {}) {
    return createFakeDb({
        accounts: [account(1000, 'Alice'), account(1001, 'Bob'), account(1002, 'Staff')],
        chars: [
            { charid: 1, accid: 1000, charname: 'Althea', race: 2, nation: 0, mjob: 3, mlvl: 75, sjob: 4, slvl: 37, playtime: 4495000, pos_zone: 104, rank_sandoria: 6, jobs: { whm: 75, blm: 37, war: 12 } },
            { charid: 2, accid: 1000, charname: 'Tinymage', race: 5, nation: 2, mjob: 4, mlvl: 20, playtime: 7200, jobs: { blm: 20 } },
            { charid: 3, accid: 1001, charname: 'Bobson', race: 8, nation: 1, mjob: 1, mlvl: 40, playtime: 99000, pos_zone: 235, jobs: { war: 40 } },
            { charid: 4, accid: 1002, charname: 'Gamemaster', race: 3, nation: 0, mjob: 7, mlvl: 99, gmlevel: 4, jobs: { pld: 99 } },
        ],
        online: [3, 4],
        conquest: [
            { region_id: 0, region_control: 0, sandoria_influence: 600, bastok_influence: 200, windurst_influence: 200 },
            { region_id: 3, region_control: 1, sandoria_influence: 0, bastok_influence: 900, windurst_influence: 100 },
            { region_id: 4, region_control: 1, sandoria_influence: 100, bastok_influence: 500, windurst_influence: 400 },
            { region_id: 5, region_control: 2, sandoria_influence: 0, bastok_influence: 0, windurst_influence: 0 },
            { region_id: 8, region_control: 3, sandoria_influence: 10, bastok_influence: 10, windurst_influence: 10 },
        ],
        ...extra,
    });
}

// A tiny browser: keeps cookies, does not follow redirects.
export class Client {
    constructor(base) {
        this.base = base;
        this.cookies = new Map();
        this.setCookies = [];
    }

    async request(path, options = {}) {
        const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
        const res = await fetch(this.base + path, { redirect: 'manual', ...options, headers: { ...(cookie ? { Cookie: cookie } : {}), ...options.headers } });
        for (const line of res.headers.getSetCookie()) {
            this.setCookies.push(line);
            const [pair] = line.split(';');
            const index = pair.indexOf('=');
            const name = pair.slice(0, index);
            const value = pair.slice(index + 1);
            if (value === '' || /expires=Thu, 01 Jan 1970/i.test(line)) {
                this.cookies.delete(name);
            } else {
                this.cookies.set(name, value);
            }
        }
        const body = await res.text();
        return { status: res.status, body, location: res.headers.get('location'), headers: res.headers };
    }

    get(path) {
        return this.request(path);
    }

    // Loads the page holding the form first, to pick up its CSRF token, like a person would.
    async post(path, fields = {}, { from = path, csrf = true } = {}) {
        const data = new URLSearchParams(fields);
        if (csrf) {
            const page = await this.get(from);
            const match = /name="_csrf" value="([^"]+)"/.exec(page.body);
            data.set('_csrf', match ? match[1] : '');
        }
        return this.request(path, { method: 'POST', body: data, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    }

    login(username, password = PASSWORD, extra = {}) {
        return this.post('/login', { username, password, ...extra });
    }
}

export async function withServer(options, fn) {
    const config = {
        secret: 'test-secret',
        serverName: 'Test',
        trustProxy: 0,
        signupsPerHour: 2,
        loginAttempts: 5,
        turnstileSiteKey: '',
        turnstileSecretKey: '',
        adminGmLevel: 1,
        serverAddress: 'play.example.test',
        ...options.config,
    };
    const pool = options.pool ?? seededDb();
    const app = createApp({ config, pool, verifyTurnstile: options.verifyTurnstile, statusProbe: async () => true, sessions: options.sessions });
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
        await fn({ base, pool, client: () => new Client(base) });
    } finally {
        server.closeAllConnections();
        server.close();
    }
}
