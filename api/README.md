# Nevio signup API

Pilot requests from the website are stored here: a Cloudflare Worker (`src/index.js`) with a
Cloudflare D1 database (`migrations/`). The website itself stays a static page on GitHub Pages; only
the form talks to this API.

```
browser ──POST /v1/signup──▶ Worker ──▶ D1 database (signups)
   │                          ├─▶ Turnstile check (optional, bot protection)
   │                          └─▶ Resend email to the team (optional)
   └─ if the API can't be reached: FormSubmit email, then a copy-and-send box
team ──Cloudflare Access sign-in──▶ nevio-admin Worker: / (table) and /signups.csv
```

What the Worker enforces, whatever the page does:

- Only the site's own origins (`ALLOWED_ORIGINS`) may send, as JSON, under 16 KB.
- Every field is checked again: required fields, the role list, a real-looking email, length caps,
  consent ticked. Control characters and line breaks are stripped from one-line fields.
- At most `RATE_LIMIT_PER_HOUR` requests an hour from one network address, counted with a keyed
  hash of the address (never the address itself), deleted after a day.
- The same email within a day is stored once. The hidden trap field gets a fake success.
- With `TURNSTILE_SECRET` set, only a token Cloudflare accepts, issued on our own site, gets through.
- Queries are parameterised; the admin view escapes everything and the CSV export neutralises
  spreadsheet formulas.
- Signups older than `RETENTION_DAYS` (two years) are deleted every night (`privacy.html` says so).
- No patient information is collected or accepted. Cloudflare signs HIPAA business associate
  agreements only on enterprise plans, so keep it that way.

## Live now

- API: `https://nevio-api.nevio-health.workers.dev` (Cloudflare account's `workers.dev` subdomain: `nevio-health`)
- Database: D1 `nevio-signups` (id in `wrangler.jsonc`)
- Bot check: a Turnstile widget "Nevio pilot form" for `nevio.systems` (and the old github.io address), managed mode, shown only when
  Cloudflare needs a click; the Worker also requires the token's action to be `pilot`
- Secrets set: `IP_SALT`, `TURNSTILE_SECRET`. Not yet: `RESEND_API_KEY`, `NOTIFY_EMAIL`, so for now the page
  also sends the team the usual email copy through FormSubmit (`EMAIL_COPY` in `index.html`)
- See signups: Cloudflare dashboard, Storage & databases, D1, `nevio-signups`, Explore data (or the
  commands under "Day to day"), or the team's view: https://nevio-admin.nevio-health.workers.dev/ (CSV at
  `/signups.csv`), behind Cloudflare Access. Zero Trust team `nevioteam`; Access application "Nevio signups";
  reusable policy "Nevio team" (add teammates' emails there); sign-in by email one-time code or Cloudflare
  account. Preview URLs are off for both Workers, so nothing outside Access serves the admin code.
- Deploys: `.github/workflows/api.yml` tests every change to `api/` and deploys both Workers when `main`
  changes, once the repository has the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.

## One-time setup (about 20 minutes)

You need a free Cloudflare account. Run these from `api/`:

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler d1 create nevio-signups
```

Copy the `database_id` it prints into `wrangler.jsonc`, then create the tables and set the one
required secret (paste a long random string when asked, for example the output of
`openssl rand -hex 32`):

```bash
npx wrangler d1 migrations apply nevio-signups --remote
```

```bash
npx wrangler secret put IP_SALT
```

```bash
npx wrangler deploy
```

`deploy` prints the API's address, like `https://nevio-api.<account>.workers.dev`. Point the website
at it (this also updates the page's Content-Security-Policy and script hashes), then commit and push:

```bash
node api/configure-page.mjs --api https://nevio-api.<account>.workers.dev
```

### Email the team when a request arrives (recommended)

Create a free account at resend.com and an API key, then:

```bash
npx wrangler secret put RESEND_API_KEY
```

```bash
npx wrangler secret put NOTIFY_EMAIL
```

Without your own domain, Resend only delivers to the address you signed up with, which is all this
needs. Once Nevio has a domain, verify it in Resend and set `NOTIFY_FROM` to an address on it.

Once those emails arrive, set `EMAIL_COPY` to `false` in `index.html`, so the team gets one email per
request, not two. To also drop the FormSubmit backup and take the personal address out of the page
source, set `FORM_ENDPOINT` to `""` and run `node api/configure-page.mjs --hashes`. Update
`privacy.html` (and its version, with `POLICY_VERSION`) when the email service changes.

### Bot protection with Turnstile (recommended)

In the Cloudflare dashboard, Turnstile, add a widget for `wangzi621.github.io` (managed mode). Then:

```bash
npx wrangler secret put TURNSTILE_SECRET
```

```bash
node api/configure-page.mjs --api https://nevio-api.<account>.workers.dev --turnstile <site key>
```

### The team's sign-in and admin view

The team's view is a second Worker, `nevio-admin`: the same code with `MODE=admin`, sharing the
database. It has no signup route, and the public `nevio-api` has no admin route, so Cloudflare Access
can lock the whole admin Worker without ever putting a sign-in in front of the public form.

1. Cloudflare dashboard, Zero Trust: pick a team name (it becomes `<team>.cloudflareaccess.com`) and
   the Free plan (up to 50 users; Cloudflare asks for a card but doesn't charge it).
2. Deploy the admin Worker once (`npx wrangler deploy --env admin`, or let the GitHub workflow do it).
3. Workers & Pages, `nevio-admin`, Settings, Domains & Routes: turn on Cloudflare Access for its
   `workers.dev` address, and allow only the team's email addresses.
4. Copy the team domain and the Access application's Audience (AUD) tag into `ACCESS_TEAM_DOMAIN` and
   `ACCESS_AUD` under `env.admin.vars` in `wrangler.jsonc`, and deploy again.

The Worker checks the Access token's signature, audience, issuer and expiry itself, so the view stays
closed even if Access is misconfigured, and answers "not found" until both values are set. Then open
`https://nevio-admin.nevio-health.workers.dev/` (sign in with a one-time code by email).

### The pilot pipeline (src/admin.js)

The admin view is where the team runs every pilot, from request to results. Plain HTML forms, no script;
every POST must come from the admin's own origin, and every value is escaped.

- **Requests** (`/`): each pilot request by stage: New, Replied, Call held, Letter of interest, Enrolled,
  Not now. Open one (`/r/<id>`) to set its stage, keep notes (never patient information), draft a reply
  in your mail app (first reply, after the call, not now), enroll the clinic, or delete the request when
  someone asks.
- **Sites** (`/sites`, `/s/<code>`): enrolling makes the clinic pilot site S01, S02 and so on. Its page
  has the checklist (IRB protocol number, app users, the drafted welcome email, setup visit, monthly
  export, close), its status (Setting up, Active, Closed) and notes.
- **Playbook** (`/playbook`): every step in order, linking the documents in `pilot-kit/`.
- CSV downloads at `/signups.csv` and `/sites.csv`.

Migration `0002_pipeline.sql` adds the notes, stage and site columns and the `sites` table; the deploy
workflow applies migrations before it deploys. The nightly purge also deletes closed sites two years
after they close.

App access: the pilot app at `https://nevio.systems/app/` sits behind a second Access application,
**Nevio pilot app** (path `nevio.systems/app`, 30-day sessions), with the **Nevio team** policy and a
**Nevio pilot sites** policy. To let a site's clinicians in, add their work emails (listed on the site's
page) to the Nevio pilot sites policy: Zero Trust, Access, Policies.

## The nevio.systems domain

- `infra/nevio.systems.zone` holds the site's DNS records (GitHub Pages, plus a monitoring-only DMARC
  record). Import it in Cloudflare (nevio.systems, DNS, Records, Import and Export) with proxying off.
- Email: Cloudflare Email Routing forwards addresses like `hello@nevio.systems` to a personal inbox (free).
  It adds its own MX and SPF records. To reply from the address in Gmail, add it under "Send mail as"
  with Resend's SMTP server once the domain is verified in Resend.
- `ALLOWED_ORIGINS` already lists `https://nevio.systems` and `https://www.nevio.systems`, and the deploy
  workflow adds them to the Turnstile widget (`sync-turnstile.mjs`; the token needs Turnstile Edit).
- The site serves from https://nevio.systems (the `CNAME` file) since Nov 29, 2026; the old github.io
  address redirects there. Email Routing forwards hello@, jason@, privacy@, security@ and signups@ to
  the team's inbox.

## Day to day

See the newest requests without the admin view:

```bash
npx wrangler d1 execute nevio-signups --remote --command "SELECT created_at, name, organization, email, status FROM signups ORDER BY created_at DESC LIMIT 20"
```

Set a stage without the admin view (new, replied, call, interested, enrolled, declined):

```bash
npx wrangler d1 execute nevio-signups --remote --command "UPDATE signups SET status = 'replied' WHERE email = 'name@clinic.org'"
```

Someone asks to be deleted (the privacy notice promises this):

```bash
npx wrangler d1 execute nevio-signups --remote --command "DELETE FROM signups WHERE email = 'name@clinic.org'"
```

D1 keeps 7 days of Time Travel history on the free plan, so a mistake can be rolled back.

## Develop and test locally

Create `api/.dev.vars` (never committed):

```
ALLOWED_ORIGINS="http://127.0.0.1:8124"
IP_SALT="local-test-salt"
RATE_LIMIT_PER_HOUR="40"
```

```bash
npx wrangler d1 migrations apply nevio-signups --local
```

```bash
npx wrangler dev --local --port 8787 --test-scheduled
```

In another terminal, the unit tests and the integration tests against the local Worker and database:

```bash
API_URL=http://127.0.0.1:8787 npm test
```
