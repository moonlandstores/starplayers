'use strict';
// Run from the StarPlayers project root after extracting this update.
const fs=require('node:fs');const path=require('node:path');const root=process.cwd();const changes=new Map();
function replace(file,from,to){const p=path.join(root,file);const s=changes.get(p)??fs.readFileSync(p,'utf8');if(s.includes(to)){changes.set(p,s);return;}if(s.split(from).length!==2)throw Error('Cannot find a unique integration point in '+file+'; no integration files written.');changes.set(p,s.replace(from,to));}
try{
replace('backend/server.js',"  const bannerJson = express.json({ limit: '950kb' });","  const bannerJson = express.json({ limit: '950kb' });\n  const supportJson = express.json({ limit: '370kb' });");
replace('backend/server.js',"(req.method === 'POST' && req.path === '/api/admin/banners' ? bannerJson : normalJson)(req, res, next)","(req.method === 'POST' && ['/api/support/message','/api/admin/support/message'].includes(req.path) ? supportJson : req.method === 'POST' && req.path === '/api/admin/banners' ? bannerJson : normalJson)(req, res, next)");
replace('backend/server.js',"  require('./access-pass').accessRoutes({ app, store, wrap, auth, rate, local: true });","  require('./support').supportRoutes({app,store,wrap,auth,rate,isAdmin});\n  require('./access-pass').accessRoutes({ app, store, wrap, auth, rate, local: true });");
replace('frontend/src/App.jsx',"const AdminPortal = lazy(() => import('./AdminPortal.jsx'));","const AdminPortal = lazy(() => import('./AdminPortal.jsx'));\nconst UserSupport = lazy(() => import('./support/Support.jsx').then(m => ({default:m.UserSupport}))); ");
replace('frontend/src/App.jsx',"          <button onClick={() => go('profile')}>My profile</button>","          <button onClick={() => go('profile')}>My profile</button>\n          <button onClick={() => {setMenu(false);navigate('/support');}}><span aria-hidden=\"true\">☏</span> Live Support</button>");
replace('frontend/src/App.jsx',"      <Route path=\"/password\" element={<PasswordPage player={player} onLogout={logout} />} />","      <Route path=\"/password\" element={<PasswordPage player={player} onLogout={logout} />} />\n      <Route path=\"/support\" element={player ? <Suspense fallback={<Opening />}><UserSupport key={player._id} /></Suspense> : <Navigate to=\"/login\" replace />} />");
replace('frontend/src/adminNavigation.js','"deposit attempts": "attempts-d4"','"support": "support-inbox", "deposit attempts": "attempts-d4"');
replace('frontend/src/AdminLayout.jsx',"['Workspace', ['overview', 'deposit attempts', 'deposits', 'withdrawals', 'players']]","['Workspace', ['overview', 'deposit attempts', 'deposits', 'withdrawals', 'players', 'support']]");
replace('frontend/src/PracticePanel.jsx',"import AdminLayout from './AdminLayout';","import AdminLayout from './AdminLayout';\nimport {AdminSupport} from './support/Support.jsx';");
replace('frontend/src/PracticePanel.jsx'," const labels={bulk:"," const labels={support:'Support',bulk:");
replace('frontend/src/PracticePanel.jsx'," const gameRoute=location.pathname.startsWith(adminPage('games')+'/')?"," if(!tabs.includes('support'))tabs.push('support');\n const gameRoute=location.pathname.startsWith(adminPage('games')+'/')?");
replace('frontend/src/PracticePanel.jsx',"   {!tab&&<p>This page is unavailable for this account.","   {tab==='support'&&<AdminSupport/>}\n   {!tab&&<p>This page is unavailable for this account.");
for(const [p,s] of changes)fs.writeFileSync(p,s);console.log('Support installed. Review git diff; run tests and build before pushing.');
}catch(e){console.error(e.message);process.exitCode=1;}
