// Lookup tables for ids stored in the game database.

// Job ids from scripts/enum/job.codegen.lua. The lower-case code is also the
// column name in char_jobs.
export const JOBS = [
    { id: 1, code: 'war', name: 'Warrior' },
    { id: 2, code: 'mnk', name: 'Monk' },
    { id: 3, code: 'whm', name: 'White Mage' },
    { id: 4, code: 'blm', name: 'Black Mage' },
    { id: 5, code: 'rdm', name: 'Red Mage' },
    { id: 6, code: 'thf', name: 'Thief' },
    { id: 7, code: 'pld', name: 'Paladin' },
    { id: 8, code: 'drk', name: 'Dark Knight' },
    { id: 9, code: 'bst', name: 'Beastmaster' },
    { id: 10, code: 'brd', name: 'Bard' },
    { id: 11, code: 'rng', name: 'Ranger' },
    { id: 12, code: 'sam', name: 'Samurai' },
    { id: 13, code: 'nin', name: 'Ninja' },
    { id: 14, code: 'drg', name: 'Dragoon' },
    { id: 15, code: 'smn', name: 'Summoner' },
    { id: 16, code: 'blu', name: 'Blue Mage' },
    { id: 17, code: 'cor', name: 'Corsair' },
    { id: 18, code: 'pup', name: 'Puppetmaster' },
    { id: 19, code: 'dnc', name: 'Dancer' },
    { id: 20, code: 'sch', name: 'Scholar' },
    { id: 21, code: 'geo', name: 'Geomancer' },
    { id: 22, code: 'run', name: 'Rune Fencer' },
];

const JOBS_BY_ID = new Map(JOBS.map((job) => [job.id, job]));

export function jobCode(id) {
    const job = JOBS_BY_ID.get(Number(id));
    return job ? job.code.toUpperCase() : '';
}

export function jobName(id) {
    return JOBS_BY_ID.get(Number(id))?.name ?? '';
}

// CharRace in src/map/entities/char_entity.h. "art" picks the portrait file,
// public/art/race-<art>.jpg, with -m and -f for the races that have both genders.
const RACES = {
    1: { name: 'Hume', art: 'hume-m' },
    2: { name: 'Hume', art: 'hume-f' },
    3: { name: 'Elvaan', art: 'elvaan-m' },
    4: { name: 'Elvaan', art: 'elvaan-f' },
    5: { name: 'Tarutaru', art: 'tarutaru-m' },
    6: { name: 'Tarutaru', art: 'tarutaru-f' },
    7: { name: 'Mithra', art: 'mithra' },
    8: { name: 'Galka', art: 'galka' },
};

export function race(id) {
    return RACES[Number(id)] ?? { name: 'Adventurer', art: 'hume-m' };
}

// scripts/enum/nation.codegen.lua
export const NATIONS = { 0: "San d'Oria", 1: 'Bastok', 2: 'Windurst', 3: 'Beastmen', 4: 'None' };

export function nationName(id) {
    return NATIONS[Number(id)] ?? 'Unknown';
}

// The conquest regions, ids from scripts/enum/region.codegen.lua (0 to 18).
export const CONQUEST_REGIONS = [
    'Ronfaure',
    'Zulkheim',
    'Norvallen',
    'Gustaberg',
    'Derfland',
    'Sarutabaruta',
    'Kolshushu',
    'Aragoneu',
    'Fauregandi',
    'Valdeaunia',
    'Qufim Island',
    "Li'Telor",
    'Kuzotz',
    'Vollbow',
    'Elshimo Lowlands',
    'Elshimo Uplands',
    "Tu'Lia",
    'Movalpolos',
    'Tavnazian Archipelago',
];

// zone_settings.name is the script folder name, for example "Southern_San_dOria".
export function prettyZoneName(raw) {
    if (!raw || raw === 'unknown') {
        return 'Unknown';
    }
    return String(raw)
        .replace(/_/g, ' ')
        .replace(/ d([A-Z])/g, " d'$1")
        .replace(/\[([A-Za-z0-9]+)\]/g, '($1)')
        .trim();
}

// chars.playtime is in seconds.
export function formatPlaytime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return `${hours.toLocaleString('en-US')}h ${String(minutes).padStart(2, '0')}m`;
}
