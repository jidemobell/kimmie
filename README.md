# Kimmie

*A private two-person PWA for the long-distance days — a planner for the journey from match → meet → welcome home, with a shared view of two clocks, flexible Days to Hug countdowns, an active plan with a duration counter, and a relationship-evidence garden.*

Named **Kimmie**, built for a Dublin ↔ Hong Kong couple who are finding their way to the same room. The palette borrows the Unalone pinks: deep plum and berry, rose and blush, with a little Unalone peach and cream.

## What is in v0

- **Our day** — three calm cards: a **Days to Hug** countdown, the pinned **active plan** with its duration counter, and a compact strip with both live clocks and the shared awake-hours summary (handles Irish summer time).
  - Days to Hug starts **unset** on purpose. There is no assumed date for Dublin, a visa or a flight. Set the date only when it is confirmed; edit or clear it at any time.
  - **Active plan card** — one plan from the Hug List is pinned here. If it has dates, it shows a live duration counter: countdown to the target (“12 days to go · Day 3 of 15”), “Day X and counting” when there’s no target, or “Starts in N days”. With both start and target dates it also shows a progress bar.
- **The Hug List** — the planner: a flexible list of plans/milestones that starts **empty**. Nothing about the wedding, visa route or destination is assumed. Add plans whenever they become real; edit or remove them any time. Optional quick-add ideas include **“Paperwork ceremony in Hong Kong”** (a simple civil ceremony for the papers — the proper celebration comes later), “Gather documents”, “Hong Kong visa application”, “Set our Days to Hug date”, “Book the next flight”, “Plan the proper celebration” and “First night together”. Each plan can have optional start and target dates and can be pinned as the single active plan on Our day. Ticking a plan off adds a dated Evidence Garden entry and clears its active pin; reopening or removing it takes that entry with it.
- **Evidence Garden** — visits, flights, photos, receipts, chat exports, matchmaker notes and Hug List plans in one chronological timeline. Add a photo (up to 8 MB), filter by type, export a JSON index, or open a printable **Evidence Index** (Print → Save as PDF).
- **Private invite flow** — one phone creates the space; Kimmie shares a 6-character code, link or QR; the other phone joins. No account or app store required.
- **Preview mode** — a sample space with both sides available so you can try every screen on one device. It is clearly labelled sample data and includes three sample plans — the paperwork ceremony (pinned as active with dates to show the counter), documents (ticked off), and the later proper celebration — with Days to Hug left unset.
- **Phone-first PWA** — installable manifest and icons, an **Apple Home Screen icon** (`apple-touch-icon`) plus **13 branded iPhone launch screens** (`apple-touch-startup-image`) so Kimmie opens full-screen without a white flash, cached app shell, safe-area spacing, 16px mobile inputs, bottom navigation, install guidance (including a Safari/Chrome hint when opened from WhatsApp), and an **offline last-synced snapshot** when the connection drops.

## Run it

```bash
npm install

npm run dev
# Web app: http://localhost:5173 (proxies /api to the local server)
# API + built-app server: http://localhost:8787

# or build and serve the production PWA from one process:
npm run build
npm start
# http://localhost:8787
```

Useful commands:

```bash
npm run typecheck     # TypeScript, client + server
npm run icons         # Regenerate PWA icons from the SVG source
npm run test:e2e      # Build + Playwright end-to-end tests (Chromium)
```

The first Playwright run needs `npx playwright install chromium`.

## Using it on phones

A PWA needs **HTTPS** on a real phone for installation and service-worker support. `localhost` is fine for testing on a computer; `http://<laptop-ip>:8787` is not enough for a real phone install.

1. Open **https://kimmie.atensai.com** on both phones.
2. Continue below on the first phone, then the second.
3. On the first phone: **Start our space** → Settings → **Show QR & link** → send it to the other phone.
4. On the second phone: open the invite link (or enter the code) → choose your side → **Step inside**.
5. Install Kimmie on both phones:
   - **iPhone (Safari):** Share → **Add to Home Screen**
   - **Android (Chrome):** menu **⋮** → **Install app** (or the in-app prompt when available)
6. Open the installed Kimmie icon. The first screen after installing is **Our day**.

### Deploying

The repository includes a [Dockerfile](./Dockerfile) and serves the built PWA and API from one process on `PORT` (default `8787`). The only state is in `DATA_DIR` (default `./data`): `db.json` for spaces, planner plans, dates, settings and evidence metadata, plus `uploads/` for evidence photos.

### Deployed on `pb`

Kimmie is deployed on the **pb** Vultr server (`136.244.95.227`, Frankfurt) — it is already running with Caddy and has headroom, so the stopped `atensailab2` server stays off.

- **Live URL:** https://kimmie.atensai.com (A record → `136.244.95.227`, DNS only)
- **Service:** `kimmie.service` (systemd, user `kimmie`, `127.0.0.1:8787`)
- **Code:** `/opt/kimmie`
- **Data:** `/opt/kimmie/data` (backed up daily to `/var/backups/kimmie`, 14-day retention by `kimmie-backup.timer`)
- **Proxy:** `/etc/caddy/sites/kimmie.conf` for `kimmie.atensai.com` (Caddy provides automatic Let’s Encrypt HTTPS)
- **Env:** `DATA_DIR=/opt/kimmie/data`, `MAX_SPACES=25`, `RATE_LIMIT_MAX=180` per 5 min per IP
- **Limits:** systemd memory cap (150M soft / 220M hard), 8 MB upload cap, stale preview spaces pruned automatically.
- **Health check:** `GET /api/health`

If the domain ever changes, update the hostname in `/etc/caddy/sites/kimmie.conf`, point the DNS **A record** at `136.244.95.227` (DNS only), and reload Caddy — it will issue the new certificate automatically.

```bash
# redeploy after local changes (per-folder --delete keeps node_modules and data safe)
npm run build
rsync -az --delete -e 'ssh' dist/ root@136.244.95.227:/opt/kimmie/dist/
rsync -az --delete -e 'ssh' server/ root@136.244.95.227:/opt/kimmie/server/
rsync -az --delete -e 'ssh' shared/ root@136.244.95.227:/opt/kimmie/shared/
rsync -az -e 'ssh' package.json package-lock.json root@136.244.95.227:/opt/kimmie/
ssh root@136.244.95.227 'chown -R kimmie:kimmie /opt/kimmie && cd /opt/kimmie && npm ci --omit=dev --no-audit --no-fund && systemctl restart kimmie'

# logs / status
ssh root@136.244.95.227 'systemctl status kimmie --no-pager; journalctl -u kimmie -f'
```

- **Required env:** `PORT` (default `8787`), `DATA_DIR` (default `./data`), optional `HOST` (default `127.0.0.1`), `MAX_SPACES` (25), `RATE_LIMIT_MAX` (180 per 5 min).
- **HTTPS:** terminate TLS at the host/proxy (Caddy on pb). Invite links use the browser’s current origin automatically.

A typical Render/Fly setup is one Docker web service, one small persistent volume, and the host’s HTTPS URL.

## Why the name & the pinks

**Kimmie** is the name of the app. The default profile names are **Jide** (Dublin) and **Kimmy** (Hong Kong); both can be changed in Settings. (If you’d like the profile name spelled **Kimmie** too, change it there — or say the word and I’ll switch the default.)

The icon is **two interlocking rings — peach for Dublin, Unalone pink for Hong Kong — with a soft cream heart at the centre** on a deep plum background: *two cities, one heart*. Run `npm run icons` to regenerate the PWA icons and iPhone launch screens from `scripts/generate-icons.mjs` and `scripts/generate-splash.mjs`.

The pink/plum palette is taken from **Unalone** (`#4A0727`, `#880E4F`, `#F06292`, `#E91E63`, `#D4856A`, `#FFFAFD`, `#FFF0F5`, `#FFE4E6`), adapted for this app’s contrast and depth.

## Prototype boundaries (honest notes)

This is a working local-first **prototype**, not a hardened production service yet:

- State is a JSON file + uploads on disk. On `pb` it is backed up locally every night to `/var/backups/kimmie`, but there is no off-site backup yet and no database-level integrity beyond atomic JSON writes. Add an off-site copy before this holds important memories.
- Auth is invite-code + bearer-token based. There is no password reset, account recovery, or encryption at rest; API rate limiting (180 requests / 5 min / IP), space limits, stale-preview pruning and systemd memory caps are in place on `pb`. Use HTTPS, share invite links only with your partner, and keep the host private to the two of you.
- **No offline write queue yet.** The app shell and last synced snapshot work offline; editing settings, plans or evidence needs a connection.
- **No push notifications yet.** Both phones poll for updates every 20 seconds (and refresh on actions/reloads).
- **Evidence Garden is an organizer, not legal advice.** It is a chronological index to attach beside primary documents. Keep passports, bank statements and other sensitive originals in a separate encrypted vault; do not put them in preview mode.
- Upload limits: evidence photos are capped at 8 MB per file.
- User-facing copy is English; dates use the `en-GB` style in the UI.

## Project map

```text
src/
  App.tsx                 app shell, session, PWA/offline state
  components/             Onboarding, Home, JourneyScreen (planner), EvidenceScreen, modals
  lib/api.ts              fetch client, session + offline cache helpers
  lib/time.ts             timezone, DST-safe overlap and date helpers
  lib/plan.ts             planner duration-counter logic (countdown / Day X of Y)
  lib/install.ts          beforeinstallprompt / standalone / WhatsApp-browser detection
  styles.css              pink Unalone-derived theme and responsive layout
server/
  index.ts                Express 5 API, invite pairing, planner + evidence, static PWA serving
shared/
  types.ts                shared types and optional Hug List suggestions
tests/
  kimmie.spec.ts          Playwright flows: preview, real pairing, active plan counter, Hug List, evidence/export, phone offline PWA
public/icons/             generated PWA + Apple Home Screen icons
public/splash/            generated iPhone launch screens (apple-touch-startup-image)
scripts/generate-icons.mjs
scripts/generate-splash.mjs
Dockerfile
vite.config.ts            Vite + vite-plugin-pwa manifest/service worker
```

## Data & privacy

Spaces are only reachable with a member token created at pairing. The JSON index export and print pack deliberately exclude tokens and invite codes. The offline cache is a `localStorage` snapshot of the last synced space on that device; **Leave this device** clears it.

For the real-world next step: deploy over HTTPS, back up `DATA_DIR`, and add encrypted storage / account recovery before relying on it for sensitive visa originals.
