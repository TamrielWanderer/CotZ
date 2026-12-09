// In-memory stand-in for a mysql2 pool, used by the tests and by demo_server.js.
// It answers exactly the statements the portal sends and fails on anything else,
// so a new query has to be added here on purpose.

function matches(sql, ...parts) {
    return parts.every((part) => sql.includes(part));
}

function characterRow(db, char) {
    return {
        charid: char.charid,
        accid: char.accid,
        charname: char.charname,
        nation: char.nation ?? 0,
        pos_zone: char.pos_zone ?? 230,
        playtime: char.playtime ?? 0,
        gmlevel: char.gmlevel ?? 0,
        timecreated: char.timecreated ?? new Date('2026-01-15T00:00:00Z'),
        mjob: char.mjob ?? 1,
        sjob: char.sjob ?? 0,
        mlvl: char.mlvl ?? 1,
        slvl: char.slvl ?? 0,
        race: char.race ?? 1,
        rank_sandoria: char.rank_sandoria ?? 1,
        rank_bastok: char.rank_bastok ?? 1,
        rank_windurst: char.rank_windurst ?? 1,
        online: db.online.has(char.charid) ? 1 : 0,
    };
}

function contentRows(table, sql, now) {
    let rows = [...table];
    if (sql.includes('published_at <= UTC_TIMESTAMP()')) {
        rows = rows.filter((row) => row.published_at <= now);
    }
    if (sql.includes('starts_at <= UTC_TIMESTAMP()')) {
        rows = rows.filter((row) => row.starts_at <= now);
    }
    if (sql.includes('ends_at > UTC_TIMESTAMP()')) {
        rows = rows.filter((row) => row.ends_at > now);
    }
    return rows;
}

export function createFakeDb(seed = {}) {
    const db = {
        accounts: seed.accounts ?? [],
        totp: seed.totp ?? [],
        chars: seed.chars ?? [],
        online: new Set(seed.online ?? []),
        conquest: seed.conquest ?? [],
        zones: seed.zones ?? [
            { zoneid: 230, name: 'Southern_San_dOria' },
            { zoneid: 235, name: 'Bastok_Markets' },
            { zoneid: 104, name: 'Jugner_Forest' },
        ],
        news: seed.news ?? [],
        events: seed.events ?? [],
        portalTables: seed.portalTables ?? true,
        statements: [],
    };

    let nextNewsId = db.news.reduce((max, row) => Math.max(max, row.id), 0) + 1;
    let nextEventId = db.events.reduce((max, row) => Math.max(max, row.id), 0) + 1;

    function portalTable(sql) {
        if (!db.portalTables) {
            throw Object.assign(new Error("Table 'portal' doesn't exist"), { code: 'ER_NO_SUCH_TABLE' });
        }
        return sql.includes('portal_news') ? db.news : db.events;
    }

    async function run(sql, params = []) {
        db.statements.push({ sql, params });
        const now = new Date();

        // ---- accounts ----
        if (sql.includes('GET_LOCK')) return [[{ got: 1 }]];
        if (sql.includes('RELEASE_LOCK')) return [[{}]];
        if (sql.includes('MAX(id)')) return [[{ max_id: db.accounts.reduce((max, row) => Math.max(max, row.id), 0) }]];
        if (matches(sql, 'FROM accounts WHERE login = ?')) {
            return [db.accounts.filter((row) => row.login.toLowerCase() === String(params[0]).toLowerCase())];
        }
        if (sql.startsWith('INSERT INTO accounts')) {
            const [id, login, password, current_email, registration_email, status, priv] = params;
            db.accounts.push({ id, login, password, current_email, registration_email, status, priv, timecreate: now, timelastmodify: now });
            return [{ affectedRows: 1 }];
        }
        if (matches(sql, 'FROM accounts_totp WHERE accid = ?')) {
            return [db.totp.filter((row) => row.accid === params[0])];
        }
        if (matches(sql, 'FROM accounts WHERE id = ?')) {
            return [db.accounts.filter((row) => row.id === params[0])];
        }
        if (sql.startsWith('UPDATE accounts SET password = ?')) {
            const row = db.accounts.find((entry) => entry.id === params[1]);
            if (row) row.password = params[0];
            return [{ affectedRows: row ? 1 : 0 }];
        }
        if (sql.startsWith('UPDATE accounts SET current_email = ?')) {
            const row = db.accounts.find((entry) => entry.id === params[1]);
            if (row) row.current_email = params[0];
            return [{ affectedRows: row ? 1 : 0 }];
        }

        // ---- game data ----
        if (matches(sql, 'FROM zone_settings')) return [db.zones];
        if (matches(sql, 'FROM chars c', 'WHERE c.charid = ? AND c.accid = ?')) {
            return [db.chars.filter((char) => char.charid === params[0] && char.accid === params[1]).map((char) => characterRow(db, char))];
        }
        if (matches(sql, 'FROM chars c', 'WHERE c.accid = ?')) {
            return [db.chars.filter((char) => char.accid === params[0]).map((char) => characterRow(db, char))];
        }
        if (matches(sql, 'FROM char_jobs WHERE charid = ?')) {
            const char = db.chars.find((entry) => entry.charid === params[0]);
            return [char ? [{ charid: char.charid, unlocked: 126, ...(char.jobs ?? {}) }] : []];
        }
        if (sql.includes('MAX(gmlevel)')) {
            return [[{ gm: db.chars.filter((char) => char.accid === params[0]).reduce((max, char) => Math.max(max, char.gmlevel ?? 0), 0) }]];
        }
        if (matches(sql, 'INNER JOIN accounts_sessions')) {
            return [db.chars.filter((char) => db.online.has(char.charid) && !char.gmlevel).map((char) => characterRow(db, char))];
        }
        if (matches(sql, 'COUNT(*) AS n FROM accounts_sessions')) return [[{ n: db.online.size }]];
        if (matches(sql, 'FROM chars c', 'ORDER BY s.mlvl DESC')) {
            const rows = db.chars.filter((char) => !char.gmlevel).map((char) => characterRow(db, char));
            return [rows.sort((a, b) => b.mlvl - a.mlvl)];
        }
        if (matches(sql, 'FROM conquest_system')) return [db.conquest];

        // ---- portal content ----
        if (sql.includes('portal_news') || sql.includes('portal_events')) {
            const table = portalTable(sql);
            const isNews = table === db.news;
            if (sql.startsWith('SELECT 1')) return [[]];
            if (sql.startsWith('SELECT') && sql.includes('WHERE id = ?')) {
                return [contentRows(table, sql, now).filter((row) => row.id === params[0])];
            }
            if (sql.startsWith('SELECT')) {
                const rows = contentRows(table, sql, now);
                const key = isNews ? 'published_at' : 'ends_at';
                return [rows.sort((a, b) => b[key] - a[key])];
            }
            if (sql.startsWith('INSERT') && isNews) {
                const [title, summary, body, image, published_at, created_by] = params;
                db.news.push({ id: nextNewsId, title, summary, body, image, published_at, created_by, updated_at: now });
                return [{ insertId: nextNewsId++, affectedRows: 1 }];
            }
            if (sql.startsWith('INSERT')) {
                const [title, tag, summary, body, image, starts_at, ends_at, featured, created_by] = params;
                db.events.push({ id: nextEventId, title, tag, summary, body, image, starts_at, ends_at, featured, created_by, updated_at: now });
                return [{ insertId: nextEventId++, affectedRows: 1 }];
            }
            if (sql.startsWith('UPDATE')) {
                const row = table.find((entry) => entry.id === params[params.length - 1]);
                if (row && isNews) {
                    [row.title, row.summary, row.body, row.image, row.published_at] = params;
                } else if (row) {
                    [row.title, row.tag, row.summary, row.body, row.image, row.starts_at, row.ends_at, row.featured] = params;
                }
                return [{ affectedRows: row ? 1 : 0 }];
            }
            if (sql.startsWith('DELETE')) {
                const index = table.findIndex((entry) => entry.id === params[0]);
                if (index >= 0) table.splice(index, 1);
                return [{ affectedRows: index >= 0 ? 1 : 0 }];
            }
        }

        throw new Error(`unexpected statement: ${sql}`);
    }

    const conn = { query: run, execute: run, release() {} };
    return Object.assign(db, { rows: db.accounts, query: run, execute: run, getConnection: async () => conn });
}
