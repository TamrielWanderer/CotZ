// Runs the portal with made-up data and no database, to look at the pages.
//   node testing/demo_server.js
// Sign in as Alice (player) or Staff (may edit news and events) with the
// password printed at start. Nothing here touches a real server.
import { createApp } from '../src/app.js';
import { PASSWORD, seededDb } from './helpers.js';

const HOUR = 60 * 60 * 1000;
const now = Date.now();

function event(id, title, tag, image, summary, hoursLeft, featured = 0) {
    return {
        id,
        title,
        tag,
        summary,
        body: `${summary}\n\nTalk to the event moogle in any of the three nations to take part.`,
        image,
        starts_at: new Date(now - 24 * HOUR),
        ends_at: new Date(now + hoursLeft * HOUR),
        featured,
    };
}

function news(id, title, summary, image, hoursAgo) {
    return { id, title, summary, body: `${summary}\n\nThank you for playing with us.`, image, published_at: new Date(now - hoursAgo * HOUR) };
}

const pool = seededDb({
    events: [
        event(1, 'Crystal Harvest', 'Limited', 'crystal', 'Gather radiant crystals surging across the land and earn exclusive rewards.', 156, 1),
        event(2, 'Airship Race: Skyward Cup', 'Racing', 'airship', 'Compete for glory and prizes in a server-wide race.', 56),
        event(3, 'The Forgotten Depths', 'Expedition', 'dungeon', 'Brave the ancient depths and uncover lost treasures in this dungeon expedition.', 119),
    ],
    news: [
        news(1, 'Update notes', 'New items, balance adjustments and more.', 'crystal', 5),
        news(2, 'Maintenance notice', 'When the server will be down and for how long.', 'dungeon', 30),
        news(3, 'Community news', 'Contests, linkshell events and more.', 'airship', 80),
    ],
});

const config = {
    secret: 'demo-secret',
    serverName: 'CotZ',
    trustProxy: 0,
    signupsPerHour: 3,
    turnstileSiteKey: '',
    turnstileSecretKey: '',
    serverAddress: 'play.example.test',
};

const port = Number(process.env.PORT) || 8091;
createApp({ config, pool, statusProbe: async () => true }).listen(port, '127.0.0.1', () => {
    console.log(`Demo portal on http://127.0.0.1:${port}`);
    console.log(`Accounts: Alice, Bob, Staff. Password for all: ${PASSWORD}`);
});
