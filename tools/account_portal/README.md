# Player portal

A web site for the players of a server: account creation, sign in with the game account, password
and email change, character sheets, who is online, rankings, conquest map, and news and events
written by the staff. It is a Node.js app (Express) that renders plain HTML on the server and reads
the game database directly.

## Pages

| Page | Who | What it shows |
| --- | --- | --- |
| `/` | everyone | Featured event, other running events, recent news, server status, how to connect, and the signed-in player's main character |
| `/signup` | everyone | Create a game account |
| `/login` | everyone | Sign in with the game account |
| `/events`, `/news` | everyone | Events with start and end dates, news archive |
| `/world` | everyone | Conquest region control from `conquest_system` |
| `/rankings`, `/online` | everyone | Highest level characters, characters online right now |
| `/connect` | everyone | How to connect to the server |
| `/characters`, `/characters/<id>` | signed in | The account's own characters and their sheets |
| `/account` | signed in | Account details, change password, change email |
| `/admin` | staff | Create, edit and delete news and events |

## What it reads and writes

The portal only ever writes these things to the game's own tables:

- a new row in `accounts` when somebody signs up,
- `accounts.password` when a player changes their password,
- `accounts.current_email` when a player changes their email,
- `accounts.timelastmodify` along with either change.

Everything else is read-only: `chars`, `char_stats`, `char_jobs`, `char_look`, `char_profile`,
`accounts_sessions`, `accounts_totp`, `conquest_system` and `zone_settings`. News and events live
in two tables of the portal's own, `portal_news` and `portal_events`, created by
`sql/portal_tables.sql`. That file can be run any number of times.

How the game data is interpreted, with the place each rule comes from:

- Accounts are created exactly like the login server does it (`src/login/auth_session.cpp`,
  `LOGIN_CREATE`): next free id starting at 1000, bcrypt password (`$2a$`, cost 12), normal status,
  user privilege. A changed password is stored in the same format.
- Username: 3 to 16 letters, numbers or underscores. Names are unique regardless of case.
- Password: 8 to 32 printable characters without spaces. 32 is the login server's own limit.
- Sign in follows `validatePassword` and `LOGIN_ATTEMPT`: the bcrypt hash must match, and the
  account status must have the NORMAL bit and not the BANNED bit. An account whose authenticator
  (`accounts_totp.validated`) is on must also enter its 6 digit code, computed the same way as in
  `src/login/otp_helpers.h`.
- Race comes from `char_look.race` (`CharRace` in `src/map/entities/char_entity.h`), nation and
  job ids from `scripts/enum/nation.codegen.lua` and `scripts/enum/job.codegen.lua`, conquest
  regions from `scripts/enum/region.codegen.lua`, zone names from `zone_settings.name`.
- A character is online when it has a row in `accounts_sessions`. Play time is `chars.playtime`
  in seconds.
- Staff are accounts that own a character with `chars.gmlevel` of at least `ADMIN_GM_LEVEL`
  (default 1). This is checked in the database on every staff request.
- Characters with a GM level are left out of the public rankings and online list.

## Security

- Sessions are kept on the server. The browser holds only a random id in an `HttpOnly`,
  `SameSite=Lax` cookie, marked `Secure` when the site is reached over HTTPS. Sessions end after
  `SESSION_IDLE_MINUTES` without activity or `SESSION_MAX_HOURS` in total, and a new id is issued
  at every sign in.
- Every request that changes something needs a CSRF token: the session's own token when signed in,
  a signed double-submit token otherwise.
- Rate limits per IP address: 120 page requests per minute, `LOGIN_ATTEMPTS` failed sign-ins per
  15 minutes (also counted per account name), 8 failed password or email changes per 15 minutes,
  `SIGNUPS_PER_HOUR` new accounts per hour.
- Changing the password or the email asks for the current password. A password change signs out
  every other session of that account.
- A player can only ever see or change their own account: the account id always comes from the
  session, and character queries are limited to that id. Another player's character answers
  "not found", the same as one that does not exist.
- A ban ends an open session on the next request.
- Optional Cloudflare Turnstile captcha on sign up, plus a hidden honeypot field.
- Strict Content-Security-Policy (no inline scripts or styles; fonts and pictures are served by
  the portal itself) and the other `helmet` headers.
- All queries are parameterised, all text written by people is escaped, and passwords are never
  logged.

Things to know:

- Sessions are held in memory, so everybody is signed out when the portal restarts. Run a single
  instance of it.
- Unlike the game launcher, a password change here does not delete the account's saved "trust
  this computer" tokens (`accounts_trust_tokens`), because the portal is kept from writing to
  anything but the columns listed above.
- Accounts whose password is still an old MySQL `PASSWORD()` hash cannot sign in here until they
  have logged in through the game launcher once, which upgrades the hash.

## Running it

Requires Node.js 20 or newer.

```sh
cd tools/account_portal
npm ci --omit=dev
cp .env.example .env    # then edit it
node --env-file=.env src/setup_db.js    # creates portal_news and portal_events
node --env-file=.env src/server.js
```

The site is then at `http://localhost:8080`. The settings are documented in `.env.example`.

To look at the pages without a database, with made-up players, events and news:

```sh
npm install
node testing/demo_server.js
```

It prints the address and the demo accounts to sign in with.

The database user needs these rights and nothing more:

```sql
CREATE USER 'portal'@'%' IDENTIFIED BY 'a-strong-password';
GRANT SELECT, INSERT ON xidb.accounts TO 'portal'@'%';
GRANT UPDATE (password, current_email, timelastmodify) ON xidb.accounts TO 'portal'@'%';
GRANT SELECT ON xidb.accounts_totp TO 'portal'@'%';
GRANT SELECT ON xidb.accounts_sessions TO 'portal'@'%';
GRANT SELECT ON xidb.chars TO 'portal'@'%';
GRANT SELECT ON xidb.char_stats TO 'portal'@'%';
GRANT SELECT ON xidb.char_jobs TO 'portal'@'%';
GRANT SELECT ON xidb.char_look TO 'portal'@'%';
GRANT SELECT ON xidb.char_profile TO 'portal'@'%';
GRANT SELECT ON xidb.conquest_system TO 'portal'@'%';
GRANT SELECT ON xidb.zone_settings TO 'portal'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON xidb.portal_news TO 'portal'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON xidb.portal_events TO 'portal'@'%';
```

Create the two portal tables with an administrator account first (`sql/portal_tables.sql`), since
the user above may not create tables.

### News and events

Sign in with an account that owns a GM character and open `/admin` (the "Staff" entry in the
menu). Times are entered in UTC. An event is shown from its start time until its end time; the one
marked as featured gets the large banner on the home page. A news post with a future time stays
hidden until then. The text is plain text; an empty line starts a new paragraph.

### "Server requested authentication using sha256_password"

This appears when the database user signs in with `sha256_password` or `caching_sha2_password`
(the MySQL 8 default) over an unencrypted connection. Pick one:

- Database on the same machine as the portal: nothing to do, as long as `XI_NETWORK_SQL_HOST` is
  `127.0.0.1` or `localhost`.
- Database in Docker or on a private network you trust: set
  `XI_NETWORK_SQL_ALLOW_PUBLIC_KEY_RETRIEVAL=true`.
- Database reached over any other network: set `XI_NETWORK_SQL_TLS=on` (or `verify`) so the
  connection is encrypted.

### With Docker

Add this service to your own `docker-compose.yml` (not to `dev.docker-compose.yml`):

```yaml
  account_portal:
    build: ./tools/account_portal
    restart: unless-stopped
    environment:
      <<: *dbcreds
      XI_NETWORK_SQL_HOST: database
      XI_NETWORK_SQL_PORT: 3306
      XI_NETWORK_SQL_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true'
      SERVER_NAME: CotZ
      SERVER_ADDRESS: play.example.com
      GAME_HOST: game
      PORTAL_SECRET: change-me-to-a-long-random-string
      TURNSTILE_SITE_KEY: ''
      TURNSTILE_SECRET_KEY: ''
      TRUST_PROXY: 1
    ports:
      - "8080:8080"
    depends_on:
      database:
        condition: service_healthy
```

## Putting it on the internet

- Serve it over HTTPS through a reverse proxy (Caddy, nginx or Cloudflare) and set `TRUST_PROXY`
  to the number of proxies in front of it. Without that, every visitor shares one rate limit and
  the session cookie is not marked `Secure`.
- Set `PORTAL_SECRET` and turn the captcha on. Turnstile keys are free at
  https://dash.cloudflare.com under Turnstile.
- Once the page works, you can set `ACCOUNT_CREATION = false` in `settings/login.lua` so that
  accounts can only be created here, where the captcha and rate limits apply.

## Tests

```sh
npm install
npm test
```

The tests run the whole app against an in-memory stand-in for the database
(`testing/fake_db.js`), so they need no MariaDB.

## Art and fonts

The pictures in `public/art` were generated for this portal and contain no official game artwork
or logos. The fonts in `public/fonts` are Cinzel and Inter, both under the SIL Open Font License;
the license texts are next to them.

### Replacing a picture

Every link to a file in `public/` carries a `?v=` value made from the file's content, for example
`/art/hero.jpg?v=1a2b3c4d5e6f`. Browsers keep versioned files for a year, and a replaced file gets
a new address, so visitors see new art on their next page load. You can overwrite a picture and
keep its file name. No restart is needed.
