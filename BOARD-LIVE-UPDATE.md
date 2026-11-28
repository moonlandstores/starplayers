# Ludo & Saanp-Seedhi online rooms

Latest Deployment Starter base. No new npm packages. Start frontend and backend using existing instructions. New Play Online and Online Friends choices are free virtual play; no wallet deductions, payouts, or commission for these rooms. Existing local modes and fee settings retained.

## Test
1. Start project, register two accounts and activate free play. Use separate browser profiles/private windows (not two tabs sharing a session).
2. Open Ludo (or Saanp-Seedhi), select identical player count and snake board size. Choose Play Online, open lobby and Find players. Both see the same room. If not full within 15 seconds, disclosed CPU seats fill. Polling may add about 1.5 seconds plus network time.
3. For Online Friends, both open the same game online lobby. Save the other user's seven-digit ID, create private room, Invite. Recipient accepts in lobby. A 12-character code also allows join. Private rooms never auto-fill.
4. After finish, each human votes Rematch. Add Friend saves real account IDs; CPU seats cannot be saved. Reload and reopen online lobby to resume within room lifetime. Leave cancels an active match. Room state expires after one hour or server restart. Availability reflects active lobby heartbeats, not all website visitors.

## Separate files
- backend/board-live/matchmaking.js: online room matching + 15-second deadline
- backend/board-live/friends.js: persistent friend list
- backend/board-live/bots.js: clearly disclosed computer seats
- backend/board-live/ludo-rules.js and snake-rules.js: game-specific server rules
- backend/board-live/service.js: rooms, invitations, timers, votes and presence
- backend/board-live/routes.js: authenticated HTTP endpoints, game access checks
- frontend/src/games/shared/playOnline.js, playWithFriends.js, playWithBots.js: separate mode helpers for both games
- frontend/src/games/shared/BoardLive.jsx + BoardLive.css: shared UI
- existing ludoEngine.js / snakeEngine.js retain core board rules; original offline game components retain their local logic and earlier Ludo room-code links.

## Limitations
Server-authoritative state with 1.5-second HTTP polling, not Socket.IO. Room timers run on incoming requests. Single-process in-memory rooms/presence/invites; saved friends persisted in existing store. Restart loses rooms. Online snake mode uses 12-second turns, cross finish and three-minute cap; online Ludo uses 30-second turn timeout. No guarantee of 100 concurrent network clients: 100-account in-memory grouping test is not a load test. Browser testing, full Vite build and live hosting integration not verified. Real money not supported. No change to production wallet availability or the other games.
