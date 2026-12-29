# Kimmie

*A private two-person PWA for long-distance couples — a shared space to plan the journey from match → meet → welcome home, with two live clocks, flexible Days to Hug countdowns, an active plan with a duration counter, and a relationship-evidence garden.*

**Kimmie** is for any two people living in different cities or time zones who are building a life toward the same room. Pair once with a private invite, then share plans, milestones, photos, and memories without an account or an app store. The palette is warm plum, berry, rose, blush, peach, and cream.

## What is in v0

- **Our day** — a focused dashboard: the pinned **active plan** hero card (with an optional duration counter), a **Days to Hug** countdown card once a date is set, and a compact strip with both live clocks and the shared awake-hours summary (timezone and daylight-saving aware).
  - Days to Hug starts **unset** on purpose. There is no assumed date for a visit, visa, flight, or reunion. Set the date only when it is confirmed; edit or clear it at any time.
  - **Active plan card** — one plan from the Hug List is pinned here, in the catching berry-gradient card. While no Days to Hug date exists it is the sole hero card, full width; once Days to Hug is set the two share the row (deep plum for the countdown, berry for the plan). A pinned plan shows as a simple plan by default; tick **Show a countdown on Our day** when adding or editing it to opt into the live duration counter: countdown to the target (“12 days to go · Day 3 of 15”), “Day X and counting” when there’s no target, or “Starts in N days”. With both start and target dates it also shows a progress bar. Existing plans from before the opt-in keep their counter until edited.
  - **Days to Hug without the empty noise** — when no date is set the “No date yet” card is not rendered at all. A small **Start the countdown** button in the toolbar above the cards opens the same Days to Hug date dialog. If a plan is promoted with **Use as Days to Hug**, the deep-plum countdown card appears beside the active plan; its pencil button edits or clears the date.
- **Our photos** — two small polaroids tangled in a hand-drawn ring beside the greeting on *Our day*: one for Jide, one for Kimmy. Each partner taps their own polaroid to add or change their picture (JPG, PNG or WebP, up to 8 MB); the × removes only your own. Both photos are stored with the space on the server and shown to both of you. When one is still empty, that slot reads “waiting for …”. A new photo sends the partner a push notification. Spaces from the old single-polaroid version migrate that photo to Jide’s side.
- **Our signatures** — a private handwritten signature for each partner. Sign with a finger or Apple Pencil on a phone or tablet: the pad follows pointer events with high-DPI rendering, smoothed quadratic curves and speed- or pressure-eased stroke width, plus **Undo** and **Clear**. Saving exports a trimmed, high-resolution **transparent PNG** to the server (`POST /api/space/signatures/:member`, owner-only, PNG only) and notifies the partner. Both of you can preview each signature, **Download PNG** (`<name>-signature.png`) or **Copy image** — ready to drop onto a form or drag onto a PDF in Preview on a Mac. Only the owner can replace or remove their signature (`GET`/`DELETE /api/space/signatures/:member`).
- **The Hug List** — the planner: a flexible list of plans and milestones that starts **empty**. Nothing about the wedding, visa route, or destination is assumed. Add plans whenever they become real; edit or remove them any time. A few optional quick-add ideas are included as starting points, and every plan can be edited or removed. Each plan can have optional start and target dates and can be pinned as the single active plan on Our day. A plan can also carry an optional **link** — an http/https URL or a same-origin path such as `/api/plan` — shown as an **Open our plan** button on the Hug List row and on Our day when pinned. Any plan with a target date also has **Use as Days to Hug** on its row: it copies the target date and plan title into the Days to Hug widget (confirming first if that widget already has a different date); once set, the row shows **On Days to Hug**. Ticking a plan off adds a dated Evidence Garden entry and clears its active pin; reopening or removing it takes that entry with it.
- **Our Hug Plan page** — a private, self-contained plan document served at `GET /api/plan` only to a valid member token. From a Hug List plan, tap **Use our Kimmie plan doc** to link to it. It is never served as a public static file (the route guards `dist/plan.html`, which is also excluded from the service-worker precache) and is sent with `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex` and a strict CSP. Checklist ticks save in the browser on each device — use the page's JSON backup export/import to move progress between phones. Because an installed Home Screen PWA may open the link in the same window (with no browser back chrome), the plan has a sticky **← Kimmie** control in its top bar that returns to the Hug List. Source: `public/plan.html`.
- **Evidence Garden** — visits, flights, photos, receipts, messages, and Hug List plans in one chronological timeline. Add a photo (up to 8 MB), filter by type, export a JSON index, or tap **PDF** to open the branded **Evidence Index** (real Kimmie logo, A4 print styles) → Print / Save as PDF.
- **Private invite flow** — one phone creates the space; Kimmie shares a 6-character code, link, or QR; the other phone joins. No account or app store required.
- **Use on another device** — the invite is single-use (one seat per partner). To open the same space in a second browser, **Settings → Copy device link** and open that private link there; it signs in as that member and is stripped from the address bar on load.
- **Push notifications (Web Push, optional)** — Settings → Notifications → **Enable notifications** on each phone. Partner activity (a new plan, a plan ticked off, a new memory, Days to Hug set) pushes to the other person's subscribed devices; your own actions never notify you. The server sends with VAPID via `web-push` and stores subscriptions per device in `db.json`. Settings → Notifications also has **Nudge {partner}’s phone** (`POST /api/space/push/nudge`), which sends a gentle “open Kimmie” push to the partner’s subscribed devices — if they haven’t enabled notifications yet, it explains what to do instead of pretending it sent. iOS requires iOS 16.4+ and the app installed to the Home Screen.
- **Preview mode** — a sample space with both sides available so you can try every screen on one device. It is clearly labelled sample data and includes sample plans and memories, with Days to Hug left unset.
- **Auto-updating PWA shell** — `src/lib/pwa.ts` registers the service worker via `virtual:pwa-register`. It checks for a new `/sw.js` on launch, on returning to the foreground, when back online and every 60 seconds; when a new worker activates, the page reloads itself into the new build (no reinstall).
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

1. Open the app’s **HTTPS URL** on both phones.
2. Continue below on the first phone, then the second.
3. On the first phone: **Start our space** → Settings → **Show QR & link** → send it to the other phone.
4. On the second phone: open the invite link (or enter the code) → choose your side → **Step inside**.
5. Install Kimmie on both phones:
   - **iPhone (Safari):** Share → **Add to Home Screen**
   - **Android (Chrome):** menu **⋮** → **Install app** (or the in-app prompt when available)
6. Open the installed Kimmie icon. The first screen after installing is **Our day**.

### Deploying

The repository includes a [Dockerfile](./Dockerfile) and serves the built PWA and API from one process on `PORT` (default `8787`). The only state is in `DATA_DIR` (default `./data`): `db.json` for spaces, planner plans, dates, settings and evidence metadata, plus `uploads/` for evidence photos.

A typical deployment is one Docker web service, one small persistent volume mounted at `DATA_DIR`, and a reverse proxy or platform that terminates HTTPS (Caddy, Nginx, Render, Fly, etc.). Invite links use the browser’s current origin automatically.

**Auto-deploy on the Vultr host:** `kimmie-autodeploy.timer` polls `origin/main` every 60 s; a new commit is fetched into `/opt/kimmie-src`, built, snapshotted to `/var/backups/kimmie/app/`, synced into `/opt/kimmie` and `kimmie.service` restarts (only after a health check does it record the SHA in `/var/lib/kimmie-autodeploy/deployed-sha`). Pushing to `main` is the deploy; logs: `journalctl -u kimmie-autodeploy.service`.

- **Required env:** `PORT` (default `8787`), `DATA_DIR` (default `./data`), optional `HOST` (default `127.0.0.1`), `MAX_SPACES` (25), `RATE_LIMIT_MAX` (180 per 5 min).
- **Push env (optional):** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` or `https:` URL). Generate once with `npx web-push generate-vapid-keys`. Without these, the push APIs answer disabled and the Settings section explains push is not enabled.
- **Container networking:** set `HOST=0.0.0.0` when running inside a container or when a reverse proxy on another host needs to reach the app.
- **HTTPS:** terminate TLS at the host or proxy. A PWA needs HTTPS on real phones for installation and service-worker support.
- **Persistence:** keep `DATA_DIR` on a persistent volume and back it up regularly — it contains both `db.json` and uploaded evidence photos.
- **Health check:** `GET /api/health`
- **Production checklist:** restrict access to your own host, use HTTPS, keep invite links private, and test a restore from backup before storing important memories.

## Design & branding

The icon is **two interlocking rings with a soft cream heart at the centre** on a deep plum background: *two lives, one shared space*. Run `npm run icons` to regenerate the PWA icons and iPhone launch screens from `scripts/generate-icons.mjs` and `scripts/generate-splash.mjs`.

The palette is built from deep plum, berry, rose, blush, peach, and cream (`#4A0727`, `#880E4F`, `#F06292`, `#E91E63`, `#D4856A`, `#FFFAFD`, `#FFF0F5`, `#FFE4E6`), tuned for warm contrast and readability. Display names and awake hours can be changed in Settings.

## Prototype boundaries (honest notes)

This is a working local-first **prototype**, not a hardened production service yet:

- State is a JSON file + uploads on disk. There is no built-in off-site backup or database-level integrity beyond atomic JSON writes; back up `DATA_DIR` regularly and keep an off-site copy before it holds important memories.
- Auth is invite-code + bearer-token based. There is no password reset, account recovery, or encryption at rest. API rate limiting (180 requests / 5 min / IP), space limits, and stale-preview pruning are built in. Use HTTPS, share invite links only with your partner, and keep the host private to the two of you.
- **No offline write queue yet.** The app shell and last synced snapshot work offline; editing settings, plans or evidence needs a connection.
- **Push notifications** are delivered on a best-effort basis by each browser's push service; the app also still polls every 20 seconds while open. On iPhone, push only works from the Home Screen-installed app (iOS 16.4+).
- **Evidence Garden is an organizer, not legal advice.** It is a chronological index to attach beside primary documents. Keep passports, bank statements, and other sensitive originals in a separate encrypted vault; do not put them in preview mode.
- Upload limits: evidence photos are capped at 8 MB per file.
- User-facing copy is English; dates use the `en-GB` style in the UI.

## Project map

```text
src/
  App.tsx                 app shell, session, PWA/offline state
  components/             Onboarding, Home, JourneyScreen (planner), EvidenceScreen, SignatureScreen, modals
  components/SignaturePad.tsx  finger/stylus signature pad (pointer events, undo/clear, PNG export trigger)
  lib/signature.ts        normalised stroke capture, smooth rendering and trimmed transparent PNG export
  lib/api.ts              fetch client, session + offline cache helpers
  lib/time.ts             timezone, DST-safe overlap and date helpers
  lib/plan.ts             planner duration-counter logic (countdown / Day X of Y)
  lib/install.ts          beforeinstallprompt / standalone / WhatsApp-browser detection
  lib/push.ts             Web Push permission, VAPID subscription and unsubscribe helpers
public/push-sw.js         push + notificationclick handlers imported by the generated service worker
public/plan.html          private Hug Plan page, served only via token-gated /api/plan (not precached)
  styles.css              warm plum-and-rose theme and responsive layout
server/
  index.ts                Express 5 API, invite pairing, planner + evidence, signatures, private plan route, static PWA serving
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

Spaces are only reachable with a member token created at pairing. **Device links contain that member token in the URL fragment** — anyone holding the link can open that side of the space, so treat it like a password and only open it on your own devices. The JSON index export and print pack deliberately exclude tokens and invite codes. The offline cache is a `localStorage` snapshot of the last synced space on that device; **Leave this device** clears it.

The private Hug Plan link (`/api/plan?token=…`) also carries the member token in the query string so a browser tab can load it; Kimmie appends it when you tap **Open our plan**, so you never type or store the token in the plan itself. The page sets `Referrer-Policy: no-referrer`, is never cached by shared caches, is `noindex`, and is excluded from the public static build route. Anyone sent a full plan URL can open the plan until that member token is rotated — share the link only with each other.

For the real-world next step: deploy over HTTPS, back up `DATA_DIR`, and add encrypted storage / account recovery before relying on it for sensitive identity or travel documents.
