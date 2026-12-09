# Account portal

A small web page where players create their own game account, instead of typing it into the
xiloader prompt. It is a Node.js app (Express) that serves one signup form and writes the new
account straight into the server's `accounts` table.

## What it does

- Creates the account exactly like the login server does (`src/login/auth_session.cpp`,
  `LOGIN_CREATE`): next free id starting at 1000, bcrypt password (`$2a$`, cost 12), normal
  status, user privilege.
- Username: 3 to 16 letters, numbers or underscores. Names are unique regardless of case.
- Password: 8 to 32 printable characters without spaces. 32 is the login server's own limit.
- Email is optional and is stored in `current_email` and `registration_email`.

## Security

- Rate limiting per IP address: 3 new accounts per hour (`SIGNUPS_PER_HOUR`), 20 attempts per
  15 minutes, 120 requests per minute overall.
- Optional Cloudflare Turnstile captcha, turned on by setting both `TURNSTILE_*` keys.
- CSRF protection with a signed double-submit token, plus a hidden honeypot field for bots.
- Strict Content-Security-Policy and the other `helmet` headers.
- All queries are parameterised. Passwords are never logged.

## Running it

Requires Node.js 20 or newer.

```sh
cd tools/account_portal
npm ci --omit=dev
cp .env.example .env    # then edit it
node --env-file=.env src/server.js
```

The page is then at `http://localhost:8080`. The settings are documented in `.env.example`.
The database user only needs `SELECT` and `INSERT` on the `accounts` table:

```sql
CREATE USER 'portal'@'%' IDENTIFIED BY 'a-strong-password';
GRANT SELECT, INSERT ON xidb.accounts TO 'portal'@'%';
```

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
  to the number of proxies in front of it. Without that, every visitor shares one rate limit.
- Set `PORTAL_SECRET` and turn the captcha on. Turnstile keys are free at
  https://dash.cloudflare.com under Turnstile.
- Once the page works, you can set `ACCOUNT_CREATION = false` in `settings/login.lua` so that
  accounts can only be created here, where the captcha and rate limits apply.

## Tests

```sh
npm install
npm test
```
