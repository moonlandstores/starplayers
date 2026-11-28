const {hasAccess}=require('../access-pass');
'use strict';
const {settings}=require('../practice-admin');
const {makeService}=require('./service');
const {addFriend,friendIds}=require('./friends');
const fail=(status,message)=>Object.assign(Error(message),{status});
function boardRoutes({app,store,wrap,auth,rate,local}){
 let service;const getService=()=>service??=(makeService());
 const aut=wrap(auth);
 async function access(req,game){if(!['ludo','snake'].includes(game))throw fail(400,'Invalid game');const [u,c]=await Promise.all([store.get('players/'+req.player.id),settings(store)]);if(!u?.password||u.suspended||u.archived||!hasAccess(u,local)||!c.games?.[game])throw fail(403,'Game unavailable.');return u;}
 async function context(req,game){return [await access(req,game),await getService()];}
 app.get('/api/board-live/lobby',aut,rate(240,60000),wrap(async(req,res)=>{const game=req.query.game,[u,s]=await context(req,game);const online=s.ping(u,game),room=s.active(u.id);const ids=await friendIds(store,u.id);const friends=(await Promise.all(ids.map(id=>store.get('players/'+id)))).filter(p=>p?.password&&!p.suspended&&!p.archived).map(p=>({id:p.id,name:p.name,status:s.available(p.id,game)?'Available':s.online(p.id)?'Busy':'Offline'}));res.json({online,room:room?s.snapshot(room,u.id):null,friends,invites:s.incoming(u.id,game)});}));
 app.get('/api/board-live/state',aut,rate(240,60000),wrap(async(req,res)=>{const [u,s]=await context(req,req.query.game);s.ping(u,req.query.game);const r=s.active(u.id);res.json({room:r?s.snapshot(r,u.id):null});}));
 app.post('/api/board-live/command',aut,rate(120,60000),wrap(async(req,res)=>{const b=req.body,[u,s]=await context(req,b.game);s.ping(u,b.game);let room=s.active(u.id);if(b.action==='create')room=s.create(u,b);else if(b.action==='join')room=s.byCode(u,b.code,b.game);else if(b.action==='accept')room=s.accept(u,b.inviteId,b.game);else if(b.action==='addFriend')await addFriend(store,u.id,String(b.target||''));else if(b.action==='invite'){if(!(await friendIds(store,u.id)).includes(b.target))throw fail(403,'Add this player to your friends first.');s.invite(u,b.target,b.game);}else {if(room?.gameType!==b.game)throw fail(409,'Wrong game room');room=s.act(u,b);}res.json({room:room?s.snapshot(room,u.id):null,ok:true});}));
}
module.exports={boardRoutes};
