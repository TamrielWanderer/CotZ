import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateEvent, validateNews } from '../src/content.js';
import { withServer } from '../testing/helpers.js';

const NEWS = { title: 'Maintenance tonight', summary: 'Short downtime.', body: 'The server restarts at 20:00.', image: 'castle', publishedAt: '' };
const EVENT = {
    title: 'Crystal Harvest',
    tag: 'Limited',
    summary: 'Gather crystals.',
    body: 'Details here.',
    image: 'crystal',
    startsAt: '2026-01-01T00:00',
    endsAt: '2099-01-01T00:00',
    featured: '1',
};

test('content validation', () => {
    assert.equal(validateNews(NEWS).ok, true);
    assert.ok(validateNews({ ...NEWS, title: '' }).errors.title);
    assert.ok(validateNews({ ...NEWS, title: 'x'.repeat(121) }).errors.title);
    assert.ok(validateNews({ ...NEWS, publishedAt: 'tomorrow' }).errors.publishedAt);
    assert.equal(validateNews({ ...NEWS, image: '../../etc/passwd' }).values.image, '');

    const event = validateEvent(EVENT);
    assert.equal(event.ok, true);
    assert.equal(event.values.featured, true);
    assert.equal(event.values.startsAt.toISOString(), '2026-01-01T00:00:00.000Z');
    assert.ok(validateEvent({ ...EVENT, endsAt: '2025-01-01T00:00' }).errors.endsAt);
    assert.ok(validateEvent({ ...EVENT, startsAt: '' }).errors.startsAt);
    assert.ok(validateEvent({ ...EVENT, tag: 'x'.repeat(25) }).errors.tag);
});

test('staff pages are closed to visitors and normal players', async () => {
    await withServer({}, async ({ client, pool }) => {
        const visitor = client();
        assert.equal((await visitor.get('/admin')).status, 303);
        assert.equal((await visitor.post('/admin/news', NEWS, { from: '/login' })).status, 303);

        const player = client();
        await player.login('Alice');
        assert.doesNotMatch((await player.get('/account')).body, /href="\/admin"/);
        for (const path of ['/admin', '/admin/news/new', '/admin/events/new', '/admin/news/1/edit']) {
            const res = await player.get(path);
            assert.equal(res.status, 403, path);
            assert.match(res.body, /Staff only/);
        }
        // With a perfectly valid token of their own, the writes are still refused
        assert.equal((await player.post('/admin/news', NEWS, { from: '/account' })).status, 403);
        assert.equal((await player.post('/admin/events', EVENT, { from: '/account' })).status, 403);
        assert.equal((await player.post('/admin/news/1/delete', {}, { from: '/account' })).status, 403);
        assert.equal(pool.news.length, 0);
        assert.equal(pool.events.length, 0);
    });
});

test('staff rights follow the database, not the session', async () => {
    await withServer({}, async ({ client, pool }) => {
        const staff = client();
        await staff.login('Staff');
        assert.equal((await staff.get('/admin')).status, 200);

        pool.chars.find((char) => char.charname === 'Gamemaster').gmlevel = 0;
        assert.equal((await staff.get('/admin')).status, 403);
        assert.equal((await staff.post('/admin/news', NEWS, { from: '/account' })).status, 403);
        assert.equal(pool.news.length, 0);
    });
});

test('the gm level needed for staff pages is configurable', async () => {
    await withServer({ config: { adminGmLevel: 5 } }, async ({ client }) => {
        const staff = client();
        await staff.login('Staff'); // gm level 4
        assert.equal((await staff.get('/admin')).status, 403);
    });
});

test('staff can create, edit and delete news and events', async () => {
    await withServer({}, async ({ client, pool }) => {
        const staff = client();
        await staff.login('Staff');
        assert.match((await staff.get('/account')).body, /href="\/admin"/);

        // Create
        assert.equal((await staff.post('/admin/news', NEWS, { from: '/admin/news/new' })).status, 303);
        assert.equal((await staff.post('/admin/events', EVENT, { from: '/admin/events/new' })).status, 303);
        assert.equal(pool.news.length, 1);
        assert.equal(pool.news[0].created_by, 1002);
        assert.equal(pool.events[0].featured, 1);
        const admin = await staff.get('/admin');
        assert.match(admin.body, /Event saved/);
        assert.match(admin.body, /Maintenance tonight/);

        // Shown to everyone
        const home = await client().get('/');
        assert.match(home.body, /<h1>Crystal Harvest<\/h1>/);
        assert.match(home.body, /Maintenance tonight/);

        // Edit
        const editPage = await staff.get('/admin/news/1/edit');
        assert.match(editPage.body, /value="Maintenance tonight"/);
        assert.equal((await staff.post('/admin/news/1', { ...NEWS, title: 'Maintenance moved' }, { from: '/admin/news/1/edit' })).status, 303);
        assert.equal(pool.news[0].title, 'Maintenance moved');
        assert.equal((await staff.post('/admin/events/1', { ...EVENT, featured: '', title: 'Harvest II' }, { from: '/admin/events/1/edit' })).status, 303);
        assert.equal(pool.events[0].title, 'Harvest II');
        assert.equal(pool.events[0].featured, 0);

        // Bad input is sent back with the typed values and saves nothing
        const bad = await staff.post('/admin/events/1', { ...EVENT, title: '', endsAt: '2020-01-01T00:00' }, { from: '/admin/events/1/edit' });
        assert.equal(bad.status, 400);
        assert.match(bad.body, /Title is required/);
        assert.match(bad.body, /The end must be after the start/);
        assert.equal(pool.events[0].title, 'Harvest II');

        // Unknown ids
        assert.equal((await staff.post('/admin/news/99', NEWS, { from: '/admin' })).status, 404);
        assert.equal((await staff.get('/admin/events/99/edit')).status, 404);

        // Writes need the token
        assert.equal((await staff.post('/admin/news/1/delete', {}, { csrf: false })).status, 403);
        assert.equal(pool.news.length, 1);

        // Delete
        assert.equal((await staff.post('/admin/news/1/delete', {}, { from: '/admin' })).status, 303);
        assert.equal((await staff.post('/admin/events/1/delete', {}, { from: '/admin' })).status, 303);
        assert.equal(pool.news.length, 0);
        assert.equal(pool.events.length, 0);
        assert.equal((await staff.post('/admin/news/1/delete', {}, { from: '/admin' })).status, 404);
    });
});

test('scheduled news is visible to staff only until its time', async () => {
    await withServer({}, async ({ client }) => {
        const staff = client();
        await staff.login('Staff');
        await staff.post('/admin/news', { ...NEWS, title: 'Coming soon', publishedAt: '2099-01-01T00:00' }, { from: '/admin/news/new' });
        assert.match((await staff.get('/admin')).body, /Coming soon/);
        assert.equal((await staff.get('/admin/news/1/edit')).status, 200);
        assert.doesNotMatch((await client().get('/news')).body, /Coming soon/);
        assert.equal((await client().get('/news/1')).status, 404);
    });
});
