import net from 'node:net';

import { CONQUEST_REGIONS, JOBS, formatPlaytime, jobCode, jobName, nationName, prettyZoneName, race } from './gamedata.js';

// Read-only queries against the game tables. Nothing in this file writes.

const CHARACTER_SELECT =
    'SELECT c.charid, c.accid, c.charname, c.nation, c.pos_zone, c.playtime, c.gmlevel, c.timecreated, ' +
    's.mjob, s.sjob, s.mlvl, s.slvl, l.race, ' +
    'p.rank_sandoria, p.rank_bastok, p.rank_windurst, ' +
    '(SELECT COUNT(*) FROM accounts_sessions a WHERE a.charid = c.charid) AS online ' +
    'FROM chars c ' +
    'LEFT JOIN char_stats s ON s.charid = c.charid ' +
    'LEFT JOIN char_look l ON l.charid = c.charid ' +
    'LEFT JOIN char_profile p ON p.charid = c.charid ';

const ZONE_CACHE_MS = 10 * 60 * 1000;
let zoneCache = { pool: null, loaded: 0, names: new Map() };

async function zoneNames(pool) {
    if (zoneCache.pool === pool && Date.now() - zoneCache.loaded < ZONE_CACHE_MS) {
        return zoneCache.names;
    }
    const [rows] = await pool.query('SELECT zoneid, name FROM zone_settings');
    const names = new Map(rows.map((row) => [Number(row.zoneid), prettyZoneName(row.name)]));
    zoneCache = { pool, loaded: Date.now(), names };
    return names;
}

function nationRank(row) {
    const ranks = { 0: row.rank_sandoria, 1: row.rank_bastok, 2: row.rank_windurst };
    return Number(ranks[Number(row.nation)] ?? 1);
}

function toCharacter(row, zones) {
    const look = race(row.race);
    return {
        id: Number(row.charid),
        accountId: Number(row.accid),
        name: row.charname,
        race: look.name,
        art: look.art,
        nation: nationName(row.nation),
        rank: nationRank(row),
        ranks: {
            sandoria: Number(row.rank_sandoria ?? 1),
            bastok: Number(row.rank_bastok ?? 1),
            windurst: Number(row.rank_windurst ?? 1),
        },
        mainJob: jobCode(row.mjob),
        mainJobName: jobName(row.mjob),
        mainLevel: Number(row.mlvl ?? 1),
        subJob: jobCode(row.sjob),
        subJobName: jobName(row.sjob),
        subLevel: Number(row.slvl ?? 0),
        zone: zones.get(Number(row.pos_zone)) ?? 'Unknown',
        playtime: formatPlaytime(row.playtime),
        created: row.timecreated,
        online: Number(row.online) > 0,
        gmLevel: Number(row.gmlevel ?? 0),
    };
}

export async function listCharacters(pool, accountId) {
    const zones = await zoneNames(pool);
    const [rows] = await pool.execute(`${CHARACTER_SELECT} WHERE c.accid = ? ORDER BY c.charid`, [accountId]);
    return rows.map((row) => toCharacter(row, zones));
}

// Returns the character only when it belongs to the given account.
export async function getCharacter(pool, accountId, charId) {
    const zones = await zoneNames(pool);
    const [rows] = await pool.execute(`${CHARACTER_SELECT} WHERE c.charid = ? AND c.accid = ? LIMIT 1`, [charId, accountId]);
    if (!rows[0]) {
        return null;
    }
    const character = toCharacter(rows[0], zones);

    const [jobRows] = await pool.execute('SELECT * FROM char_jobs WHERE charid = ? LIMIT 1', [charId]);
    const jobRow = jobRows[0] ?? {};
    character.jobs = JOBS.map((job) => {
        const level = Number(jobRow[job.code] ?? 0);
        return {
            code: job.code.toUpperCase(),
            name: job.name,
            level,
            // A job that was never unlocked stays at level 0
            unlocked: level > 0,
            main: job.code.toUpperCase() === character.mainJob,
        };
    });
    return character;
}

export async function accountGmLevel(pool, accountId) {
    const [rows] = await pool.execute('SELECT COALESCE(MAX(gmlevel), 0) AS gm FROM chars WHERE accid = ?', [accountId]);
    return Number(rows[0]?.gm ?? 0);
}

const PUBLIC_SELECT =
    'SELECT c.charname, c.nation, c.pos_zone, s.mjob, s.sjob, s.mlvl, s.slvl, l.race ' +
    'FROM chars c ' +
    'LEFT JOIN char_stats s ON s.charid = c.charid ' +
    'LEFT JOIN char_look l ON l.charid = c.charid ';

// Public views carry no account ids, playtime or other private details.
function toPublicCharacter(row, zones, withZone) {
    const look = race(row.race);
    const entry = {
        name: row.charname,
        race: look.name,
        art: look.art,
        nation: nationName(row.nation),
        mainJob: jobCode(row.mjob),
        mainLevel: Number(row.mlvl ?? 1),
        subJob: jobCode(row.sjob),
        subLevel: Number(row.slvl ?? 0),
    };
    if (withZone) {
        entry.zone = zones.get(Number(row.pos_zone)) ?? 'Unknown';
    }
    return entry;
}

// Staff characters are left out of the public lists.
export async function listOnline(pool, limit = 200) {
    const zones = await zoneNames(pool);
    const [rows] = await pool.query(
        `${PUBLIC_SELECT} INNER JOIN accounts_sessions a ON a.charid = c.charid WHERE c.gmlevel = 0 ORDER BY c.charname LIMIT ${Number(limit)}`,
    );
    return rows.map((row) => toPublicCharacter(row, zones, true));
}

export async function countOnline(pool) {
    const [rows] = await pool.query('SELECT COUNT(*) AS n FROM accounts_sessions');
    return Number(rows[0]?.n ?? 0);
}

export async function listRankings(pool, limit = 50) {
    const zones = await zoneNames(pool);
    const [rows] = await pool.query(`${PUBLIC_SELECT} WHERE c.gmlevel = 0 ORDER BY s.mlvl DESC, c.playtime DESC, c.charid LIMIT ${Number(limit)}`);
    return rows.map((row) => toPublicCharacter(row, zones, false));
}

export async function conquestOverview(pool) {
    const [rows] = await pool.query(
        'SELECT region_id, region_control, sandoria_influence, bastok_influence, windurst_influence FROM conquest_system ORDER BY region_id',
    );
    const totals = { 0: 0, 1: 0, 2: 0, 3: 0 };
    const regions = [];
    for (const row of rows) {
        const name = CONQUEST_REGIONS[Number(row.region_id)];
        if (!name) {
            continue;
        }
        const owner = Number(row.region_control);
        if (owner in totals) {
            totals[owner] += 1;
        }
        const influence = [Number(row.sandoria_influence), Number(row.bastok_influence), Number(row.windurst_influence)];
        const sum = influence.reduce((a, b) => a + b, 0);
        regions.push({
            name,
            owner: nationName(owner),
            ownerId: owner,
            // Share of the three nations' influence, in percent
            influence: influence.map((value) => (sum > 0 ? Math.round((value / sum) * 100) : 0)),
        });
    }
    const standings = [0, 1, 2].map((id) => ({ nation: nationName(id), regions: totals[id] })).sort((a, b) => b.regions - a.regions);
    const leader = regions.length > 0 && standings[0].regions > standings[1].regions ? standings[0].nation : regions.length > 0 ? 'Tied' : 'Unknown';
    return { regions, standings, beastmen: totals[3], leader };
}

// Tries to open a TCP connection to the login server. Sends nothing.
export function checkPort(host, port, timeoutMs = 1500) {
    return new Promise((resolve) => {
        const socket = net.connect({ host, port });
        const finish = (up) => {
            socket.destroy();
            resolve(up);
        };
        socket.setTimeout(timeoutMs);
        socket.once('connect', () => finish(true));
        socket.once('timeout', () => finish(false));
        socket.once('error', () => finish(false));
    });
}

// Wraps a status lookup so that page views do not each open a socket.
export function createStatusChecker({ host, port, pool, cacheMs = 30 * 1000, probe = checkPort }) {
    let cached = null;
    let fetched = 0;
    return async () => {
        if (cached && Date.now() - fetched < cacheMs) {
            return cached;
        }
        const [online, players, conquest] = await Promise.all([
            probe(host, port).catch(() => false),
            countOnline(pool).catch(() => 0),
            conquestOverview(pool).catch(() => ({ leader: 'Unknown' })),
        ]);
        cached = { online, players, conquestLeader: conquest.leader };
        fetched = Date.now();
        return cached;
    };
}
