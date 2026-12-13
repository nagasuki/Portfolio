# Portfolio Cloudflare Pages

A static portfolio with Cloudflare Pages Functions, D1 for editable site/project content and analytics, and R2 for uploaded media. The site is served directly from this directory (`pages_build_output_dir = "."`); there is no frontend build step.

## Stack overview

- Static HTML, CSS, and browser JavaScript
- Cloudflare Pages Functions under `functions/`
- D1 binding `DB` for site content, projects, and analytics
- R2 binding `MEDIA` for uploaded images and videos
- Cloudflare Access with Google as the identity provider for owner-only admin access

## Local development

1. Install the project dependencies with `npm install` (Wrangler is a development dependency).
2. Copy `.dev.vars.example` to `.dev.vars` and set local-only values. Do not commit `.dev.vars`.
3. Ensure the local D1 database has migrations `0001_init.sql` through `0005_analytics_daily.sql` applied in order and that a local R2 bucket is available for upload testing.
4. Run `npm run dev` to start the local Pages development server. No site compilation step is required.

Cloudflare Access may not protect a local server. For local admin testing, set a development-only `ADMIN_TOKEN` in `.dev.vars` and enter it in the token field. The token field is a local/CLI fallback, not the normal production sign-in: the dashboard only shows it when the API reports that a token can actually be used.

## Cloudflare Access setup (Google sign-in)

Configure this before enabling production editing:

1. In **Cloudflare Zero Trust → Settings → Authentication → Login methods**, add Google as an identity provider and complete Google's OAuth configuration.
2. Under **Access → Applications**, create a self-hosted application for the portfolio hostname. Protect `/admin.html` and `/api/admin/*` (create separate path-scoped applications if the dashboard requires it). Every application carries its own AUD tag, so when the admin page and the admin API live in two applications, put both tags in `ACCESS_AUD` as a comma-separated list — a JWT minted for the API application will otherwise fail the audience check with HTTP 401.
3. Add an **Allow** policy limited to the site owner's exact Google email address. Do not allow all authenticated users.
4. Copy the Access application's **AUD tag** and the Zero Trust team domain. Set those values as `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` in the Pages environment variables, and set the same owner address in `ADMIN_EMAIL`. All three are required: without `ADMIN_EMAIL` any identity that passes the Access policy would be accepted, so the Functions treat a partially configured Access setup as unconfigured (HTTP 503).
5. Test the real hostname after configuring Access. Include any clean URL alias such as `/admin` in the Access policy if one is enabled. Do not rely on a local test to prove the production policy is active.
6. For an Access-only deployment, **delete `ADMIN_TOKEN`** from the Pages environment variables and redeploy. The dashboard then hides the token field and accepts only a Cloudflare Access session.

The Functions verify the Access JWT in addition to the outer Access policy. If no admin credential configuration is present, admin APIs fail closed with HTTP 503; if configured credentials are invalid, they reject the request with HTTP 401 and a `detail` that names the failing check. The dashboard maps that detail to a concrete instruction, and the same `mode` (`access`, `token`, `token+access`, `access-incomplete`, `unconfigured`) decides whether the token field is shown at all.

| Dashboard message | Meaning | Fix |
| --- | --- | --- |
| `No Cloudflare Access token reached the API` | `/api/admin/*` is not covered by the Access application, so no assertion header is attached. | Add `api/admin/*` to the application's paths. |
| `Access rejected the token audience` | `ACCESS_AUD` does not match the application that covers the API. | Copy the AUD again; comma-separate the tags when two applications are involved. |
| `Signed-in Google account is not the allowed admin` | `ADMIN_EMAIL` differs from the signed-in address. | Set `ADMIN_EMAIL` to that exact address. |
| `ACCESS_TEAM_DOMAIN does not match` | Wrong Zero Trust team host. | Use `your-team.cloudflareaccess.com`, without `https://`. |
| `No admin credential is configured` | Neither path is set for this environment. | Set the three Access variables, or a local `ADMIN_TOKEN`. |

## Environment variables

Set production values in **Cloudflare Dashboard → Workers & Pages → portfolio project → Settings → Variables and Secrets**. Use the same variables in `.dev.vars` only for local work.

| Variable | Required | Purpose |
| --- | --- | --- |
| `ADMIN_TOKEN` | Optional, local only | Local/CLI fallback credential. Use a strong secret; do not publish it or commit it. Remove it from production when Cloudflare Access is your only sign-in, otherwise the page keeps offering a token field. |
| `ACCESS_TEAM_DOMAIN` | Yes for Access auth | Your Zero Trust team host, for example `your-team.cloudflareaccess.com` (without `https://`). |
| `ACCESS_AUD` | Yes for Access auth | The AUD tag copied from the portfolio Access application. |
| `ADMIN_EMAIL` | Yes for Access auth | Owner's email address. The Function rejects any Access JWT whose verified email does not match. If this is missing, an Access-only setup is treated as unconfigured and the admin APIs answer 503. |
| `ASSET_BASE_URL` | Required for public uploaded media URLs | Public base URL for the R2 media bucket, including any required trailing slash. |

`ACCESS_CERTS_URL` may be set for local JWT-fixture testing; in normal Cloudflare use the Functions fetch the team's Access JWKS endpoint automatically. Keep all production secrets and variables out of source control.

## Database migrations

Apply migrations in this order, once per database:

1. `migrations/0001_init.sql`
2. `migrations/0002_add_project_demo_url.sql`
3. `migrations/0003_add_analytics_counts.sql`
4. `migrations/0004_admin_hardening.sql`
5. `migrations/0005_analytics_daily.sql`

For a remote D1 database, the owner/operator should apply each file sequentially, for example:

```sh
npx wrangler d1 execute portfolio-db --remote --file=./migrations/0001_init.sql
npx wrangler d1 execute portfolio-db --remote --file=./migrations/0002_add_project_demo_url.sql
npx wrangler d1 execute portfolio-db --remote --file=./migrations/0003_add_analytics_counts.sql
npx wrangler d1 execute portfolio-db --remote --file=./migrations/0004_admin_hardening.sql
npx wrangler d1 execute portfolio-db --remote --file=./migrations/0005_analytics_daily.sql
```

`0002_add_project_demo_url.sql` is intentionally a no-op: `projects.demo_url` is declared directly in `0001_init.sql`, and SQLite has no `ADD COLUMN IF NOT EXISTS`, so re-adding it would break the chain. `0004_admin_hardening.sql` and `0005_analytics_daily.sql` use `IF NOT EXISTS`, so they are safe to re-apply. Do not skip earlier migrations on a fresh database.

`npm run d1:migrate` applies all five files in order. For the remote database run each file with `--remote` as shown above.

`0005_analytics_daily.sql` adds `analytics_daily`, which stores one row per day and metric so the dashboard can show a daily series and arbitrary date ranges. Its history starts when the migration is applied — visits counted before that stay in the all-time totals in `analytics_counts` and cannot be reconstructed. Days are bucketed in Asia/Bangkok (UTC+07:00), matching the dashboard labels.

## Case study social metadata (server-rendered)

`functions/project.html.js` runs for `/project.html` (listed in `_routes.json`) and injects the per-project `<title>`, description, canonical URL and Open Graph / Twitter tags into the HTML before it is sent. Link-preview crawlers such as Discord, LinkedIn and Facebook do not execute JavaScript, so the metadata set by `project.js` alone is invisible to them.

The handler falls back to the untouched static response whenever anything is missing or fails — no slug, an unknown or unpublished slug, a D1 error, or unexpected markup — so a metadata problem can never take the case study page down. `project.js` still updates the same tags in the browser, which keeps client-side navigation and the no-SSR local development path working.

## Dynamic media keys

Media served from `/api/media/*` is cached with `cache-control: public, max-age=31536000, immutable`. **Replacing the bytes behind an existing key will not reach visitors** — the edge keeps serving the old file. Upload optimised media under a new key (for example `cover-v2.webp` / `video-v2.mp4`) and repoint `coverImageKey` or `mediaSrc` on the project instead.

## Deploy

After reviewing the target account, variables, Access policy, and migrations, the owner can deploy the static root and Functions with:

```sh
wrangler pages deploy .
```

This repository change does not deploy anything. Verify the hostname, Access sign-in, admin routes, public reads, and 404 behavior after the owner deploys.

> **Production data safety — NEVER run `npm run d1:seed` against production.** The seed generator deletes every row from `site_content` and `projects`, then writes the checked-in seed data, which may be stale and can destroy live portfolio content. Its generator now refuses to run unless `SEED_CONFIRM=delete-everything` is set; that confirmation is not proof that a database is safe. Only use it against a disposable local/test database after reviewing the generated SQL.
