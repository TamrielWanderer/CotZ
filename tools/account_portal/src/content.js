// News and events, stored in the portal's own tables (sql/portal_tables.sql).

// Pictures an entry may use; the key is stored, never a path or URL.
export const IMAGES = {
    crystal: { file: 'event-crystal.jpg', label: 'Crystal field' },
    airship: { file: 'event-airship.jpg', label: 'Airships' },
    dungeon: { file: 'event-dungeon.jpg', label: 'Dungeon hall' },
    castle: { file: 'hero-1200.jpg', label: 'Castle and crystal' },
};

export const TITLE_MAX = 120;
export const SUMMARY_MAX = 255;
export const BODY_MAX = 10000;
export const TAG_MAX = 24;

// Pages still work before the tables exist; they just show no entries.
async function rowsOrEmpty(query) {
    try {
        const [rows] = await query;
        return rows;
    } catch (err) {
        if (err?.code === 'ER_NO_SUCH_TABLE') {
            return [];
        }
        throw err;
    }
}

function toNews(row) {
    return {
        id: Number(row.id),
        title: row.title,
        summary: row.summary,
        body: row.body,
        image: row.image in IMAGES ? row.image : '',
        publishedAt: row.published_at,
    };
}

function toEvent(row, now = Date.now()) {
    const startsAt = row.starts_at;
    const endsAt = row.ends_at;
    const state = (() => {
        if (endsAt.getTime() <= now) {
            return 'ended';
        }
        if (startsAt.getTime() > now) {
            return 'upcoming';
        }
        return 'ongoing';
    })();
    return {
        id: Number(row.id),
        title: row.title,
        tag: row.tag,
        summary: row.summary,
        body: row.body,
        image: row.image in IMAGES ? row.image : '',
        startsAt,
        endsAt,
        featured: Number(row.featured) === 1,
        state,
    };
}

export async function listNews(pool, { limit = 20, includeScheduled = false } = {}) {
    const where = includeScheduled ? '' : 'WHERE published_at <= UTC_TIMESTAMP()';
    const rows = await rowsOrEmpty(pool.query(`SELECT * FROM portal_news ${where} ORDER BY published_at DESC, id DESC LIMIT ${Number(limit)}`));
    return rows.map(toNews);
}

export async function getNews(pool, id, { includeScheduled = false } = {}) {
    const where = includeScheduled ? '' : 'AND published_at <= UTC_TIMESTAMP()';
    const rows = await rowsOrEmpty(pool.execute(`SELECT * FROM portal_news WHERE id = ? ${where} LIMIT 1`, [id]));
    return rows[0] ? toNews(rows[0]) : null;
}

// scope: ongoing (running now), current (running or upcoming), all
export async function listEvents(pool, { scope = 'current', limit = 50 } = {}) {
    const where = {
        ongoing: 'WHERE starts_at <= UTC_TIMESTAMP() AND ends_at > UTC_TIMESTAMP()',
        current: 'WHERE ends_at > UTC_TIMESTAMP()',
        all: '',
    }[scope];
    const order = scope === 'all' ? 'ORDER BY ends_at DESC, id DESC' : 'ORDER BY featured DESC, starts_at, id';
    const rows = await rowsOrEmpty(pool.query(`SELECT * FROM portal_events ${where} ${order} LIMIT ${Number(limit)}`));
    return rows.map((row) => toEvent(row));
}

export async function getEvent(pool, id) {
    const rows = await rowsOrEmpty(pool.execute('SELECT * FROM portal_events WHERE id = ? LIMIT 1', [id]));
    return rows[0] ? toEvent(rows[0]) : null;
}

function text(value, max) {
    return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, max + 1) : '';
}

// Form times are typed as UTC, in the datetime-local format "YYYY-MM-DDTHH:MM".
function parseUtc(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) {
        return null;
    }
    const date = new Date(`${value}Z`);
    return Number.isNaN(date.getTime()) ? null : date;
}

function validateCommon(input, errors) {
    const values = {
        title: text(input?.title, TITLE_MAX),
        summary: text(input?.summary, SUMMARY_MAX),
        body: text(input?.body, BODY_MAX),
        image: typeof input?.image === 'string' && input.image in IMAGES ? input.image : '',
    };
    if (values.title === '' || values.title.length > TITLE_MAX) {
        errors.title = `Title is required, up to ${TITLE_MAX} characters.`;
    }
    if (values.summary.length > SUMMARY_MAX) {
        errors.summary = `Summary can be up to ${SUMMARY_MAX} characters.`;
    }
    if (values.body.length > BODY_MAX) {
        errors.body = `Text can be up to ${BODY_MAX} characters.`;
    }
    return values;
}

export function validateNews(input) {
    const errors = {};
    const values = validateCommon(input, errors);
    values.publishedAt = input?.publishedAt ? parseUtc(input.publishedAt) : new Date();
    if (!values.publishedAt) {
        errors.publishedAt = 'Enter a valid date and time.';
    }
    return { ok: Object.keys(errors).length === 0, errors, values };
}

export function validateEvent(input) {
    const errors = {};
    const values = validateCommon(input, errors);
    values.tag = text(input?.tag, TAG_MAX);
    values.featured = input?.featured === '1' || input?.featured === 'on' || input?.featured === true;
    values.startsAt = parseUtc(input?.startsAt);
    values.endsAt = parseUtc(input?.endsAt);
    if (values.tag.length > TAG_MAX) {
        errors.tag = `Tag can be up to ${TAG_MAX} characters.`;
    }
    if (!values.startsAt) {
        errors.startsAt = 'Enter a valid start date and time.';
    }
    if (!values.endsAt) {
        errors.endsAt = 'Enter a valid end date and time.';
    } else if (values.startsAt && values.endsAt <= values.startsAt) {
        errors.endsAt = 'The end must be after the start.';
    }
    return { ok: Object.keys(errors).length === 0, errors, values };
}

export async function saveNews(pool, id, values, accountId) {
    const params = [values.title, values.summary, values.body, values.image, values.publishedAt];
    if (id) {
        const [result] = await pool.execute(
            'UPDATE portal_news SET title = ?, summary = ?, body = ?, image = ?, published_at = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [...params, id],
        );
        return result.affectedRows === 1 ? id : null;
    }
    const [result] = await pool.execute(
        'INSERT INTO portal_news (title, summary, body, image, published_at, created_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
        [...params, accountId],
    );
    return Number(result.insertId);
}

export async function saveEvent(pool, id, values, accountId) {
    const params = [values.title, values.tag, values.summary, values.body, values.image, values.startsAt, values.endsAt, values.featured ? 1 : 0];
    if (id) {
        const [result] = await pool.execute(
            'UPDATE portal_events SET title = ?, tag = ?, summary = ?, body = ?, image = ?, starts_at = ?, ends_at = ?, featured = ?, ' +
                'updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [...params, id],
        );
        return result.affectedRows === 1 ? id : null;
    }
    const [result] = await pool.execute(
        'INSERT INTO portal_events (title, tag, summary, body, image, starts_at, ends_at, featured, created_by, updated_at) ' +
            'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
        [...params, accountId],
    );
    return Number(result.insertId);
}

export async function deleteNews(pool, id) {
    const [result] = await pool.execute('DELETE FROM portal_news WHERE id = ?', [id]);
    return result.affectedRows === 1;
}

export async function deleteEvent(pool, id) {
    const [result] = await pool.execute('DELETE FROM portal_events WHERE id = ?', [id]);
    return result.affectedRows === 1;
}
