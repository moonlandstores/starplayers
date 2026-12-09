'use strict';
// Run in the StarPlayers project root after merging new module files.
const fs=require('node:fs'),path=require('node:path');
const root=process.cwd(),check=process.argv.includes('--check');
const updates=new Map();
function load(file){const p=path.join(root,file);if(!fs.existsSync(p))throw Error('Missing '+file+'; run from project root.');updates.set(p,fs.readFileSync(p,'utf8'));return p;}
function replace(p,from,to,all=false){let s=updates.get(p);if(s.includes(to))return;if(!s.includes(from))throw Error('Cannot locate '+from.slice(0,100)+' in '+path.relative(root,p)+'; no changes written.');updates.set(p,all?s.split(from).join(to):s.replace(from,to));}
function insert(p,anchor,newText){replace(p,anchor,newText+anchor);}
const a=load('frontend/src/App.jsx');
insert(a,"  matka: () => import('./games/matka/MatkaGame.jsx'),", "  tictactoe: () => import('./games/tictactoe/TicTacToe.jsx'),\n");
insert(a,'const MatkaGame = lazy(gameModules.matka);','const TicTacToe = lazy(gameModules.tictactoe);\n');
replace(a,"  ['Matka', '/matka', 'matka'],","  ['Matka', '/matka', 'matka'],\n  ['Tic Tac Toe', '/tic-tac-toe', 'tictactoe'],");
replace(a,"key === 'patang' ? '/images/lobby-patang.webp' : '/images/lobby-' + key + '.webp'","key === 'tictactoe' ? '/images/lobby-tictactoe.svg' : key === 'patang' ? '/images/lobby-patang.webp' : '/images/lobby-' + key + '.webp'",true);
replace(a,"  const play = (route, key) => {\n","  const play = (route, key) => {\n    if (key === 'tictactoe') { navigate(route); return; }\n");
replace(a,"{!unlocked || !status?.settings?.games[key] ? (","{key !== 'tictactoe' && (!unlocked || !status?.settings?.games[key]) ? (");
replace(a,"{type === 'patang' ? <PatangGame onExit={exit} />","{type === 'tictactoe' ? <TicTacToe onExit={() => navigate('/')} /> : type === 'patang' ? <PatangGame onExit={exit} />");
replace(a,"function Gate({ type, status }) {","function Gate({ type, status }) {\n  if (type === 'tictactoe') return <Game type={type} />;");
insert(a,"        ['/matka', 'matka'],","        ['/tic-tac-toe', 'tictactoe'],\n");
const p=load('frontend/src/PracticePanel.jsx');
insert(p,"import {AdminSupport}","import TicTacToeAdmin from './TicTacToeAdmin.jsx';\n");
insert(p," const gameRoute=", " if(superAdmin&&!tabs.includes('tictactoe'))tabs.push('tictactoe');\n labels.tictactoe='Tic Tac Toe';\n");
insert(p,"   {tab==='support'&&<AdminSupport/>}","   {tab==='tictactoe'&&superAdmin&&<TicTacToeAdmin/>}\n");
const l=load('frontend/src/AdminLayout.jsx');
replace(l,"['Operations', ['games', 'banners',","['Operations', ['games', 'tictactoe', 'banners',");
const b=load('backend/server.js');
insert(b,"  app.use('/api', (req, res) => res.status(404)","  const ticTacToe = require('./tic-tac-toe').install({app,store,wrap,auth,adminAuth,rate,isSuperAdmin});\n  app.locals.attachTicTacToeSocket = ticTacToe.attachSocket;\n\n");
replace(b,"    app.locals.io = io;","    app.locals.io = io;\n    app.locals.attachTicTacToeSocket?.(io);");
for(const f of ['backend/tic-tac-toe.js','backend/ttt-engine.js','frontend/src/games/tictactoe/TicTacToe.jsx','frontend/src/TicTacToeAdmin.jsx','frontend/public/images/lobby-tictactoe.svg'])if(!fs.existsSync(path.join(root,f)))throw Error('Merge ZIP first: missing '+f);
if(!check){for(const [p,s] of updates){const old=fs.readFileSync(p,'utf8');if(old!==s)fs.writeFileSync(p,s);}}
console.log(check?'Integration anchors verified; no files changed.':'Tic Tac Toe integration complete. Review git diff before committing.');
