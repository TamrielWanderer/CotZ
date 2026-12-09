import { versionAssetLinks } from './assets.js';
import { IMAGES } from './content.js';

// Server-side HTML. Every value placed into a template with ${...} is escaped
// unless it is itself the result of html`...` or raw().

class SafeHtml {
    constructor(value) {
        this.value = value;
    }

    toString() {
        return this.value;
    }
}

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function render(value) {
    if (value instanceof SafeHtml) {
        return value.value;
    }
    if (Array.isArray(value)) {
        return value.map(render).join('');
    }
    if (value === null || value === undefined || value === false) {
        return '';
    }
    return escapeHtml(value);
}

export function html(strings, ...values) {
    let out = strings[0];
    for (let i = 0; i < values.length; i++) {
        out += render(values[i]) + strings[i + 1];
    }
    return new SafeHtml(out);
}

function raw(value) {
    return new SafeHtml(value);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function isDate(value) {
    return value instanceof Date && !Number.isNaN(value.getTime());
}

function fmtDate(date) {
    if (!isDate(date)) {
        return '-';
    }
    return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function fmtDateTime(date) {
    if (!isDate(date)) {
        return '-';
    }
    const time = `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
    return `${fmtDate(date)}, ${time} UTC`;
}

// Value for <input type="datetime-local">, in UTC
function fmtInputDate(date) {
    return isDate(date) ? date.toISOString().slice(0, 16) : '';
}

function fmtDuration(ms) {
    const minutes = Math.max(0, Math.floor(ms / 60000));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    if (days > 0) {
        return `${days}d ${hours}h`;
    }
    if (hours > 0) {
        return `${hours}h ${minutes % 60}m`;
    }
    return `${minutes}m`;
}

function eventTiming(event, now = Date.now()) {
    if (event.state === 'ended') {
        return `Ended ${fmtDate(event.endsAt)}`;
    }
    if (event.state === 'upcoming') {
        return `Starts in ${fmtDuration(event.startsAt.getTime() - now)}`;
    }
    return `Ends in ${fmtDuration(event.endsAt.getTime() - now)}`;
}

// User-written text: escaped, blank lines start a new paragraph.
function paragraphs(text) {
    return String(text ?? '')
        .split(/\n{2,}/)
        .filter((block) => block.trim() !== '')
        .map((block) => html`<p>${raw(escapeHtml(block.trim()).replace(/\n/g, '<br>'))}</p>`);
}

const ARROW = raw(
    '<svg aria-hidden="true" width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M0 6 H16 M11 1 L16 6 L11 11"/></svg>',
);
const ORNAMENT = raw(
    '<svg class="ornament" aria-hidden="true" width="120" height="12" viewBox="0 0 120 12" fill="none" stroke="currentColor" stroke-width="1"><path d="M0 6 H50 M70 6 H120 M60 1 L65 6 L60 11 L55 6 Z"/></svg>',
);
const DIAMOND = raw(
    '<svg class="diamond" aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M5 0 L10 5 L5 10 L0 5 Z"/></svg>',
);
const CRYSTAL = raw(
    '<svg class="crystal" aria-hidden="true" width="18" height="24" viewBox="0 0 18 24"><path d="M9 1 L17 9 L9 23 L1 9 Z M1 9 H17 M9 1 L6 9 L9 23 L12 9 Z"/></svg>',
);

function wordmark(ctx, size = '') {
    return html`<a class="wordmark ${size}" href="/"><span class="wm">${ctx.serverName.toUpperCase()}</span><span class="wm-sub">VANA'DIEL PORTAL</span></a>`;
}

function csrfField(ctx) {
    return html`<input type="hidden" name="_csrf" value="${ctx.csrfToken}">`;
}

function statusDot(online) {
    return html`<span class="dot ${online ? 'dot-on' : 'dot-off'}" aria-hidden="true"></span>`;
}

function flash(ctx) {
    if (!ctx.flash) {
        return '';
    }
    return html`<p class="notice notice-${ctx.flash.type}" role="status">${ctx.flash.text}</p>`;
}

function footer(ctx) {
    return html`<footer class="site-footer">
        <span>${ctx.serverName} is a non-profit, fan-run server. It is not affiliated with or endorsed by the owners of the game.</span>
        <a class="link-arrow" href="/connect">How to connect ${ARROW}</a>
    </footer>`;
}

function document(ctx, { title, bodyClass = '', scripts = [] }, body) {
    const page = html`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} - ${ctx.serverName}</title>
    <link rel="preload" href="/fonts/cinzel-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/css/portal.css">
</head>
<body class="${bodyClass}">
    <a class="skip-link" href="#main">Skip to content</a>
    ${body}
    ${scripts.map((src) => html`<script src="${src}" defer></script>`)}
</body>
</html>`;
    return versionAssetLinks(page.toString());
}

const TOP_NAV = [
    ['/', 'Home'],
    ['/events', 'Events'],
    ['/news', 'News'],
    ['/world', 'World'],
    ['/rankings', 'Rankings'],
    ['/online', 'Online'],
    ['/connect', 'Connect'],
];

function logoutForm(ctx, className) {
    return html`<form method="post" action="/logout" class="inline-form">${csrfField(ctx)}<button type="submit" class="${className}">Sign out</button></form>`;
}

// Public pages: top navigation.
function publicPage(ctx, { title, active }, content) {
    const account = ctx.user
        ? html`<a class="nav-account" href="/characters">${ctx.user.username}</a>${logoutForm(ctx, 'link-button')}`
        : html`<a class="nav-account" href="/login">Sign in</a><a class="btn btn-gold btn-small" href="/signup">Create account</a>`;
    return document(
        ctx,
        { title },
        html`<header class="topbar">
            <div class="topbar-inner">
                ${wordmark(ctx)}
                <nav class="topnav" aria-label="Main">
                    ${TOP_NAV.map(([href, label]) => html`<a href="${href}" ${href === active ? raw('aria-current="page"') : ''}>${label}</a>`)}
                </nav>
                <div class="topbar-account">${account}</div>
            </div>
        </header>
        <main id="main" class="page">${flash(ctx)}${content}</main>
        ${footer(ctx)}`,
    );
}

// Signed-in pages: sidebar navigation.
function memberPage(ctx, { title, active, heading, lead }, content) {
    const links = [
        ['/characters', 'My characters'],
        ['/account', 'Account'],
        ['/', 'Home'],
        ['/world', 'World'],
        ['/news', 'News'],
    ];
    if (ctx.user.isAdmin) {
        links.push(['/admin', 'Staff']);
    }
    return document(
        ctx,
        { title },
        html`<div class="member">
            <aside class="sidebar frame">
                <div class="center">${wordmark(ctx, 'wordmark-large')}</div>
                <div class="center">${ORNAMENT}</div>
                <nav class="sidenav" aria-label="Main">
                    ${links.map(([href, label]) => html`<a href="${href}" ${href === active ? raw('aria-current="page"') : ''}>${DIAMOND}${label}</a>`)}
                    ${logoutForm(ctx, 'sidenav-button')}
                </nav>
                <div class="sidebar-foot">
                    <div>Welcome back, ${ctx.user.username}.</div>
                    <div class="status-line">${statusDot(ctx.status.online)}Server ${ctx.status.online ? 'online' : 'offline'}</div>
                </div>
            </aside>
            <main id="main" class="member-main">
                <div class="page-head">
                    <div><h1>${heading}</h1><p class="muted">${lead}</p></div>
                    <div class="page-head-status">
                        <span class="status-line">${statusDot(ctx.status.online)}${ctx.status.online ? 'Online' : 'Offline'}</span>
                        <span>${ctx.status.players} ${ctx.status.players === 1 ? 'adventurer' : 'adventurers'}</span>
                    </div>
                </div>
                ${flash(ctx)}${content}
            </main>
        </div>
        ${footer(ctx)}`,
    );
}

// Sign in and sign up: glass panel over the crystal background.
function gatePage(ctx, { title, scripts }, content) {
    return document(
        ctx,
        { title, bodyClass: 'gate', scripts },
        html`<div class="gate-bg" aria-hidden="true"></div>
        <main id="main" class="glass">
            <div class="gate-title"><a class="wordmark wordmark-hero" href="/"><span class="wm">${ctx.serverName.toUpperCase()}</span><span class="wm-sub">VANA'DIEL PORTAL</span></a></div>
            <div class="center">${ORNAMENT}</div>
            ${content}
        </main>`,
    );
}

function field({ id, label, type = 'text', value = '', error = '', hint = '', attrs = '', icon = false }) {
    const describedBy = [hint ? `${id}-hint` : '', `${id}-error`].filter(Boolean).join(' ');
    return html`<div class="field">
        <label for="${id}">${label}</label>
        <div class="${icon ? 'input-icon' : ''}">
            ${icon ? CRYSTAL : ''}
            <input id="${id}" name="${id}" type="${type}" value="${type === 'password' ? '' : value}" ${raw(attrs)} aria-describedby="${describedBy}" ${error ? raw('aria-invalid="true"') : ''}>
        </div>
        ${hint ? html`<p class="hint" id="${id}-hint">${hint}</p>` : ''}
        <p class="error" id="${id}-error" role="alert">${error}</p>
    </div>`;
}

function sectionHead(title, lead, link) {
    return html`<div class="section-head">
        <div><div class="section-title"><h2>${title}</h2>${ORNAMENT}</div>${lead ? html`<p class="muted">${lead}</p>` : ''}</div>
        ${link ? html`<a class="link-arrow caps" href="${link[0]}">${link[1]} ${ARROW}</a>` : ''}
    </div>`;
}

function rows(pairs) {
    return html`<dl class="rows">${pairs.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;
}

function imageFile(key, fallback = 'crystal') {
    return `/art/${(IMAGES[key] ?? IMAGES[fallback]).file}`;
}

function eventCard(event) {
    return html`<article class="card frame">
        <div class="card-art">
            <img src="${imageFile(event.image)}" alt="" width="400" height="150" loading="lazy">
            ${event.tag ? html`<span class="tag">${event.tag}</span>` : ''}
        </div>
        <div class="card-body">
            <h3>${event.title}</h3>
            <p class="muted grow">${event.summary}</p>
            <div class="card-foot"><span>${eventTiming(event)}</span><a class="btn btn-gold btn-small" href="/events/${event.id}">Details ${ARROW}</a></div>
        </div>
    </article>`;
}

function newsRow(item) {
    return html`<a class="news-row" href="/news/${item.id}">
        <img src="${imageFile(item.image, 'castle')}" alt="" width="84" height="72" loading="lazy">
        <span class="news-text"><span class="news-date">${fmtDate(item.publishedAt)}</span><span class="news-title">${item.title}</span><span class="muted">${item.summary}</span></span>
    </a>`;
}

function jobLine(character) {
    const sub = character.subJob ? ` / ${character.subJob} ${character.subLevel}` : '';
    return `${character.mainJob} ${character.mainLevel}${sub}`;
}

export function homePage(ctx, { events, news, character, connect }) {
    const featured = events.find((event) => event.featured) ?? events[0];
    const others = events.filter((event) => event !== featured);
    const hero = featured
        ? html`<div class="eyebrow">${featured.state === 'upcoming' ? 'Upcoming event' : 'Ongoing event'}</div>
              <h1>${featured.title}</h1>
              <p class="hero-lead">${featured.summary}</p>
              <a class="btn btn-gold" href="/events/${featured.id}">View event details ${ARROW}</a>`
        : html`<div class="eyebrow">Welcome, adventurer</div>
              <h1>The crystals of ${ctx.serverName} await</h1>
              <p class="hero-lead">Create your account, set up the game and step into Vana'diel with us.</p>
              <a class="btn btn-gold" href="${ctx.user ? '/characters' : '/signup'}">${ctx.user ? 'My characters' : 'Create account'} ${ARROW}</a>`;

    const summary = (() => {
        if (!ctx.user) {
            return html`<section class="frame panel">
                <h2 class="panel-title">Your adventure</h2>
                <p class="muted">Sign in with your game account to see your characters, change your password and more.</p>
                <div class="stack"><a class="btn btn-gold btn-block" href="/login">Sign in ${ARROW}</a><a class="btn btn-ghost btn-block" href="/signup">Create account ${ARROW}</a></div>
            </section>`;
        }
        if (!character) {
            return html`<section class="frame panel">
                <h2 class="panel-title">Character summary</h2>
                <p class="muted">You have no characters yet. Log in to the game and create your first adventurer.</p>
                <a class="btn btn-ghost btn-block" href="/connect">How to connect ${ARROW}</a>
            </section>`;
        }
        return html`<section class="frame panel">
            <h2 class="panel-title">Character summary</h2>
            <div class="summary-head">
                <img class="portrait-round" src="/art/race-${character.art}-sm.jpg" alt="${character.race} portrait" width="108" height="108">
                <div><div class="summary-name">${character.name}</div><div class="muted">${character.race}</div><div>Rank ${character.rank} / Level ${character.mainLevel}</div></div>
            </div>
            ${rows([
                ['Job', jobLine(character)],
                ['Nation', character.nation],
                ['Current area', character.zone],
                ['Play time', character.playtime],
            ])}
            <a class="btn btn-ghost btn-block" href="/characters/${character.id}">Character sheet ${ARROW}</a>
        </section>`;
    })();

    return publicPage(
        ctx,
        { title: 'Home', active: '/' },
        html`<div class="home">
            <div class="home-main">
                <section class="hero frame">${hero}</section>
                <section>
                    ${sectionHead('Ongoing events', 'Limited-time events happening on the server.', ['/events', 'View all events'])}
                    ${others.length > 0
                        ? html`<div class="card-grid">${others.map(eventCard)}</div>`
                        : html`<p class="empty frame">${featured ? 'No other events are running right now.' : 'No events are running right now. Check back soon.'}</p>`}
                </section>
            </div>
            <div class="home-side">
                ${summary}
                <section class="frame panel">
                    <div class="panel-head"><h2 class="panel-title">Recent news</h2><a class="link-arrow caps small" href="/news">View all ${ARROW}</a></div>
                    ${news.length > 0 ? html`<div class="news-list">${news.map(newsRow)}</div>` : html`<p class="muted">No news has been posted yet.</p>`}
                </section>
                <section class="frame panel">
                    <h2 class="panel-title">Server status</h2>
                    ${rows([
                        ['Status', html`<span class="status-line">${statusDot(ctx.status.online)}${ctx.status.online ? 'Online' : 'Offline'}</span>`],
                        ['Adventurers online', html`<a href="/online">${ctx.status.players}</a>`],
                        ['Conquest leader', html`<a href="/world">${ctx.status.conquestLeader}</a>`],
                    ])}
                </section>
                <section class="frame panel">
                    <h2 class="panel-title">How to connect</h2>
                    <ol class="steps">
                        <li>Create your account on this site.</li>
                        <li>Install the game and the launcher.</li>
                        <li>Start the launcher with the server address${connect.address ? html` <code>${connect.address}</code>` : ''} and sign in.</li>
                    </ol>
                    <a class="btn btn-ghost btn-block" href="/connect">Full guide ${ARROW}</a>
                </section>
            </div>
        </div>`,
    );
}

export function loginPage(ctx, { error = '', username = '', needOtp = false, next = '' }) {
    return gatePage(
        ctx,
        { title: 'Sign in' },
        html`<form method="post" action="/login" class="gate-form" novalidate>
            ${csrfField(ctx)}
            <input type="hidden" name="next" value="${next}">
            ${error ? html`<p class="form-error" role="alert">${error}</p>` : ''}
            ${flash(ctx)}
            ${field({ id: 'username', label: 'Username', value: username, icon: true, attrs: 'autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="16" required placeholder="Enter your username"' })}
            ${field({ id: 'password', label: 'Password', type: 'password', icon: true, attrs: 'autocomplete="current-password" maxlength="32" required placeholder="Enter your password"' })}
            ${needOtp
                ? field({ id: 'otp', label: 'Authenticator code', icon: true, hint: 'The 6 digit code from your authenticator app.', attrs: 'inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required' })
                : ''}
            <button type="submit" class="btn-crystal">Login</button>
        </form>
        <div class="gate-links"><a href="/signup">Create account</a><a href="/connect">How to connect</a></div>`,
    );
}

// The form is driven by public/js/signup.js, which posts to /api/register.
export function signupPage(ctx) {
    return gatePage(
        ctx,
        { title: 'Create an account', scripts: ['/js/signup.js'] },
        html`<form id="signup" class="gate-form" novalidate>
            <h1 class="gate-heading">Create your account</h1>
            <p class="gate-lead">Pick the username and password you will type into the game launcher.</p>
            ${field({ id: 'username', label: 'Username', hint: '3 to 16 letters, numbers or underscores.', attrs: 'autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="16" required' })}
            ${field({ id: 'password', label: 'Password', type: 'password', hint: '8 to 32 characters, no spaces.', attrs: 'autocomplete="new-password" minlength="8" maxlength="32" required' })}
            ${field({ id: 'confirm', label: 'Confirm password', type: 'password', attrs: 'autocomplete="new-password" maxlength="32" required' })}
            ${field({ id: 'email', label: 'Email (optional)', type: 'email', hint: 'Only used by the staff to help you recover the account.', attrs: 'autocomplete="email" maxlength="64"' })}
            <div class="trap" aria-hidden="true">
                <label for="website">Website</label>
                <input id="website" name="website" type="text" tabindex="-1" autocomplete="off">
            </div>
            <div id="captcha"></div>
            <p class="form-error" id="form-error" role="alert"></p>
            <button type="submit" id="submit" class="btn-crystal">Create account</button>
        </form>
        <section id="done" class="gate-form" hidden>
            <h2 class="gate-heading">Welcome, <span id="done-name"></span>!</h2>
            <p class="gate-lead">Your account is ready. Sign in here, or start the game launcher and log in with your new username and password.</p>
            <a class="btn-crystal" href="/login">Sign in</a>
            <button type="button" id="again" class="btn btn-ghost btn-block">Create another account</button>
        </section>
        <div class="gate-links"><a href="/login">Sign in</a><a href="/connect">How to connect</a></div>`,
    );
}

export function connectPage(ctx, { connect }) {
    return publicPage(
        ctx,
        { title: 'How to connect', active: '/connect' },
        html`${sectionHead('How to connect', `Everything you need to start playing on ${ctx.serverName}.`)}
        <div class="split">
            <section class="frame panel prose">
                <ol class="steps steps-large">
                    <li><strong>Create your account.</strong> <a href="/signup">Sign up on this site</a>. The username and password you choose are the ones you type into the launcher.</li>
                    <li><strong>Install the game.</strong> You need your own up to date installation of the game client.</li>
                    <li><strong>Get the launcher.</strong> The server uses the community <code>xiloader</code> launcher. Ask the staff for the build that matches this server.</li>
                    <li><strong>Start the launcher.</strong> Point it at the server address${connect.address ? html` <code>${connect.address}</code>` : ' given to you by the staff'} and sign in with your account.</li>
                    <li><strong>Create a character</strong> and enter Vana'diel.</li>
                </ol>
                ${connect.address ? html`<p class="muted">Example: <code>xiloader.exe --server ${connect.address}</code></p>` : ''}
            </section>
            <section class="frame panel">
                <h2 class="panel-title">Server status</h2>
                ${rows([
                    ['Status', html`<span class="status-line">${statusDot(ctx.status.online)}${ctx.status.online ? 'Online' : 'Offline'}</span>`],
                    ['Adventurers online', ctx.status.players],
                    ['Server address', connect.address || 'Ask the staff'],
                ])}
                ${connect.discord ? html`<a class="btn btn-ghost btn-block" href="${connect.discord}" rel="noopener noreferrer">Community chat ${ARROW}</a>` : ''}
            </section>
        </div>`,
    );
}

export function eventsPage(ctx, { events }) {
    const running = events.filter((event) => event.state !== 'ended');
    const ended = events.filter((event) => event.state === 'ended');
    return publicPage(
        ctx,
        { title: 'Events', active: '/events' },
        html`${sectionHead('Events', 'Limited-time events on the server.')}
        ${running.length > 0 ? html`<div class="card-grid">${running.map(eventCard)}</div>` : html`<p class="empty frame">No events are running right now. Check back soon.</p>`}
        ${ended.length > 0 ? html`${sectionHead('Past events', '')}<div class="card-grid">${ended.map(eventCard)}</div>` : ''}`,
    );
}

export function eventPage(ctx, { event }) {
    return publicPage(
        ctx,
        { title: event.title, active: '/events' },
        html`<article class="frame article">
            <img class="article-art" src="${imageFile(event.image)}" alt="" width="1408" height="528">
            <div class="article-body">
                <div class="eyebrow">${event.tag || 'Event'} - ${eventTiming(event)}</div>
                <h1>${event.title}</h1>
                <p class="article-lead">${event.summary}</p>
                ${rows([
                    ['Starts', fmtDateTime(event.startsAt)],
                    ['Ends', fmtDateTime(event.endsAt)],
                ])}
                <div class="prose">${paragraphs(event.body)}</div>
                <a class="link-arrow caps" href="/events">All events ${ARROW}</a>
            </div>
        </article>`,
    );
}

export function newsListPage(ctx, { news }) {
    return publicPage(
        ctx,
        { title: 'News', active: '/news' },
        html`${sectionHead('News', 'Announcements, update notes and maintenance notices.')}
        ${news.length > 0 ? html`<div class="frame panel"><div class="news-list">${news.map(newsRow)}</div></div>` : html`<p class="empty frame">No news has been posted yet.</p>`}`,
    );
}

export function newsPage(ctx, { item }) {
    return publicPage(
        ctx,
        { title: item.title, active: '/news' },
        html`<article class="frame article">
            ${item.image ? html`<img class="article-art" src="${imageFile(item.image)}" alt="" width="1408" height="528">` : ''}
            <div class="article-body">
                <div class="eyebrow">${fmtDate(item.publishedAt)}</div>
                <h1>${item.title}</h1>
                <p class="article-lead">${item.summary}</p>
                <div class="prose">${paragraphs(item.body)}</div>
                <a class="link-arrow caps" href="/news">All news ${ARROW}</a>
            </div>
        </article>`,
    );
}

const NATION_CLASS = { 0: 'nation-sandoria', 1: 'nation-bastok', 2: 'nation-windurst', 3: 'nation-beastmen' };

export function worldPage(ctx, { conquest }) {
    return publicPage(
        ctx,
        { title: 'World', active: '/world' },
        html`${sectionHead('World', 'Which nation holds each region in the conquest.')}
        <div class="stat-grid">
            ${conquest.standings.map(
                (entry) => html`<div class="frame stat"><div class="stat-label">${entry.nation}</div><div class="stat-value">${entry.regions}</div><div class="muted">${entry.regions === 1 ? 'region' : 'regions'}</div></div>`,
            )}
            <div class="frame stat"><div class="stat-label">Beastmen</div><div class="stat-value">${conquest.beastmen}</div><div class="muted">${conquest.beastmen === 1 ? 'region' : 'regions'}</div></div>
        </div>
        <section class="frame panel">
            <h2 class="panel-title">Region control</h2>
            ${conquest.regions.length > 0
                ? html`<div class="table-wrap"><table>
                      <thead><tr><th scope="col">Region</th><th scope="col">Held by</th><th scope="col" class="num">San d'Oria</th><th scope="col" class="num">Bastok</th><th scope="col" class="num">Windurst</th></tr></thead>
                      <tbody>
                          ${conquest.regions.map(
                              (region) => html`<tr><th scope="row">${region.name}</th><td><span class="pill ${NATION_CLASS[region.ownerId] ?? ''}">${region.owner}</span></td>${region.influence.map((value) => html`<td class="num">${value}%</td>`)}</tr>`,
                          )}
                      </tbody>
                  </table></div>
                  <p class="muted small">The percentages are each nation's share of influence in the region for the current tally.</p>`
                : html`<p class="muted">Conquest data is not available right now.</p>`}
        </section>`,
    );
}

function characterTable(list, { withZone, withRank }) {
    return html`<div class="table-wrap"><table>
        <thead><tr>${withRank ? html`<th scope="col" class="num">#</th>` : ''}<th scope="col">Name</th><th scope="col">Race</th><th scope="col">Job</th><th scope="col">Nation</th>${withZone ? html`<th scope="col">Area</th>` : ''}</tr></thead>
        <tbody>
            ${list.map(
                (entry, index) => html`<tr>${withRank ? html`<td class="num">${index + 1}</td>` : ''}<th scope="row">${entry.name}</th><td>${entry.race}</td><td>${jobLine(entry)}</td><td>${entry.nation}</td>${withZone ? html`<td>${entry.zone}</td>` : ''}</tr>`,
            )}
        </tbody>
    </table></div>`;
}

export function rankingsPage(ctx, { rankings }) {
    return publicPage(
        ctx,
        { title: 'Rankings', active: '/rankings' },
        html`${sectionHead('Rankings', 'The highest level adventurers on the server.')}
        <section class="frame panel">
            ${rankings.length > 0 ? characterTable(rankings, { withZone: false, withRank: true }) : html`<p class="muted">No adventurers yet. Be the first.</p>`}
        </section>`,
    );
}

export function onlinePage(ctx, { online }) {
    return publicPage(
        ctx,
        { title: 'Who is online', active: '/online' },
        html`${sectionHead('Who is online', `${ctx.status.players} ${ctx.status.players === 1 ? 'adventurer is' : 'adventurers are'} in Vana'diel right now.`)}
        <section class="frame panel">
            ${online.length > 0 ? characterTable(online, { withZone: true, withRank: false }) : html`<p class="muted">Nobody is online at the moment.</p>`}
        </section>`,
    );
}

function characterCard(character) {
    return html`<article class="frame char-card">
        <img class="portrait" src="/art/race-${character.art}.jpg" alt="${character.race} portrait" width="864" height="1080" loading="lazy">
        <div class="char-card-body">
            <h2>${character.name}</h2>
            <p class="muted">${character.race}, ${character.nation} Rank ${character.rank}</p>
            <p class="char-job">${jobLine(character)}</p>
            <p class="status-line">${statusDot(character.online)}${character.online ? 'Online' : 'Offline'} - ${character.zone}</p>
            <a class="btn btn-ghost btn-block" href="/characters/${character.id}">Character sheet ${ARROW}</a>
        </div>
    </article>`;
}

export function charactersPage(ctx, { characters }) {
    return memberPage(
        ctx,
        { title: 'My characters', active: '/characters', heading: 'My characters', lead: 'The adventurers on your account.' },
        characters.length > 0
            ? html`<div class="char-grid">${characters.map(characterCard)}</div>`
            : html`<p class="empty frame">You have no characters yet. Log in to the game and create your first adventurer. <a href="/connect">How to connect</a></p>`,
    );
}

export function characterPage(ctx, { character }) {
    return memberPage(
        ctx,
        { title: character.name, active: '/characters', heading: 'Character sheet', lead: 'Jobs, ranks and progress for this character.' },
        html`<section class="frame sheet-head">
            <img class="portrait portrait-glow" src="/art/race-${character.art}.jpg" alt="${character.race} portrait" width="864" height="1080">
            <div class="sheet-id">
                <div class="sheet-name">${character.name}</div>
                <div class="muted">${character.race}, ${character.nation} Rank ${character.rank}</div>
                <div class="status-line">${statusDot(character.online)}${character.online ? 'Online' : 'Offline'}</div>
            </div>
            <div class="job-boxes">
                <div class="job-box job-box-main"><div class="job-box-label">Main job</div><div class="job-box-value">${character.mainJob} ${character.mainLevel}</div></div>
                <div class="job-box"><div class="job-box-label">Support job</div><div class="job-box-value">${character.subJob ? `${character.subJob} ${character.subLevel}` : '-'}</div></div>
            </div>
        </section>
        <div class="split">
            <section class="frame panel">
                <h2 class="panel-title">Job levels</h2>
                <ul class="job-grid">
                    ${character.jobs.map(
                        (job) => html`<li class="${job.main ? 'job-main' : job.unlocked ? '' : 'job-locked'}"><abbr title="${job.name}">${job.code}</abbr><span>${job.unlocked ? job.level : '-'}</span></li>`,
                    )}
                </ul>
                <p class="muted small">Gold marks the current main job. A dash means the job is not unlocked yet.</p>
            </section>
            <div class="stack-large">
                <section class="frame panel">
                    <h2 class="panel-title">Profile</h2>
                    ${rows([
                        ['Current area', character.zone],
                        ['Play time', character.playtime],
                        ['Created', fmtDate(character.created)],
                    ])}
                </section>
                <section class="frame panel">
                    <h2 class="panel-title">Nation ranks</h2>
                    ${rows([
                        ["San d'Oria", `Rank ${character.ranks.sandoria}`],
                        ['Bastok', `Rank ${character.ranks.bastok}`],
                        ['Windurst', `Rank ${character.ranks.windurst}`],
                    ])}
                </section>
            </div>
        </div>
        <a class="link-arrow caps" href="/characters">All my characters ${ARROW}</a>`,
    );
}

export function accountPage(ctx, { account, characters, passwordErrors = {}, emailErrors = {}, emailValue }) {
    return memberPage(
        ctx,
        { title: 'Account', active: '/account', heading: 'Account', lead: 'Your sign-in details and account settings.' },
        html`<div class="split split-even">
            <div class="stack-large">
                <section class="frame panel">
                    <h2 class="panel-title">Account details</h2>
                    ${rows([
                        ['Username', account.username],
                        ['Email', account.email || 'Not set'],
                        ['Created', fmtDate(account.created)],
                        ['Characters', characters.length],
                    ])}
                </section>
                <section class="frame panel">
                    <h2 class="panel-title">Characters</h2>
                    ${characters.length > 0
                        ? html`<ul class="link-list">${characters.map((character) => html`<li><a href="/characters/${character.id}"><span>${character.name}</span><span class="muted">${jobLine(character)}</span></a></li>`)}</ul>`
                        : html`<p class="muted">No characters yet.</p>`}
                </section>
            </div>
            <div class="stack-large">
                <section class="frame panel" id="password">
                    <h2 class="panel-title">Change password</h2>
                    <p class="muted">This is the password you type into the game launcher. Other devices signed in to this site are signed out.</p>
                    <form method="post" action="/account/password" novalidate>
                        ${csrfField(ctx)}
                        ${passwordErrors.form ? html`<p class="form-error" role="alert">${passwordErrors.form}</p>` : ''}
                        ${field({ id: 'current', label: 'Current password', type: 'password', error: passwordErrors.current, attrs: 'autocomplete="current-password" maxlength="32" required' })}
                        ${field({ id: 'password', label: 'New password', type: 'password', error: passwordErrors.password, hint: '8 to 32 characters, no spaces.', attrs: 'autocomplete="new-password" minlength="8" maxlength="32" required' })}
                        ${field({ id: 'confirm', label: 'Confirm new password', type: 'password', error: passwordErrors.confirm, attrs: 'autocomplete="new-password" maxlength="32" required' })}
                        ${field({ id: 'otp', label: 'Authenticator code', error: passwordErrors.otp, hint: 'Only needed if your account uses an authenticator app.', attrs: 'inputmode="numeric" autocomplete="one-time-code" maxlength="6"' })}
                        <button type="submit" class="btn btn-gold">Change password</button>
                    </form>
                </section>
                <section class="frame panel" id="email">
                    <h2 class="panel-title">Change email</h2>
                    <form method="post" action="/account/email" novalidate>
                        ${csrfField(ctx)}
                        ${field({ id: 'email', label: 'Email', type: 'email', value: emailValue ?? account.email, error: emailErrors.email, hint: 'Only used by the staff to help you recover the account. Leave empty to remove it.', attrs: 'autocomplete="email" maxlength="64"' })}
                        ${field({ id: 'email-password', label: 'Current password', type: 'password', error: emailErrors.password, attrs: 'autocomplete="current-password" maxlength="32" required' })}
                        <button type="submit" class="btn btn-gold">Save email</button>
                    </form>
                </section>
            </div>
        </div>`,
    );
}

function deleteForm(ctx, action, label) {
    return html`<form method="post" action="${action}" class="inline-form">${csrfField(ctx)}<button type="submit" class="link-button danger" aria-label="Delete ${label}">Delete</button></form>`;
}

export function adminPage(ctx, { news, events, tablesMissing }) {
    return memberPage(
        ctx,
        { title: 'Staff', active: '/admin', heading: 'Staff', lead: 'Manage the news and events shown on the portal.' },
        html`${tablesMissing ? html`<p class="notice notice-error" role="alert">The portal tables do not exist yet. Run sql/portal_tables.sql (or npm run setup-db) first.</p>` : ''}
        <section class="frame panel">
            <div class="panel-head"><h2 class="panel-title">Events</h2><a class="btn btn-gold btn-small" href="/admin/events/new">New event</a></div>
            ${events.length > 0
                ? html`<div class="table-wrap"><table>
                      <thead><tr><th scope="col">Title</th><th scope="col">State</th><th scope="col">Starts</th><th scope="col">Ends</th><th scope="col">Actions</th></tr></thead>
                      <tbody>${events.map((event) => html`<tr><th scope="row">${event.title}${event.featured ? html` <span class="pill">Featured</span>` : ''}</th><td>${event.state}</td><td>${fmtDateTime(event.startsAt)}</td><td>${fmtDateTime(event.endsAt)}</td><td class="actions"><a href="/admin/events/${event.id}/edit">Edit</a>${deleteForm(ctx, `/admin/events/${event.id}/delete`, event.title)}</td></tr>`)}</tbody>
                  </table></div>`
                : html`<p class="muted">No events yet.</p>`}
        </section>
        <section class="frame panel">
            <div class="panel-head"><h2 class="panel-title">News</h2><a class="btn btn-gold btn-small" href="/admin/news/new">New post</a></div>
            ${news.length > 0
                ? html`<div class="table-wrap"><table>
                      <thead><tr><th scope="col">Title</th><th scope="col">Published</th><th scope="col">Actions</th></tr></thead>
                      <tbody>${news.map((item) => html`<tr><th scope="row">${item.title}</th><td>${fmtDateTime(item.publishedAt)}</td><td class="actions"><a href="/admin/news/${item.id}/edit">Edit</a>${deleteForm(ctx, `/admin/news/${item.id}/delete`, item.title)}</td></tr>`)}</tbody>
                  </table></div>`
                : html`<p class="muted">No news yet.</p>`}
        </section>`,
    );
}

function textArea({ id, label, value = '', error = '', hint = '', rows: lines = 8, maxlength }) {
    return html`<div class="field">
        <label for="${id}">${label}</label>
        <textarea id="${id}" name="${id}" rows="${lines}" maxlength="${maxlength}" aria-describedby="${id}-hint ${id}-error" ${error ? raw('aria-invalid="true"') : ''}>${value}</textarea>
        ${hint ? html`<p class="hint" id="${id}-hint">${hint}</p>` : ''}
        <p class="error" id="${id}-error" role="alert">${error}</p>
    </div>`;
}

function imageSelect(value) {
    return html`<div class="field">
        <label for="image">Picture</label>
        <select id="image" name="image">
            <option value="">Default</option>
            ${Object.entries(IMAGES).map(([key, image]) => html`<option value="${key}" ${key === value ? raw('selected') : ''}>${image.label}</option>`)}
        </select>
    </div>`;
}

export function newsFormPage(ctx, { id, values, errors = {} }) {
    const heading = id ? 'Edit news post' : 'New news post';
    return memberPage(
        ctx,
        { title: heading, active: '/admin', heading, lead: 'Shown on the home page and in the news archive.' },
        html`<section class="frame panel">
            <form method="post" action="${id ? `/admin/news/${id}` : '/admin/news'}" novalidate>
                ${csrfField(ctx)}
                ${field({ id: 'title', label: 'Title', value: values.title, error: errors.title, attrs: 'maxlength="120" required' })}
                ${field({ id: 'summary', label: 'Summary', value: values.summary, error: errors.summary, hint: 'One line shown in lists.', attrs: 'maxlength="255"' })}
                ${textArea({ id: 'body', label: 'Text', value: values.body, error: errors.body, hint: 'Plain text. Leave an empty line between paragraphs.', rows: 10, maxlength: 10000 })}
                ${imageSelect(values.image)}
                ${field({ id: 'publishedAt', label: 'Publish at (UTC)', type: 'datetime-local', value: fmtInputDate(values.publishedAt), error: errors.publishedAt, hint: 'Leave empty to publish now. A future time hides the post until then.' })}
                <div class="form-actions"><button type="submit" class="btn btn-gold">Save</button><a class="btn btn-ghost" href="/admin">Cancel</a></div>
            </form>
        </section>`,
    );
}

export function eventFormPage(ctx, { id, values, errors = {} }) {
    const heading = id ? 'Edit event' : 'New event';
    return memberPage(
        ctx,
        { title: heading, active: '/admin', heading, lead: 'Shown on the home page while it is running.' },
        html`<section class="frame panel">
            <form method="post" action="${id ? `/admin/events/${id}` : '/admin/events'}" novalidate>
                ${csrfField(ctx)}
                ${field({ id: 'title', label: 'Title', value: values.title, error: errors.title, attrs: 'maxlength="120" required' })}
                ${field({ id: 'tag', label: 'Tag', value: values.tag, error: errors.tag, hint: 'Short label on the picture, for example Limited.', attrs: 'maxlength="24"' })}
                ${field({ id: 'summary', label: 'Summary', value: values.summary, error: errors.summary, hint: 'One or two lines shown on the card.', attrs: 'maxlength="255"' })}
                ${textArea({ id: 'body', label: 'Details', value: values.body, error: errors.body, hint: 'Plain text. Leave an empty line between paragraphs.', rows: 10, maxlength: 10000 })}
                ${imageSelect(values.image)}
                ${field({ id: 'startsAt', label: 'Starts (UTC)', type: 'datetime-local', value: fmtInputDate(values.startsAt), error: errors.startsAt, attrs: 'required' })}
                ${field({ id: 'endsAt', label: 'Ends (UTC)', type: 'datetime-local', value: fmtInputDate(values.endsAt), error: errors.endsAt, attrs: 'required' })}
                <div class="field check"><input id="featured" name="featured" type="checkbox" value="1" ${values.featured ? raw('checked') : ''}><label for="featured">Feature in the large banner on the home page</label></div>
                <div class="form-actions"><button type="submit" class="btn btn-gold">Save</button><a class="btn btn-ghost" href="/admin">Cancel</a></div>
            </form>
        </section>`,
    );
}

export function errorPage(ctx, { status, title, message }) {
    return publicPage(
        ctx,
        { title },
        html`<section class="frame panel center error-page">
            <div class="eyebrow">Error ${status}</div>
            <h1>${title}</h1>
            <p class="muted">${message}</p>
            <a class="btn btn-gold" href="/">Back to the home page ${ARROW}</a>
        </section>`,
    );
}
