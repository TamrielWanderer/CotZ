import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';

import {
    authenticate as defaultAuthenticate,
    changeEmail,
    changePassword,
    createAccount as defaultCreateAccount,
    getAccount,
    UsernameTakenError,
} from './accounts.js';
import { cacheControlFor, PUBLIC_DIR, stylesheet } from './assets.js';
import * as content from './content.js';
import * as game from './game.js';
import { FailureTracker, issueCsrfToken, readCookie, SessionStore, verifyCsrfToken, verifyTurnstile as defaultVerifyTurnstile } from './security.js';
import { validateEmailChange, validateLogin, validateNewPassword, validateSignup } from './validation.js';
import * as views from './views.js';

const CSRF_COOKIE = 'portal_csrf';
const SESSION_COOKIE = 'portal_sid';
const ID_RE = /^[1-9]\d{0,8}$/;

function sameToken(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a === '') {
        return false;
    }
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && crypto.timingSafeEqual(left, right);
}

// Only local paths may be used as the page to return to after signing in.
function safeNext(value) {
    if (typeof value !== 'string' || !/^\/[A-Za-z0-9/_-]*$/.test(value) || value.startsWith('//')) {
        return '';
    }
    return value;
}

export function createApp({
    config,
    pool,
    createAccount = defaultCreateAccount,
    verifyTurnstile = defaultVerifyTurnstile,
    authenticate = defaultAuthenticate,
    sessions = new SessionStore({
        idleMs: (config.sessionIdleMinutes ?? 120) * 60 * 1000,
        maxAgeMs: (config.sessionMaxHours ?? 12) * 60 * 60 * 1000,
    }),
    statusProbe,
}) {
    const app = express();
    const captchaEnabled = Boolean(config.turnstileSiteKey && config.turnstileSecretKey);
    const adminGmLevel = config.adminGmLevel ?? 1;
    const connect = { address: config.serverAddress ?? '', discord: config.discordUrl ?? '' };
    const loginFailures = new FailureTracker({ limit: config.loginAttempts ?? 10 });
    const getStatus = game.createStatusChecker({
        host: config.gameHost ?? '127.0.0.1',
        port: config.gamePort ?? 54231,
        pool,
        ...(statusProbe ? { probe: statusProbe } : {}),
    });

    app.disable('x-powered-by');
    app.set('trust proxy', config.trustProxy);

    app.use(
        helmet({
            contentSecurityPolicy: {
                directives: {
                    defaultSrc: ["'self'"],
                    scriptSrc: ["'self'", 'https://challenges.cloudflare.com'],
                    frameSrc: ['https://challenges.cloudflare.com'],
                    connectSrc: ["'self'"],
                    styleSrc: ["'self'"],
                    fontSrc: ["'self'"],
                    imgSrc: ["'self'", 'data:'],
                    formAction: ["'self'"],
                    frameAncestors: ["'none'"],
                },
            },
            referrerPolicy: { policy: 'same-origin' },
        }),
    );

    // Pictures, fonts and styles are served before the rate limits so that one
    // page view does not use up the allowance.
    // The stylesheet is sent with the links inside it versioned (see assets.js).
    app.get('/css/portal.css', (req, res, next) => {
        const sheet = stylesheet();
        if (!sheet) {
            return next();
        }
        res.set('Cache-Control', cacheControlFor(req));
        return res.type('text/css').send(sheet.text);
    });

    app.use(
        express.static(PUBLIC_DIR, {
            index: false,
            cacheControl: false,
            setHeaders: (res) => {
                res.set('Cache-Control', cacheControlFor(res.req));
            },
        }),
    );

    app.use(rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));

    const attemptLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 20,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { ok: false, error: 'Too many attempts. Please try again later.' },
    });

    const signupLimiter = rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: config.signupsPerHour,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        // Only count requests that actually created an account
        skipFailedRequests: true,
        message: { ok: false, error: 'Too many accounts created from this address. Please try again later.' },
    });

    // Failed sign-ins per address. Successful ones answer with a redirect and are not counted.
    const loginLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: config.loginAttempts ?? 10,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        skipSuccessfulRequests: true,
        handler: async (req, res) => {
            res.status(429).send(views.loginPage(await context(req, res), { error: 'Too many sign-in attempts. Please try again in a few minutes.' }));
        },
    });

    // Failed password or email changes per address.
    const accountLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 8,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        skipSuccessfulRequests: true,
        handler: async (req, res) => {
            const ctx = await context(req, res);
            res.status(429).send(views.errorPage(ctx, { status: 429, title: 'Too many attempts', message: 'Please wait a few minutes and try again.' }));
        },
    });

    function cookieOptions(req, extra) {
        return { httpOnly: true, secure: req.secure, path: '/', ...extra };
    }

    app.use((req, res, next) => {
        req.sessionId = readCookie(req, SESSION_COOKIE);
        req.session = sessions.get(req.sessionId);
        next();
    });

    // Signed-in visitors use the token stored in their session. Everyone else
    // gets a signed token in a cookie that the form has to send back.
    function csrfTokenFor(req, res) {
        if (req.session) {
            return req.session.csrf;
        }
        if (req.csrfToken) {
            return req.csrfToken;
        }
        const existing = readCookie(req, CSRF_COOKIE);
        // Reuse a token that still has plenty of time left so that open tabs keep working
        const token = verifyCsrfToken(config.secret, existing, Date.now() + 30 * 60 * 1000) ? existing : issueCsrfToken(config.secret);
        if (token !== existing) {
            res.cookie(CSRF_COOKIE, token, cookieOptions(req, { sameSite: 'strict', maxAge: 2 * 60 * 60 * 1000 }));
        }
        req.csrfToken = token;
        return token;
    }

    function csrfValid(req) {
        const sent = req.get('x-csrf-token') || (typeof req.body?._csrf === 'string' ? req.body._csrf : '');
        if (req.session) {
            return sameToken(sent, req.session.csrf);
        }
        return sameToken(sent, readCookie(req, CSRF_COOKIE)) && verifyCsrfToken(config.secret, sent);
    }

    async function context(req, res) {
        const ctx = {
            serverName: config.serverName,
            user: req.session ? { username: req.session.username, isAdmin: Boolean(req.session.isAdmin) } : null,
            csrfToken: csrfTokenFor(req, res),
            status: await getStatus(),
            flash: null,
        };
        if (req.session?.flash) {
            ctx.flash = req.session.flash;
            delete req.session.flash;
        }
        return ctx;
    }

    async function sendError(req, res, status, title, message) {
        res.status(status).send(views.errorPage(await context(req, res), { status, title, message }));
    }

    const form = express.urlencoded({ extended: false, limit: '128kb' });

    async function requireCsrf(req, res, next) {
        if (csrfValid(req)) {
            return next();
        }
        return sendError(req, res, 403, 'Your session expired', 'Go back, reload the page and try again.');
    }

    // Loads the account on every request, so a ban or a deleted account ends the session at once.
    async function requireAuth(req, res, next) {
        res.set('Cache-Control', 'no-store');
        if (!req.session) {
            // originalUrl, because inside the staff router req.path is relative to /admin
            const next_ = req.method === 'GET' ? safeNext(req.originalUrl.split('?')[0]) : '';
            return res.redirect(303, next_ ? `/login?next=${encodeURIComponent(next_)}` : '/login');
        }
        const account = await getAccount(pool, req.session.accountId);
        if (!account || !account.active) {
            sessions.destroy(req.sessionId);
            res.clearCookie(SESSION_COOKIE, cookieOptions(req));
            return res.redirect(303, '/login');
        }
        req.account = account;
        return next();
    }

    // Staff rights are read from the database each time, never trusted from the session.
    async function requireAdmin(req, res, next) {
        const gmLevel = await game.accountGmLevel(pool, req.session.accountId);
        req.session.isAdmin = gmLevel >= adminGmLevel;
        if (!req.session.isAdmin) {
            return sendError(req, res, 403, 'Staff only', 'This page is only for the server staff.');
        }
        return next();
    }

    function startSession(req, res, data) {
        sessions.destroy(req.sessionId);
        const { id, session } = sessions.create(data);
        res.cookie(SESSION_COOKIE, id, cookieOptions(req, { sameSite: 'lax', maxAge: sessions.maxAgeMs }));
        res.clearCookie(CSRF_COOKIE, cookieOptions(req));
        req.sessionId = id;
        req.session = session;
    }

    // ---- Public pages ----

    app.get('/', async (req, res) => {
        const [events, news] = await Promise.all([content.listEvents(pool, { scope: 'current', limit: 7 }), content.listNews(pool, { limit: 3 })]);
        let character = null;
        if (req.session) {
            res.set('Cache-Control', 'no-store');
            const characters = await game.listCharacters(pool, req.session.accountId);
            character = characters.reduce((best, entry) => (!best || entry.mainLevel > best.mainLevel ? entry : best), null);
        }
        res.send(views.homePage(await context(req, res), { events, news, character, connect }));
    });

    app.get('/connect', async (req, res) => {
        res.send(views.connectPage(await context(req, res), { connect }));
    });

    app.get('/events', async (req, res) => {
        const events = await content.listEvents(pool, { scope: 'all', limit: 60 });
        res.send(views.eventsPage(await context(req, res), { events }));
    });

    app.get('/events/:id', async (req, res, next) => {
        const event = ID_RE.test(req.params.id) ? await content.getEvent(pool, Number(req.params.id)) : null;
        if (!event) {
            return next();
        }
        return res.send(views.eventPage(await context(req, res), { event }));
    });

    app.get('/news', async (req, res) => {
        const news = await content.listNews(pool, { limit: 50 });
        res.send(views.newsListPage(await context(req, res), { news }));
    });

    app.get('/news/:id', async (req, res, next) => {
        const item = ID_RE.test(req.params.id) ? await content.getNews(pool, Number(req.params.id)) : null;
        if (!item) {
            return next();
        }
        return res.send(views.newsPage(await context(req, res), { item }));
    });

    app.get('/world', async (req, res) => {
        const conquest = await game.conquestOverview(pool);
        res.send(views.worldPage(await context(req, res), { conquest }));
    });

    app.get('/rankings', async (req, res) => {
        const rankings = await game.listRankings(pool, 50);
        res.send(views.rankingsPage(await context(req, res), { rankings }));
    });

    app.get('/online', async (req, res) => {
        const online = await game.listOnline(pool, 200);
        res.send(views.onlinePage(await context(req, res), { online }));
    });

    // ---- Sign up ----

    app.get('/signup', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.send(views.signupPage(await context(req, res)));
    });

    app.get('/api/config', (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.json({
            serverName: config.serverName,
            csrfToken: csrfTokenFor(req, res),
            turnstileSiteKey: captchaEnabled ? config.turnstileSiteKey : '',
        });
    });

    app.post('/api/register', attemptLimiter, signupLimiter, express.json({ limit: '8kb' }), async (req, res) => {
        res.set('Cache-Control', 'no-store');

        // Reject cross-site posts: the header must carry the token this visitor was given.
        if (!csrfValid(req)) {
            return res.status(403).json({ ok: false, error: 'Your session expired. Reload the page and try again.' });
        }

        const body = req.body ?? {};

        // Honeypot: real visitors never see or fill this field.
        if (typeof body.website === 'string' && body.website !== '') {
            return res.status(400).json({ ok: false, error: 'Could not create the account.' });
        }

        const result = validateSignup(body);
        if (!result.ok) {
            return res.status(400).json({ ok: false, error: 'Please fix the highlighted fields.', fields: result.errors });
        }

        if (captchaEnabled) {
            const passed = await verifyTurnstile(config.turnstileSecretKey, body.captcha, req.ip);
            if (!passed) {
                return res.status(400).json({ ok: false, error: 'Captcha check failed. Please try again.' });
            }
        }

        try {
            const account = await createAccount(pool, result.values);
            console.log(`Account created: <${account.username}> (id ${account.id}) from ${req.ip}`);
            return res.status(201).json({ ok: true, username: account.username });
        } catch (err) {
            if (err instanceof UsernameTakenError) {
                return res.status(409).json({
                    ok: false,
                    error: 'Please fix the highlighted fields.',
                    fields: { username: 'That username is already taken.' },
                });
            }
            console.error('Account creation failed:', err?.message ?? err);
            return res.status(500).json({ ok: false, error: 'Something went wrong on our side. Please try again later.' });
        }
    });

    // ---- Sign in and out ----

    app.get('/login', async (req, res) => {
        res.set('Cache-Control', 'no-store');
        if (req.session) {
            return res.redirect(303, '/characters');
        }
        const ctx = await context(req, res);
        if (req.query.out === '1') {
            ctx.flash = { type: 'ok', text: 'You have been signed out.' };
        }
        return res.send(views.loginPage(ctx, { next: safeNext(req.query.next) }));
    });

    app.post('/login', loginLimiter, form, requireCsrf, async (req, res) => {
        res.set('Cache-Control', 'no-store');
        const { ok, values } = validateLogin(req.body);
        const next = safeNext(req.body?.next);
        const fail = async (status, error, needOtp = false) =>
            res.status(status).send(views.loginPage(await context(req, res), { error, username: values.username, needOtp, next }));

        if (!ok) {
            return fail(400, 'Enter your username and password.');
        }

        const nameKey = values.username.toLowerCase();
        if (loginFailures.isLocked(nameKey)) {
            return fail(429, 'Too many sign-in attempts. Please try again in a few minutes.');
        }

        const result = await authenticate(pool, values);
        if (!result.ok) {
            if (result.reason === 'otp_required') {
                // The password was right; ask for the second step without counting a failure
                return fail(200, 'Enter the code from your authenticator app to finish signing in.', true);
            }
            loginFailures.recordFailure(nameKey);
            console.warn(`Failed sign-in for <${values.username}> from ${req.ip} (${result.reason})`);
            if (result.reason === 'otp_invalid') {
                return fail(401, 'That authenticator code is not correct. Try again with a new code.', true);
            }
            if (result.reason === 'disabled') {
                return fail(403, 'This account cannot sign in. Please contact the staff.');
            }
            return fail(401, 'Wrong username or password.');
        }

        loginFailures.reset(nameKey);
        const gmLevel = await game.accountGmLevel(pool, result.account.id);
        startSession(req, res, { accountId: result.account.id, username: result.account.username, isAdmin: gmLevel >= adminGmLevel });
        console.log(`Signed in: <${result.account.username}> (id ${result.account.id}) from ${req.ip}`);
        return res.redirect(303, next || '/characters');
    });

    app.post('/logout', form, requireCsrf, (req, res) => {
        sessions.destroy(req.sessionId);
        res.clearCookie(SESSION_COOKIE, cookieOptions(req));
        res.redirect(303, '/login?out=1');
    });

    // ---- Signed-in pages ----

    app.get('/characters', requireAuth, async (req, res) => {
        const characters = await game.listCharacters(pool, req.account.id);
        res.send(views.charactersPage(await context(req, res), { characters }));
    });

    app.get('/characters/:id', requireAuth, async (req, res, next) => {
        // The query is limited to this account, so another player's character is simply "not found"
        const character = ID_RE.test(req.params.id) ? await game.getCharacter(pool, req.account.id, Number(req.params.id)) : null;
        if (!character) {
            return next();
        }
        return res.send(views.characterPage(await context(req, res), { character }));
    });

    async function renderAccount(req, res, status, extra = {}) {
        const characters = await game.listCharacters(pool, req.account.id);
        res.status(status).send(views.accountPage(await context(req, res), { account: req.account, characters, ...extra }));
    }

    app.get('/account', requireAuth, (req, res) => renderAccount(req, res, 200));

    app.post('/account/password', requireAuth, accountLimiter, form, requireCsrf, async (req, res) => {
        const result = validateNewPassword(req.body, req.account.username);
        if (!result.ok) {
            return renderAccount(req, res, 400, { passwordErrors: result.errors });
        }

        const check = await authenticate(pool, { username: req.account.username, password: result.values.current, otp: result.values.otp });
        if (!check.ok || check.account.id !== req.account.id) {
            const passwordErrors = (() => {
                if (check.reason === 'otp_required') {
                    return { otp: 'Enter the code from your authenticator app.' };
                }
                if (check.reason === 'otp_invalid') {
                    return { otp: 'That authenticator code is not correct.' };
                }
                return { current: 'The current password is not correct.' };
            })();
            return renderAccount(req, res, 400, { passwordErrors });
        }

        if (!(await changePassword(pool, req.account.id, result.values.password))) {
            return renderAccount(req, res, 500, { passwordErrors: { form: 'The password could not be changed. Please try again.' } });
        }

        // Every other session of this account ends, and this one gets a new id
        sessions.destroyForAccount(req.account.id);
        startSession(req, res, { accountId: req.account.id, username: req.account.username, isAdmin: Boolean(req.session.isAdmin) });
        req.session.flash = { type: 'ok', text: 'Your password has been changed. Use the new one in the game launcher from now on.' };
        console.log(`Password changed: <${req.account.username}> (id ${req.account.id}) from ${req.ip}`);
        return res.redirect(303, '/account');
    });

    app.post('/account/email', requireAuth, accountLimiter, form, requireCsrf, async (req, res) => {
        const result = validateEmailChange(req.body);
        if (!result.ok) {
            return renderAccount(req, res, 400, { emailErrors: result.errors, emailValue: result.values.email });
        }

        const check = await authenticate(pool, { username: req.account.username, password: result.values.password }, { checkOtp: false });
        if (!check.ok || check.account.id !== req.account.id) {
            return renderAccount(req, res, 400, { emailErrors: { password: 'The current password is not correct.' }, emailValue: result.values.email });
        }

        await changeEmail(pool, req.account.id, result.values.email);
        req.session.flash = { type: 'ok', text: result.values.email ? 'Your email has been updated.' : 'Your email has been removed.' };
        console.log(`Email changed: <${req.account.username}> (id ${req.account.id}) from ${req.ip}`);
        return res.redirect(303, '/account');
    });

    // ---- Staff pages ----

    const admin = express.Router();
    admin.use(requireAuth, requireAdmin);

    admin.get('/', async (req, res) => {
        let tablesMissing = false;
        await pool.query('SELECT 1 FROM portal_news LIMIT 1').catch((err) => {
            tablesMissing = err?.code === 'ER_NO_SUCH_TABLE';
        });
        const [news, events] = await Promise.all([
            content.listNews(pool, { limit: 100, includeScheduled: true }),
            content.listEvents(pool, { scope: 'all', limit: 100 }),
        ]);
        res.send(views.adminPage(await context(req, res), { news, events, tablesMissing }));
    });

    const kinds = {
        news: {
            label: 'News post',
            get: (id) => content.getNews(pool, id, { includeScheduled: true }),
            validate: content.validateNews,
            save: content.saveNews,
            remove: content.deleteNews,
            page: views.newsFormPage,
            blank: { title: '', summary: '', body: '', image: '', publishedAt: null },
        },
        events: {
            label: 'Event',
            get: (id) => content.getEvent(pool, id),
            validate: content.validateEvent,
            save: content.saveEvent,
            remove: content.deleteEvent,
            page: views.eventFormPage,
            blank: { title: '', tag: '', summary: '', body: '', image: '', startsAt: null, endsAt: null, featured: false },
        },
    };

    for (const [name, kind] of Object.entries(kinds)) {
        admin.get(`/${name}/new`, async (req, res) => {
            res.send(kind.page(await context(req, res), { id: null, values: kind.blank }));
        });

        admin.get(`/${name}/:id/edit`, async (req, res, next) => {
            const entry = ID_RE.test(req.params.id) ? await kind.get(Number(req.params.id)) : null;
            if (!entry) {
                return next();
            }
            return res.send(kind.page(await context(req, res), { id: entry.id, values: entry }));
        });

        const save = async (req, res, next) => {
            const id = req.params.id === undefined ? null : Number(req.params.id);
            if (req.params.id !== undefined && !ID_RE.test(req.params.id)) {
                return next();
            }
            const result = kind.validate(req.body);
            if (!result.ok) {
                return res.status(400).send(kind.page(await context(req, res), { id, values: result.values, errors: result.errors }));
            }
            const savedId = await kind.save(pool, id, result.values, req.account.id);
            if (!savedId) {
                return next();
            }
            req.session.flash = { type: 'ok', text: `${kind.label} saved.` };
            console.log(`Staff: <${req.account.username}> saved ${name} ${savedId}`);
            return res.redirect(303, '/admin');
        };
        admin.post(`/${name}`, form, requireCsrf, save);
        admin.post(`/${name}/:id`, form, requireCsrf, save);

        admin.post(`/${name}/:id/delete`, form, requireCsrf, async (req, res, next) => {
            if (!ID_RE.test(req.params.id) || !(await kind.remove(pool, Number(req.params.id)))) {
                return next();
            }
            req.session.flash = { type: 'ok', text: `${kind.label} deleted.` };
            console.log(`Staff: <${req.account.username}> deleted ${name} ${req.params.id}`);
            return res.redirect(303, '/admin');
        });
    }

    app.use('/admin', admin);

    // ---- Fallbacks ----

    app.use(async (req, res) => {
        if (req.path.startsWith('/api/')) {
            return res.status(404).json({ ok: false, error: 'Not found' });
        }
        return sendError(req, res, 404, 'Page not found', 'That page does not exist, or it is not yours to see.');
    });

    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        const status = err?.status >= 400 && err?.status < 500 ? err.status : 500;
        if (status === 500) {
            console.error(err);
        }
        if (req.path.startsWith('/api/')) {
            return res.status(status).json({ ok: false, error: status === 500 ? 'Server error' : 'Bad request' });
        }
        // Built without the database, which may be what failed
        const ctx = {
            serverName: config.serverName,
            user: null,
            csrfToken: '',
            status: { online: false, players: 0, conquestLeader: 'Unknown' },
            flash: null,
        };
        const title = status === 500 ? 'Something went wrong' : 'Bad request';
        const message = status === 500 ? 'Please try again in a moment.' : 'The request could not be understood.';
        return res.status(status).send(views.errorPage(ctx, { status, title, message }));
    });

    return app;
}
