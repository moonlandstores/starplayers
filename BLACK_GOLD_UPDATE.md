# StarPlayers Black & Gold UI update

Base: user-provided Starplayers(1).zip. Original backend, admin and game-engine files are unchanged. This is a frontend-only visual and navigation update packaged with the original source.

## Install
1. Back up current project. Extract the ZIP to a separate folder; compare against your current Git checkout. Do not overwrite newer changes made after the supplied ZIP.
2. From project root run `npm ci --prefix frontend --include=dev` then `npm run build --prefix frontend`.
3. Test in staging before committing and pushing to Render. Keep current Render environment variables unchanged. No database migration required. Do not run old installer scripts again.

## Changes
- `frontend/src/App.jsx`, `PracticePanel.jsx`, `main.jsx`, `frontend/index.html`.
- Added `frontend/src/GoldLobby.jsx`, `gold-lobby.css`, `frontend/public/images/gold/` (local PNG, WebP, SVG artwork), `manifest.webmanifest`, `sw.js`.
- Home, account, wallet, referrals, auth and lobby nav use the new gold theme. Existing banner manager/API and game authorization remain the source of truth. Existing game routes reused.
- Popular and Original display existing games; Lottery displays existing Matka; Sports displays six nonplayable preview cards. Slots/Casino/Rummy/Fishing are placeholders with Coming Soon dialog, no new games or bets. Category navigation and search are local UI state.
- Account activity uses existing signed-in user's practice history where available. Public winnings/rankings are not fabricated. Optional sample layout is explicitly labeled demo and separate from real records. No new monetary promotion, randomized prize mechanism or hidden odds control. Rewards button opens existing coupon section.
- Install button uses supported browser install prompt or shows manual instructions; cannot force home-screen install. Service worker is network-only and does not cache account or API data.

## Tests and limitations
- Isolated Chromium fixture (actual frontend components compiled via TypeScript transpilation and custom bundle; MemoryRouter, mocked API/session, no Socket.IO), widths 320, 390, 1440 plus signed-in 390: game artwork, no horizontal document overflow, Popular search, Sports cards and Coming Soon dialog, Original catalogue, back navigation, profile/coupon/referral navigation, install help and demo label passed. No page errors in fixture. Screenshots are fixture captures, not live website.
- Full Vite production build not verified: offline package cache lacked yallist and uploaded dependencies were for macOS. Run npm ci and build in deployment environment. No live Render, real payment, physical iPhone or Safari testing. Admin controls and backend remain original; public ranking integration and prize campaign not implemented. Sports previews use simple original vector illustrations; game portraits reuse existing artwork, not newly commissioned 3D art.
