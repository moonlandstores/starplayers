# StarPlayers Chicken Road V1 — practice game integration

This is an additive integration package, not a replacement for the current deployed project. The available full source archive `Starplayers(1).zip` predates the latest live Tic Tac Toe and other changes. The installer was applied to a clean extraction of that archive; the exact latest live tree was unavailable for verification. Existing files are changed only at matched anchors. If any anchor differs, installation stops before writing any changes. Do not deploy the older full source over your current project.

## Install

1. Back up or commit the current working repository. Extract the ZIP into the root of the existing StarPlayers project (the directory with `frontend` and `backend`). The package supplies new modules and images, not replacements for old games.
2. Run `node install-chicken.cjs --check` from that root. If it reports a missing anchor, do not force it; compare the current source before making changes.
3. Run `node install-chicken.cjs`. Review `git diff` and `git status`. Installer is idempotent on the tested baseline.
4. Run `node --test backend/test/chicken-road.test.js`. Run `npm ci` and `npm run build` in the frontend and your existing backend tests, then test the game on a separate staging Render instance. No new runtime dependency is needed. Do not deploy the QA harness.
5. Open the game list and choose Chicken Road. Existing authenticated/unlocked practice accounts are required. In the existing admin Games section, open Chicken Road to configure practice limits, enablement, maintenance and available difficulties.
6. The engine refuses to open or debit a game when `CASH_WALLET_ENABLED=true`. Use a practice-only instance. No deposits, withdrawals, cash wallet or real-money settlement are added or accessed.

## Shared balance

The original app's non-redeemable practice balance uses `matkaSimulation/{playerId}.coins`. The engine reads and debits that exact account inside a server transaction. On each successful action the React wrapper refreshes the existing homepage practice cache through `refreshGameWallet`. Example: with 665 practice credits, a 25-credit entry leaves 640. After a successful Easy first jump and Finish, 25.75 practice credits are added, resulting in 665.75. A collision credits zero. Practice mode is clearly identified throughout. Existing cash wallet is never accessed.

The game owns its round result server-side; client supplies only action, ID, sequence, selected amount and mode. The server uses crypto.randomInt, independent per jump. Duplicate round IDs and sequences are idempotent; active rounds are resumable. The existing legacy `/game-wallet/change` endpoint permits some client-reported practice adjustments in other games; this package does not redesign that inherited system. Therefore do not represent the entire shared wallet as tamper-proof. Production requires a broader review of legacy practice-wallet writers, and a server-side auth/Firestore staging test.

## Difficulty rules

Easy 4%, Medium 9%, Hard 16%, Hardcore 25% independent collision probability per jump, selected before starting. Easy display multipliers match the 15 supplied example values; the other modes use a new disclosed mathematical schedule (rounded inverse survival progression). These are original practice rules, not copied or validated original payout mathematics. All levels have 15 lanes. Finish is the equivalent of collecting the demo score; no monetary value. Ambient fire is cosmetic. No individual-player targeting controls.

## Files added

- `backend/chicken-road.js` — authenticated API, server engine, settings and admin history
- `backend/test/chicken-road.test.js` — deterministic engine tests (test-only random injection)
- `frontend/src/games/chicken/ChickenRoad.jsx`, `chicken-scene.js`, `chicken.css` — React wrapper, Canvas 2D renderer and responsive UI
- `frontend/src/ChickenRoadAdmin.jsx` — practice settings and recent round status
- `frontend/public/images/chicken/` — original generated chicken source sheet, individual aligned PNG sprites, programmatically drawn original layered road/token/fire/smoke/logo art, WebP textures and thumbnail
- `frontend/public/images/lobby-chicken.webp` — lobby card
- `install-chicken.cjs` — anchor-checked integration into App.jsx, AdminGames.jsx, server.js, practice-admin.js
- `generate-assets.py` — optional asset rebuild from the included original sprite sheet (Pillow and DejaVu Sans on Linux); original PNG and WebP files already supplied
- `qa/` — isolated local QA harness, actual rendered screenshots and test output; do not host the test harness

No migrations required: new Firestore collections are `chickenPracticeRounds`, `chickenPracticeCurrent`, `settings/chickenRoad`. Existing practice account records are reused. Server-only access; do not enable client Firestore writes to these collections. Roll back through Git after settling active rounds on staging. Do not delete round records or balance history to roll back.

## What was implemented and verified

- Original generated transparent cartoon chicken sheet, eight poses, layered original PNG/WebP graphics, 16-frame fire/smoke sheets and a 3:2 thumbnail. Not all art is generated by an image model; road/token/logo/fire textures are original procedural artwork.
- Canvas renderer with DPR cap, requestAnimationFrame camera, 340 ms jump, token state transitions, coin flip, collision flame and roasted chicken, win overlay, automatic/manual reset, reduced motion and hidden-tab rendering guard. Sounds are synthesized with Web Audio at runtime; standalone audio files and professional audio mix are not supplied. Idle breathing/bounce is implemented; independent eye-blink animation is not implemented. Some walking sprite poses are included but not all are played in the current jump sequence.
- Actual Chromium offline browser fixture exercised production scene source and real server engine with embedded asset bytes and an isolated test store. Desktop play, GO, finish, reset, forced collision, six mobile widths 320–430, remount/resume, and zero page errors passed. This is not a live Render or iPhone Safari run. No actual FPS benchmark, audio listening test, physical mobile browser validation, or full production frontend build was performed.
- Eight automated engine tests passed. The baseline installer and integrated JSX parser checks passed. No full existing-site regression suite or latest deployed tree was verified.
- Admin supports enablement, maintenance, min/max, difficulty availability, recent 100 rounds with status counts, and settings audit record. Default credit grants are not added (uses existing shared account), genuine online session counts/live activity feed, full cumulative analytics and dedicated technical error log are not implemented. No fake online counts.
- Reference: three attached screenshots and 38.20-second recording were inspected using screenshots sampled every two seconds, not every individual video frame. The supplied game design is used as visual reference; no original third-party game assets were copied.

## Local QA (optional)

Run `node qa/preview-server.cjs` from the extracted package, then `python qa/browser-test.py` in a separate shell with Python Playwright and Chromium installed. Restart the isolated test server before rerunning. The fixture uses test-only endpoints bound to loopback and a mock in-memory store; never deploy it. This environment blocked direct Chromium navigation to localhost, so screenshots use the same UI code with embedded images and a Python test API bridge.
