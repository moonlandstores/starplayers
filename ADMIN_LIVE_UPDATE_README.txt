StarPlayers — Admin Live Counters & Account Menu

Install: merge frontend and backend folders into the existing project root, replacing matching files. Keep your current support and rewards modules installed. No install-support/install-rewards script needs to be run again. Back up or commit current files before replacing; these files are based on the available project snapshot with Support and Rewards integration and the prior Gold/Silver rotating-star patch.

Files: frontend/src/App.jsx, App.css, AdminLayout.jsx, admin-layout.css, PracticePanel.jsx; backend/practice-admin.js, admin-notifications.js, test/admin-notifications.test.js.

Changes: account menu anchored under the menu button, duplicate My profile removed (bottom Profile remains). Existing lobby logo and balance preserved. Admin sidebar and dashboard redesigned. Counts update from the authorized dashboard endpoint on a five-second interval when visible. UTR = pending references; withdrawals = pending + processing; deposit attempts = unverified awaiting UTR in the configured mode; support = conversations with unread user messages, not total message count. Zero hides the sidebar badge. Incomplete counts show a plus; unavailable counts show a dash. Support and deposit scans are bounded to 1,000 records each (up to 10 pages), so very large histories may require a dedicated aggregate counter design. Existing admin dashboard still reads its normal data. No money, wallet, game, approval or reward logic changed.

Test: node --test backend/test/admin-notifications.test.js backend/test/support.test.js backend/test/test-withdrawals.test.js (from root). 15 targeted tests passed. JSX syntax checks passed. A separate older owner-auth test failed both before and after because its deposit fixture does not satisfy the current UTR validation; not modified. Production build, live Firestore, and browser layout have not been verified here.

Deploy: git add frontend/src/App.jsx frontend/src/App.css frontend/src/AdminLayout.jsx frontend/src/admin-layout.css frontend/src/PracticePanel.jsx backend/practice-admin.js backend/admin-notifications.js backend/test/admin-notifications.test.js
 git commit -m "Admin live notification counters and menu design"
 git push origin main
Check Render deployment, then open the admin page. Test with an authorized test account, not a real payment. No APK rebuild needed for the existing website wrapper.
