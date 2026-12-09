import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

// Links to pictures, fonts, styles and scripts carry a "?v=" value made from the
// file's content. Browsers may then keep a versioned file for a long time, and a
// replaced file gets a new address, so nobody keeps seeing the old picture.
const ASSET_PATH = String.raw`/(?:art|css|fonts|js)/[A-Za-z0-9._/-]+`;
const HTML_LINK_RE = new RegExp(`\\b(href|src)="(${ASSET_PATH})"`, 'g');
const CSS_URL_RE = new RegExp(`url\\("(${ASSET_PATH})"\\)`, 'g');
const STYLESHEET = '/css/portal.css';

// url path -> { mtimeMs, size, version }, refreshed when the file on disk changes.
const cache = new Map();

function hash(data) {
    return crypto.createHash('sha256').update(data).digest('hex').slice(0, 12);
}

function resolvePublic(urlPath) {
    const file = path.join(PUBLIC_DIR, urlPath);
    if (!file.startsWith(PUBLIC_DIR + path.sep)) {
        return null;
    }
    return file;
}

function statOf(urlPath) {
    const file = resolvePublic(urlPath);
    if (!file) {
        return null;
    }
    try {
        const stat = fs.statSync(file);
        if (!stat.isFile()) {
            return null;
        }
        return { file, mtimeMs: stat.mtimeMs, size: stat.size };
    } catch {
        return null;
    }
}

// The stylesheet with every url("/art/...") and url("/fonts/...") inside it versioned.
// Its own version comes from this rewritten text, so it also changes when a
// picture it points to changes.
export function stylesheet() {
    const stat = statOf(STYLESHEET);
    if (!stat) {
        return null;
    }
    const text = fs.readFileSync(stat.file, 'utf8').replace(CSS_URL_RE, (match, urlPath) => `url("${assetUrl(urlPath)}")`);
    return { text, version: hash(text) };
}

function versionOf(urlPath) {
    if (urlPath === STYLESHEET) {
        return stylesheet()?.version ?? null;
    }
    const stat = statOf(urlPath);
    if (!stat) {
        return null;
    }
    const known = cache.get(urlPath);
    if (known && known.mtimeMs === stat.mtimeMs && known.size === stat.size) {
        return known.version;
    }
    const version = hash(fs.readFileSync(stat.file));
    cache.set(urlPath, { mtimeMs: stat.mtimeMs, size: stat.size, version });
    return version;
}

// "/art/hero.jpg" -> "/art/hero.jpg?v=1a2b3c4d5e6f". Unknown files are left as they are.
export function assetUrl(urlPath) {
    const version = versionOf(urlPath);
    if (!version) {
        return urlPath;
    }
    return `${urlPath}?v=${version}`;
}

// Adds the version to every local asset link in a finished page.
export function versionAssetLinks(page) {
    return page.replace(HTML_LINK_RE, (match, attr, urlPath) => `${attr}="${assetUrl(urlPath)}"`);
}

const LONG_CACHE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';

// A request that names a version can be kept for a year. One without a version
// must be checked with the server each time, which is cheap thanks to ETags.
export function cacheControlFor(req) {
    if (typeof req.query?.v === 'string' && req.query.v !== '') {
        return LONG_CACHE;
    }
    return REVALIDATE;
}
