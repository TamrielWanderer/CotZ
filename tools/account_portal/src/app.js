import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';

import { createAccount as defaultCreateAccount, UsernameTakenError } from './accounts.js';
import { issueCsrfToken, readCookie, verifyCsrfToken, verifyTurnstile as defaultVerifyTurnstile } from './security.js';
import { validateSignup } from './validation.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const CSRF_COOKIE = 'portal_csrf';

export function createApp({ config, pool, createAccount = defaultCreateAccount, verifyTurnstile = defaultVerifyTurnstile }) {
    const app = express();
    const captchaEnabled = Boolean(config.turnstileSiteKey && config.turnstileSecretKey);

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
                    imgSrc: ["'self'", 'data:'],
                    formAction: ["'self'"],
                    frameAncestors: ["'none'"],
                },
            },
            referrerPolicy: { policy: 'same-origin' },
        }),
    );

    // Broad limit for everything, tight limit for successful signups.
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

    app.get('/api/config', (req, res) => {
        const token = issueCsrfToken(config.secret);
        res.cookie(CSRF_COOKIE, token, {
            httpOnly: false,
            sameSite: 'strict',
            secure: req.secure,
            maxAge: 2 * 60 * 60 * 1000,
            path: '/',
        });
        res.set('Cache-Control', 'no-store');
        res.json({
            serverName: config.serverName,
            csrfToken: token,
            turnstileSiteKey: captchaEnabled ? config.turnstileSiteKey : '',
        });
    });

    app.post('/api/register', attemptLimiter, signupLimiter, express.json({ limit: '8kb' }), async (req, res) => {
        res.set('Cache-Control', 'no-store');

        // Reject cross-site posts: the header must match the cookie and carry a valid signature.
        const headerToken = req.get('x-csrf-token');
        const cookieToken = readCookie(req, CSRF_COOKIE);
        if (!headerToken || headerToken !== cookieToken || !verifyCsrfToken(config.secret, headerToken)) {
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

    app.use(express.static(PUBLIC_DIR, { index: 'index.html', maxAge: '5m' }));

    app.use((req, res) => {
        res.status(404).json({ ok: false, error: 'Not found' });
    });

    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        const status = err?.status >= 400 && err?.status < 500 ? err.status : 500;
        if (status === 500) {
            console.error(err);
        }
        res.status(status).json({ ok: false, error: status === 500 ? 'Server error' : 'Bad request' });
    });

    return app;
}
