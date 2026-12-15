# Tater Cooks — a personal digital cookbook

Tater Cooks is a self-hosted recipe collection with a mid-century modern design. It imports recipes from web pages or from text you paste in from an AI chat. You review every imported recipe before it is saved. Ingredient amounts scale exactly, using fractions. There is a hands-free cooking mode with timers.

- **Stack:** React 19 + Vite + TypeScript + React Router on the web side; Node + Fastify + SQLite (`node:sqlite`) on the server side.
- **Shared package:** the quantity parser and scaler live in a shared package, used by both the browser and the server.
- **Users:** one person (or one household) behind a password. Tater Cooks is not meant to be a public website.

---

## Requirements

- Node.js **22.13 or newer**. Version 24 LTS is recommended, and `.nvmrc` is included. Tater Cooks uses the built-in `node:sqlite` module, so there is no native build step.
- npm 10 or newer.
- Optional: Playwright's Chromium, for the end-to-end tests (`npx playwright install chromium`).

## Local development

```bash
npm install
npm run seed        # optional: adds 6 sample recipes tagged "sample" (development only)
npm run dev         # API on http://127.0.0.1:3000 and web on http://localhost:5173
```

Open <http://localhost:5173>. In development with no `.env`, the API listens on loopback only and requires no login (`AUTH_MODE=none`). To try the login screen locally, follow step 2 of "Production" below and restart.

Useful commands:

| Command | What it does |
| --- | --- |
| `npm run dev:api` / `npm run dev:web` | Run one side only. The web dev server proxies `/api` to `API_PORT` (default 3000). |
| `npm run typecheck` | `tsc` for shared, api and web |
| `npm run lint` | ESLint (flat config) |
| `npm test` | Vitest: shared parser/scaler, API (routes, SSRF, extraction), and web components (jsdom) |
| `npm run test:e2e` | Playwright, desktop and Pixel 7. Builds the app and runs it against a temporary database. |
| `npm run build:pages` | Builds the browser-only version (see "GitHub Pages" below) into `apps/web/dist-pages` |
| `npm run test:e2e:pages` | Playwright smoke test of that build, served under `/tater_cooks/` |
| `npm run check` | typecheck + lint + test + build |

## Production

1. **Build**
   ```bash
   npm ci
   npm run build                 # creates apps/web/dist and apps/api/dist
   ```
2. **Set a password.** It is stored only as a scrypt hash.
   ```bash
   npm run hash-password         # prompts twice, then prints APP_PASSWORD_HASH='scrypt$…'
   cp .env.example .env          # paste the printed line into .env
   ```
3. **Run**
   ```bash
   npm start                     # NODE_ENV=production; serves the API and the built web app on HOST:PORT
   ```
   The server will not start in production without authentication. Check that it is up with `curl http://127.0.0.1:3000/api/health`.
4. **Put HTTPS in front of it.** Session cookies are `Secure` in production, so you must serve the app over HTTPS. Keep `HOST=127.0.0.1` and use a reverse proxy:
   - [`deploy/Caddyfile.example`](deploy/Caddyfile.example): automatic TLS. It also shows an alternative where Caddy handles the login (`AUTH_MODE=proxy`).
   - [`deploy/mise.service.example`](deploy/mise.service.example): a hardened systemd unit with the database on `/var/lib/mise`.

   If you only want to use it on your own machine, you can skip TLS by setting `COOKIE_SECURE=false` and keeping `HOST=127.0.0.1`.

## GitHub Pages (browser-only version)

GitHub Pages can only serve static files, so it can't run the Tater Cooks server. The workflow in [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publishes a **browser-only build** instead. Every push to `main` triggers it; it runs typecheck, lint and unit tests, then publishes.

- **Storage:** each visitor's recipes are kept in *their own browser* (IndexedDB). Nothing is uploaded, there is no shared data, and one visitor can never see another's recipes. That's why this build needs no login.
- **What works:**
  - Everything except importing from a link: pasted-text import, editing, scaling, cooking mode and print.
  - Backup download and restore. The backup file uses the same format as the server, so it can move a cookbook to a self-hosted Tater Cooks later.
  - An "Add sample recipes" button on the empty cookbook.
- **What doesn't:**
  - Link import (it needs the server's safe fetcher); the Import page explains this and offers paste instead.
  - Recipes don't follow you between browsers or devices except through a backup file.
  - Clearing site data erases them; the app asks the browser for persistent storage, but download backups regularly.

One-time setup: in the GitHub repo, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The site is then published at `https://<user>.github.io/<repo>/`.

To build it locally:

```bash
MISE_BASE=/tater_cooks/ npm run build:pages
cd apps/web && MISE_BASE=/tater_cooks/ npx vite preview --outDir dist-pages   # http://localhost:4173/tater_cooks/
```

### Configuration

Every setting is listed in [`.env.example`](.env.example), which contains placeholders only. The main ones:

| Variable | Default | Notes |
| --- | --- | --- |
| `AUTH_MODE` | `password` when a hash is set. `none` only in development on loopback. | `password`, `proxy` (trusts `PROXY_USER_HEADER` from a reverse proxy; loopback listener required), or `none` (loopback only). |
| `APP_PASSWORD_HASH` | — | Output of `npm run hash-password`. Never put the plain-text password here. |
| `DATABASE_PATH` | `./data/mise.db` | Put this on persistent storage. The directory is created if missing. |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | |
| `COOKIE_SECURE` | `true` in production | |
| `RESPECT_ROBOTS` | `true` | URL import honors `robots.txt`. |
| `IMPORT_TIMEOUT_MS` / `IMPORT_MAX_BYTES` | 10 s / 5 MiB | |

## Data, backups and migrations

- **Storage:** a single SQLite file in WAL mode (`DATABASE_PATH`). Ingredients, steps and tags are stored as validated JSON columns.
- **Migrations:** these run automatically at startup, inside a transaction, and are tracked in `schema_migrations`. They only add changes; Tater Cooks never drops or overwrites an existing database. Migrations live in `apps/api/src/db/migrations/index.ts`. To change the schema, append a new `{ version, up }` entry and never edit an old one.
- **File backup (recommended before upgrading):** this takes a consistent snapshot while the server is running.
  ```bash
  npm run db:backup                                      # writes data/backups/mise-YYYY-MM-DD-HH-MM.db
  npm run db:backup -- /path/to/backup.db                # writes to a path you choose
  npm run db:backup:prod --workspace @mise/api           # same, using the built bundle (no tsx needed)
  ```
  To restore, stop the server, replace the file at `DATABASE_PATH` with the backup (and delete any `-wal`/`-shm` files next to it), then start the server again.
- **Portable export:** go to **Settings → Download backup** to save JSON (`format: "mise-cookbook", version: 1`). **Settings → Restore** previews the file first and shows how many recipes are new and how many conflict. You choose whether to *skip existing* or *replace existing*. The restore is all-or-nothing and never deletes recipes that are not in the file.

## Features

- **Collection:**
  - Search across title, ingredients, tags and notes; filter by category and tag; favorites.
  - Sort by recently added, recently cooked, A–Z, or total time.
  - Search and filter state is kept in the URL, so the back button returns you to the same view.
- **Recipe page:**
  - Ingredients you can scale, steps with timers you can start with one tap, a "mark cooked" log, and inline notes.
  - Duplicate, delete (with confirmation), and printing with its own print styles.
- **Scaling** is exact, using fractions:
  - 4 → 6 servings turns 1 cup into 1½ cups.
  - Ranges are scaled at both ends.
  - For package sizes like "1 (14 oz) can", the can count is scaled and the package size is left alone.
  - Amounts that can't be scaled precisely are shown to the nearest kitchen fraction and marked with ≈.
  - Items with no amount ("salt to taste") are left alone.
  - Eggs and other whole items are never silently rounded. You get a "Partial amount" note instead.
  - Choose Unicode or ASCII fractions in Settings.
- **Cooking mode:**
  - Full screen, one step at a time, with arrow keys and swipe-sized buttons.
  - It holds a screen wake lock only after you turn it on, and releases it when you leave.
  - Ingredient side panel; a timer tray with a chime, vibration and screen-reader announcements.
- **URL import:**
  - Fetched on the server; reads JSON-LD (including `@graph`) first, then microdata/RDFa, then a cautious DOM fallback.
  - Warns you about duplicates (by normalized source URL).
  - Gives a friendly message when a site blocks access, with "paste the text instead" as a fallback.
- **Pasted-text import:**
  - Turns a ChatGPT/Claude/Gemini answer (Markdown, bold headings, tables, numbered and nested steps) into one or more draft recipes. No LLM call and no API key needed.
  - Strips the chat chatter around the recipe.
  - If the text holds several recipes, you can import one or combine them as sections.
- **Review before save:** every import opens in the full editor. Warnings are attached to the fields they concern, and the original text is shown for reference. Nothing is saved until you press Save.
- **Editor:**
  - Ingredient rows show live parse status as you type. Pasting several lines splits them into rows. Section headings, reordering with buttons or drag, and a details editor are included.
  - A guard warns you about unsaved changes, both inside the app and when you close the tab.
- **Design and access:**
  - Fraunces + Manrope, the specified color palette, and a geometric still life on the home page. It is a lazy-loaded WebGL scene on capable desktops and an SVG everywhere else, including with reduced motion.
  - Keyboard and screen-reader support throughout. Every token pair used for text meets WCAG AA (see `apps/web/src/styles/tokens.css`).

## Security model

- **Login:**
  - Password logins use scrypt; failed logins are rate-limited (10 per 15 minutes).
  - Sessions are random tokens. Only their SHA-256 hash is stored, and the cookie is HttpOnly, SameSite=Strict and Secure.
  - Every request that changes data must send the `x-mise-request` header and a matching `Origin` (CSRF protection).
- **SSRF protection for URL import:**
  - Only http(s) on standard ports is allowed.
  - The DNS answer is checked *when the connection is made*. Private, loopback, link-local, CGNAT, multicast and IPv4-mapped addresses are refused, which also defeats DNS rebinding.
  - Every redirect is checked again; a maximum of 5 redirects is followed.
  - Timeouts, a cap on the decompressed size, an HTML content-type check, `robots.txt`, a limit of 3 concurrent imports, and a rate limit of 30 imports per minute.
  - Tater Cooks never bypasses paywalls, logins, CAPTCHAs or anti-bot pages.
- **Response headers:** a strict CSP, `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, and `frame-ancestors 'none'`. Remote recipe images are loaded with `referrerpolicy="no-referrer"`.
- **Logs** record the method, path and status only, never request bodies, recipe text or credentials.

## Project layout

```
packages/shared   quantity/rational math, units, ingredient parser + formatter, text import, zod schemas
apps/api          Fastify server, SQLite repository + migrations, import (safe fetch, robots, extraction), backup, auth
apps/web          React app: features/{recipes, importing, scaling, cooking-mode, settings, home-scene}
tests/fixtures    HTML pages and pasted AI answers used by the parser tests
tests/e2e         Playwright journeys (desktop + mobile)
tests/e2e-pages   Playwright smoke test of the browser-only (GitHub Pages) build
deploy            Caddy and systemd examples
```

## Deviations from the spec

- **`secondary` field on ingredients:** this holds a second measurement, such as the 250 g in "2 cups (250 g) flour". It is scaled alongside the main amount, so neither is lost or turned into a note.
- **Delete:** deleting asks for confirmation instead of offering an undo toast. Restoring after a delete would need soft-delete storage, which isn't worth it for a single user.
- **Photos:** recipe photos are image URLs only (usually taken from the import); there is no uploading or storing of photos.
- **Pasted-text import** is rule-based only. The optional server-side LLM adapter was not built, so no API keys are needed or stored.

## Known limitations

- **No unit conversion:** there is no metric ↔ US conversion and no "1½ tsp → ½ tbsp" simplification. Amounts stay in the units the recipe used.
- **robots.txt:** if a site's `robots.txt` can't be reached (timeout or 5xx), the import is allowed. A 4xx response also counts as "no rules".
- **Blocked sites:** some sites (for example simplyrecipes.com when tested) send bots a 403. Tater Cooks reports this and suggests pasting the text instead.
- **The DOM fallback is heuristic:** it always shows a warning, and the result needs a careful review.
- **`node:sqlite` is still flagged experimental** in Node 22–25 and prints a one-time warning at startup. The API surface Tater Cooks uses is small and has been stable.
- **Large script chunks:** the main JS chunk is about 230 kB gzipped. The three.js chunk (about 245 kB gzipped) is fetched only on desktop browsers with WebGL that haven't asked for reduced motion; it isn't preloaded anywhere else.
- **`npm audit` warning:** it reports a moderate advisory in `css-what`, which comes in through cheerio. It applies only to selectors taken from untrusted input; Tater Cooks only uses fixed selectors.
- **Single user:** there is one cookbook and one login, with no per-user data separation.
