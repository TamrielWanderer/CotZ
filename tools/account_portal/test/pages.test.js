import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';

import { escapeHtml, html } from '../src/views.js';
import { formatPlaytime, prettyZoneName, race } from '../src/gamedata.js';
import { seededDb, withServer } from '../testing/helpers.js';

const HOUR = 60 * 60 * 1000;

function event(id, title, extra = {}) {
    return {
        id,
        title,
        tag: 'Limited',
        summary: `${title} summary`,
        body: 'First paragraph.\n\nSecond paragraph.',
        image: 'crystal',
        starts_at: new Date(Date.now() - HOUR),
        ends_at: new Date(Date.now() + 50 * HOUR),
        featured: 0,
        ...extra,
    };
}

function news(id, title, extra = {}) {
    return { id, title, summary: `${title} summary`, body: 'Body text.', image: '', published_at: new Date(Date.now() - HOUR), ...extra };
}

test('template helper escapes every value', () => {
    assert.equal(escapeHtml(`<a href="x" onclick='y'>&`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;');
    const name = '<img src=x onerror=alert(1)>';
    assert.equal(html`<p title="${name}">${name}</p>`.toString(), '<p title="&lt;img src=x onerror=alert(1)&gt;">&lt;img src=x onerror=alert(1)&gt;</p>');
    assert.equal(html`<ul>${['<b>', 'ok'].map((item) => html`<li>${item}</li>`)}</ul>`.toString(), '<ul><li>&lt;b&gt;</li><li>ok</li></ul>');
});

test('game data helpers', () => {
    assert.equal(prettyZoneName('Southern_San_dOria'), "Southern San d'Oria");
    assert.equal(prettyZoneName('Jugner_Forest'), 'Jugner Forest');
    assert.equal(prettyZoneName('unknown'), 'Unknown');
    assert.equal(formatPlaytime(4495000), '1,248h 36m');
    assert.equal(formatPlaytime(0), '0h 00m');
});

test('home page for a visitor', async () => {
    const pool = seededDb({
        events: [event(1, 'Crystal Harvest', { featured: 1 }), event(2, 'Skyward Cup'), event(3, 'Old Event', { ends_at: new Date(Date.now() - HOUR) })],
        news: [news(1, 'Update notes'), news(2, 'Scheduled post', { published_at: new Date(Date.now() + HOUR) })],
    });
    await withServer({ pool }, async ({ client }) => {
        const page = await client().get('/');
        assert.equal(page.status, 200);
        assert.match(page.body, /<h1>Crystal Harvest<\/h1>/);
        assert.match(page.body, /Skyward Cup/);
        assert.doesNotMatch(page.body, /Old Event/);
        assert.match(page.body, /Update notes/);
        assert.doesNotMatch(page.body, /Scheduled post/);
        assert.match(page.body, /Online/);
        assert.match(page.body, /Adventurers online/);
        assert.match(page.body, /play\.example\.test/);
        assert.match(page.body, /Sign in/);
        assert.match(page.body, /not affiliated with or endorsed by/);
        assert.doesNotMatch(page.body, /Althea/);

        const csp = page.headers.get('content-security-policy');
        assert.match(csp, /default-src 'self'/);
        assert.match(csp, /style-src 'self'(;|$)/);
        assert.match(csp, /frame-ancestors 'none'/);
        assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
        // Nothing in the page needs inline code or styles
        assert.doesNotMatch(page.body, /<style|style="|onclick=|<script>/);
    });
});

test('home page shows the signed-in player their main character', async () => {
    await withServer({}, async ({ client }) => {
        const browser = client();
        await browser.login('Alice');
        const page = await browser.get('/');
        assert.match(page.body, /Character summary/);
        assert.match(page.body, /Althea/);
        assert.match(page.body, /WHM 75 \/ BLM 37/);
        assert.match(page.body, /Jugner Forest/);
        assert.match(page.body, /1,248h 36m/);
        assert.doesNotMatch(page.body, /Bobson/);
        assert.equal(page.headers.get('cache-control'), 'no-store');
    });
});

test('characters: a player sees only their own', async () => {
    await withServer({}, async ({ client, pool }) => {
        const alice = client();
        await alice.login('Alice');

        const list = await alice.get('/characters');
        assert.match(list.body, /Althea/);
        assert.match(list.body, /Tinymage/);
        assert.doesNotMatch(list.body, /Bobson|Gamemaster/);

        const sheet = await alice.get('/characters/1');
        assert.equal(sheet.status, 200);
        assert.match(sheet.body, /Althea/);
        assert.match(sheet.body, /Hume, San d&#39;Oria Rank 6/);
        assert.match(sheet.body, /WHM 75/);
        assert.match(sheet.body, /BLM 37/);
        assert.match(sheet.body, /Jugner Forest/);
        assert.match(sheet.body, /1,248h 36m/);
        assert.match(sheet.body, /race-hume-f\.jpg/);
        assert.match(sheet.body, /class="job-main"><abbr title="White Mage">WHM<\/abbr><span>75/);
        assert.match(sheet.body, /class="job-locked"><abbr title="Paladin">PLD<\/abbr><span>-/);

        // Bob's character and unknown ids look exactly the same: not found
        for (const path of ['/characters/3', '/characters/4', '/characters/999', '/characters/0', '/characters/1%20OR%201=1', '/characters/abc']) {
            const res = await alice.get(path);
            assert.equal(res.status, 404, path);
            assert.doesNotMatch(res.body, /Bobson|Gamemaster/);
        }

        // Every character query carried Alice's account id
        const queries = pool.statements.filter((entry) => entry.sql.includes('FROM chars c') && entry.sql.includes('c.accid = ?'));
        assert.ok(queries.length > 0);
        assert.ok(queries.every((entry) => entry.params.includes(1000)));

        const bob = client();
        await bob.login('Bob');
        assert.equal((await bob.get('/characters/3')).status, 200);
        assert.equal((await bob.get('/characters/1')).status, 404);
    });
});

test('signed-in pages send visitors to the sign-in page', async () => {
    await withServer({}, async ({ client }) => {
        for (const path of ['/characters', '/characters/1', '/account', '/admin', '/admin/news/new']) {
            const res = await client().get(path);
            assert.equal(res.status, 303, path);
            assert.equal(res.location, `/login?next=${encodeURIComponent(path)}`);
        }
    });
});

test('public lists leave out staff and private details', async () => {
    await withServer({}, async ({ client }) => {
        const browser = client();

        const online = await browser.get('/online');
        assert.equal(online.status, 200);
        assert.match(online.body, /Bobson/);
        assert.match(online.body, /Bastok Markets/);
        assert.doesNotMatch(online.body, /Gamemaster|Althea/);

        const rankings = await browser.get('/rankings');
        assert.match(rankings.body, /Althea/);
        assert.ok(rankings.body.indexOf('Althea') < rankings.body.indexOf('Bobson'));
        assert.ok(rankings.body.indexOf('Bobson') < rankings.body.indexOf('Tinymage'));
        assert.doesNotMatch(rankings.body, /Gamemaster/);
        // No playtime, account names or account ids on public pages
        assert.doesNotMatch(rankings.body + online.body, /1,248h|Alice|1000|1001/);
    });
});

test('world page shows conquest control', async () => {
    await withServer({}, async ({ client }) => {
        const page = await client().get('/world');
        assert.equal(page.status, 200);
        assert.match(page.body, /Ronfaure/);
        assert.match(page.body, /Gustaberg/);
        assert.match(page.body, /Fauregandi/);
        assert.match(page.body, /<th scope="row">Ronfaure<\/th><td><span class="pill nation-sandoria">San d&#39;Oria<\/span><\/td><td class="num">60%/);
        assert.match(page.body, /nation-beastmen">Beastmen/);

        const home = await client().get('/');
        assert.match(home.body, /Conquest leader<\/dt><dd><a href="\/world">Bastok/);
    });
});

test('news and events pages', async () => {
    const pool = seededDb({
        events: [
            event(1, 'Crystal Harvest'),
            event(2, 'Old Event', { ends_at: new Date(Date.now() - HOUR) }),
            event(3, 'Next Week', { starts_at: new Date(Date.now() + 100 * HOUR), ends_at: new Date(Date.now() + 200 * HOUR) }),
        ],
        news: [news(1, 'Update notes'), news(2, 'Scheduled post', { published_at: new Date(Date.now() + HOUR) })],
    });
    await withServer({ pool }, async ({ client }) => {
        const browser = client();

        const events = await browser.get('/events');
        assert.match(events.body, /Crystal Harvest/);
        assert.match(events.body, /Ends in 2d 1h/);
        assert.match(events.body, /Starts in 4d \dh/);
        assert.match(events.body, /Past events/);

        const detail = await browser.get('/events/1');
        assert.equal(detail.status, 200);
        assert.match(detail.body, /<p>First paragraph\.<\/p><p>Second paragraph\.<\/p>/);

        const list = await browser.get('/news');
        assert.match(list.body, /Update notes/);
        assert.doesNotMatch(list.body, /Scheduled post/);
        assert.equal((await browser.get('/news/1')).status, 200);
        assert.equal((await browser.get('/news/2')).status, 404); // not published yet
        assert.equal((await browser.get('/news/77')).status, 404);
        assert.equal((await browser.get('/events/77')).status, 404);
    });
});

test('user-written text is escaped wherever it is shown', async () => {
    const attack = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    const pool = seededDb({
        events: [event(1, attack, { summary: attack, body: attack, tag: '<b>x</b>', featured: 1 }), event(2, attack)],
        news: [news(1, attack, { summary: attack, body: attack })],
    });
    pool.chars[0].charname = '<i>Hax</i>';
    pool.accounts[0].current_email = '"><script>x</script>@example.com';
    await withServer({ pool }, async ({ client }) => {
        const browser = client();
        await browser.login('Alice');
        for (const path of ['/', '/events', '/events/1', '/news', '/news/1', '/characters', '/characters/1', '/account', '/rankings']) {
            const page = await browser.get(path);
            assert.equal(page.status, 200, path);
            assert.doesNotMatch(page.body, /<script>alert|<script>x|<img src=x|<i>Hax|<b>x<\/b>/, path);
        }
        assert.match((await browser.get('/events/1')).body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    });
});

test('pages still work before the portal tables exist', async () => {
    await withServer({ pool: seededDb({ portalTables: false }) }, async ({ client }) => {
        const browser = client();
        for (const path of ['/', '/events', '/news']) {
            assert.equal((await browser.get(path)).status, 200, path);
        }
        await browser.login('Staff');
        const admin = await browser.get('/admin');
        assert.equal(admin.status, 200);
        assert.match(admin.body, /portal tables do not exist yet/);
    });
});

test('unknown pages, the sign-up page and static files', async () => {
    await withServer({}, async ({ client, base }) => {
        const missing = await client().get('/no-such-page');
        assert.equal(missing.status, 404);
        assert.match(missing.body, /Page not found/);
        assert.equal((await client().get('/api/nope')).headers.get('content-type').startsWith('application/json'), true);

        const signup = await client().get('/signup');
        assert.match(signup.body, /Create your account/);
        assert.match(signup.body, /src="\/js\/signup\.js\?v=[0-9a-f]{12}"/);

        for (const asset of ['/css/portal.css', '/js/signup.js', '/fonts/cinzel-latin-700-normal.woff2', '/art/hero.jpg', '/art/race-galka.jpg']) {
            assert.equal((await fetch(base + asset)).status, 200, asset);
        }
        assert.equal((await fetch(`${base}/.env`)).status, 404);
        assert.equal((await fetch(`${base}/..%2Fsrc%2Fserver.js`)).status, 404);
    });
});

test('every race id has its own portrait of the right gender', () => {
    const expected = {
        1: ['Hume', 'hume-m'],
        2: ['Hume', 'hume-f'],
        3: ['Elvaan', 'elvaan-m'],
        4: ['Elvaan', 'elvaan-f'],
        5: ['Tarutaru', 'tarutaru-m'],
        6: ['Tarutaru', 'tarutaru-f'],
        7: ['Mithra', 'mithra'],
        8: ['Galka', 'galka'],
    };
    for (const [id, [name, art]] of Object.entries(expected)) {
        assert.deepEqual(race(id), { name, art });
        for (const suffix of ['', '-sm']) {
            const file = new URL(`../public/art/race-${art}${suffix}.jpg`, import.meta.url);
            assert.equal(existsSync(file), true, file.pathname);
        }
    }
    assert.equal(new Set(Object.values(expected).map(([, art]) => art)).size, 8);
    // an unknown id still gets a picture that exists
    assert.equal(race(99).art, 'hume-m');
});
