'use strict';
const fs=require('node:fs'),path=require('node:path');const changes=new Map();
function replace(file,from,to){const p=path.resolve(file),s=changes.get(p)??fs.readFileSync(p,'utf8');if(s.includes(to))return;if(s.split(from).length!==2)throw Error('Cannot find unique integration point in '+file+'; no integration files written.');changes.set(p,s.replace(from,to));}
try{
replace('backend/server.js',"  require('./access-pass').accessRoutes({ app, store, wrap, auth, rate, local: true });","  require('./rewards').rewardRoutes({app,store,wrap,auth,adminAuth,rate,isAdmin,isSuperAdmin,cashEnabled,local:isLocalOrigin});\n  require('./access-pass').accessRoutes({ app, store, wrap, auth, rate, local: true });");
replace('frontend/src/PracticePanel.jsx',"import AdminLayout from './AdminLayout';","import AdminLayout from './AdminLayout';\nimport {CouponPanel,AdminRewards} from './rewards/Rewards.jsx';");
replace('frontend/src/PracticePanel.jsx',"onClick={()=>setWalletTab('withdrawal')}>Withdrawal</button></nav>","onClick={()=>setWalletTab('withdrawal')}>Withdrawal</button><button aria-pressed={walletTab==='coupon'} onClick={()=>setWalletTab('coupon')}>Coupon</button></nav>");
replace('frontend/src/PracticePanel.jsx',"{section!=='refer'&&walletTab==='withdrawal'?<BankWithdrawal/>","{section!=='refer'&&walletTab==='coupon'?<CouponPanel refresh={refresh}/>:section!=='refer'&&walletTab==='withdrawal'?<BankWithdrawal/>");
replace('frontend/src/PracticePanel.jsx'," const gameRoute=location.pathname.startsWith(adminPage('games')+'/')?"," if(superAdmin&&!data.cashWithdrawalsEnabled&&!tabs.includes('rewards'))tabs.push('rewards');\n labels.rewards='Bonuses & Coupons';\n const gameRoute=location.pathname.startsWith(adminPage('games')+'/')?");
replace('frontend/src/PracticePanel.jsx',"   {!tab&&<p>This page is unavailable for this account.","   {tab==='rewards'&&<AdminRewards/>}\n   {!tab&&<p>This page is unavailable for this account.");
replace('frontend/src/adminNavigation.js','"players": "directory-p3"','"rewards": "rewards-d8", "players": "directory-p3"');
replace('frontend/src/AdminLayout.jsx',"'games', 'banners', 'performance', 'manual', 'bulk'","'games', 'banners', 'performance', 'manual', 'bulk', 'rewards'");
for(const [p,s] of changes)fs.writeFileSync(p,s);console.log('Rewards installed. Review git diff and run tests before deployment.');
}catch(e){console.error(e.message);process.exitCode=1;}
