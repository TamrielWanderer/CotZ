import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';

import { assetUrl, PUBLIC_DIR, stylesheet, versionAssetLinks } from '../src/assets.js';
import { withServer } from '../testing/helpers.js';

const VERSIONED = /\?v=[0-9a-f]{12}$/;

test('asset links get a version made from the file content', () => {
    assert.match(assetUrl('/art/hero.jpg'), VERSIONED);
    assert.equal(assetUrl('/art/hero.jpg'), assetUrl('/art/hero.jpg'));
    assert.notEqual(assetUrl('/art/hero.jpg'), assetUrl('/art/login-bg.jpg').replace('login-bg', 'hero'));
    // Unknown files and paths outside public/ are left alone.
    assert.equal(assetUrl('/art/nope.jpg'), '/art/nope.jpg');
    assert.equal(assetUrl('/art/../../src/server.js'), '/art/../../src/server.js');
});

test('the version changes when a file is replaced', () => {
    const name = `tmp-version-test-${process.pid}.txt`;
    const file = path.join(PUBLIC_DIR, 'js', name);
    try {
        fs.writeFileSync(file, 'one');
        const first = assetUrl(`/js/${name}`);
        fs.writeFileSync(file, 'second version');
        const second = assetUrl(`/js/${name}`);
        assert.match(first, VERSIONED);
        assert.match(second, VERSIONED);
        assert.notEqual(first, second);
    } finally {
        fs.rmSync(file, { force: true });
    }
});

test('pages and the stylesheet only link versioned assets', () => {
    const page = versionAssetLinks('<link href="/css/portal.css"><img src="/art/hero.jpg"><a href="/news">News</a><a href="https://example.com/art/x.jpg">x</a>');
    assert.match(page, /href="\/css\/portal\.css\?v=[0-9a-f]{12}"/);
    assert.match(page, /src="\/art\/hero\.jpg\?v=[0-9a-f]{12}"/);
    assert.match(page, /href="\/news"/);
    assert.match(page, /href="https:\/\/example\.com\/art\/x\.jpg"/);

    const sheet = stylesheet();
    const urls = [...sheet.text.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
    assert.ok(urls.length >= 8);
    for (const url of urls) {
        assert.match(url, VERSIONED, url);
    }
});

test('http: versioned assets are cached for long, unversioned ones are rechecked', async () => {
    await withServer({}, async ({ client, base }) => {
        const home = await client().get('/');
        const links = [...home.body.matchAll(/(?:href|src)="(\/(?:art|css|fonts|js)\/[^"]+)"/g)].map((m) => m[1]);
        assert.ok(links.length >= 2);
        for (const link of links) {
            assert.match(link, VERSIONED, link);
            const res = await fetch(base + link);
            assert.equal(res.status, 200, link);
            assert.equal(res.headers.get('cache-control'), 'public, max-age=31536000, immutable', link);
            await res.arrayBuffer();
        }

        const css = await fetch(`${base}/css/portal.css`);
        assert.equal(css.headers.get('cache-control'), 'no-cache');
        assert.match(css.headers.get('content-type'), /^text\/css/);
        assert.match(await css.text(), /url\("\/art\/hero\.jpg\?v=[0-9a-f]{12}"\)/);

        const plain = await fetch(`${base}/art/race-tarutaru-f.jpg`);
        assert.equal(plain.headers.get('cache-control'), 'no-cache');
        assert.ok(plain.headers.get('etag'));
        await plain.arrayBuffer();
        // fetch() adds its own no-cache request header to conditional requests, so use http directly.
        const status = await new Promise((resolve, reject) => {
            http.get(`${base}/art/race-tarutaru-f.jpg`, { headers: { 'If-None-Match': plain.headers.get('etag') } }, (res) => {
                res.resume();
                resolve(res.statusCode);
            }).on('error', reject);
        });
        assert.equal(status, 304);
    });
});
