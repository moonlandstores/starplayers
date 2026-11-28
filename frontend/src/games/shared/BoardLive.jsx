import React,{useEffect,useRef,useState} from 'react';
import {io} from 'socket.io-client';
import {lobbyStatus,socketCommand} from './playOnline.js';
import {seatLabel,computerDisclosure} from './playWithBots.js';
import LudoScreen from '../ludo/LudoScreen.jsx';
import {legalPawns} from '../ludo/ludoEngine.js';
import './BoardLive.css';
export default function BoardLive({game,count,size=100,mode,onBack,SnakeBoard}){
 const [state,setState]=useState({online:0,friends:[],invites:[],room:null}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false),[now,setNow]=useState(Date.now()),[id,setId]=useState(''),[code,setCode]=useState(''),[target,setTarget]=useState('');
 const lock=useRef(false),version=useRef(0),alive=useRef(true),socketRef=useRef(null);
 useEffect(()=>{
  alive.current=true;
  let stopped=false,timer;
  const socket=io({withCredentials:true,reconnection:true,reconnectionDelay:500,reconnectionDelayMax:5000});
  socketRef.current=socket;
  socket.on('connect',()=>{
   socket.emit('board:watch',{game},result=>{
    if(!result?.ok){setConnected(false);setError(result?.message||'Could not join the live game.');}
   });
  });
  socket.on('connect_error',error=>{setConnected(false);setError(error.message==='Login required'?'Sign in to play online.':'Live connection interrupted. Reconnecting…');});
  socket.on('disconnect',()=>setConnected(false));
  socket.on('board:state',update=>{
   if(stopped||update?.game!==game)return;
   setState(old=>({...old,online:update.online??old.online,room:update.room}));
   setConnected(true);
  });
  async function refreshLobby(){
   try{const s=await lobbyStatus(game);if(!stopped)setState(s);}
   catch(e){if(!stopped&&!socket.connected){setConnected(false);setError(e.message);}}
   finally{if(!stopped)timer=setTimeout(refreshLobby,socket.connected?10000:3000);}
  }
  refreshLobby();
  const clock=setInterval(()=>setNow(Date.now()),300);
  return()=>{stopped=true;alive.current=false;clearTimeout(timer);clearInterval(clock);socket.removeAllListeners();socket.disconnect();socketRef.current=null;};
 },[game]);
 async function run(fn,msg){if(lock.current)return;lock.current=true;version.current++;setBusy(true);setError('');setNotice('');try{const result=await fn();if(!alive.current)return;setState(s=>({...s,room:result.room}));setConnected(true);if(msg)setNotice(msg);const fresh=await lobbyStatus(game);if(alive.current)setState(fresh);}catch(e){if(alive.current)setError(e.message);}finally{lock.current=false;if(alive.current)setBusy(false);}}
 const r=state.room;
 const command=(action,body={})=>socketCommand(socketRef.current,game,action,body);
 const action=(a,b)=>run(()=>command(a,{code:r?.code,revision:r?.revision,...b}));
 const start=()=>run(()=>command('create',{mode:mode==='online'?'online':'friends',count,size}));
 const leave=()=>{if(!r){onBack();return;}if(window.confirm('Leave this room?'))run(()=>command('leave',{code:r.code,revision:r.revision}));};
 const add=target=>run(()=>command('addFriend',{target}),'Friend saved.');
 const shared=<><p className="bl-status" role="status">{connected?'● Connected':'○ Reconnecting'} · {state.online} in this game lobby · Free virtual play</p>{error&&<p className="bl-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}</>;
 const roster=r&&<div className="bl-roster">{r.players.map(p=><div key={p.color}><i style={{background:p.color}}/><b>{seatLabel(p)}{p.color===r.meColor?' · You':''}</b>{p.computer?<small>Computer-controlled</small>:p.id&&p.color!==r.meColor?<button disabled={busy} onClick={()=>add(p.id)}>+ Friend</button>:<small>Human</small>}</div>)}</div>;
 const friends=<section className="bl-friends"><h3>Online friends</h3><form onSubmit={e=>{e.preventDefault();add(id);}}><input aria-label="Player ID" value={id} onChange={e=>setId(e.target.value)} placeholder="7-digit Player ID" maxLength={7} inputMode="numeric"/><button disabled={busy||!/^\d{7}$/.test(id)}>Add</button></form>{!state.friends.length&&<p>No saved friends yet.</p>}{state.friends.map(p=><div className="bl-friend" key={p.id}><span>{p.name}<small>{p.id} · {p.status}</small></span>{r?.mode==='friends'&&r.stage==='waiting'&&<button disabled={busy||p.status!=='Available'} onClick={()=>run(()=>command('invite',{target:p.id}),'Invitation sent.')}>Invite</button>}</div>)}{!r&&state.invites.map(i=><div className="bl-friend" key={i.id}><span>{i.name} invited you</span><button disabled={busy} onClick={()=>run(()=>command('accept',{inviteId:i.id}))}>Accept</button></div>)}</section>;
 if(r&&r.gameType!==game)return <div className="bl-wrap"><section className="bl-card"><h2>Another game is active</h2>{shared}<p>Resume it from the {r.gameType==='ludo'?'Ludo':'Snakes and Ladders'} lobby, or leave that room.</p><button disabled={busy} onClick={leave}>Leave room</button><button onClick={onBack}>Back</button></section></div>;
 if(!r||r.stage==='waiting'||r.stage==='cancelled')return <div className="bl-wrap"><section className="bl-card"><h1>{game==='ludo'?'Ludo':'Snakes and Ladders'} · {mode==='online'?'Play Online':'Online Friends'}</h1>{shared}{!r?<><p>{count} players{game==='snake'?` · ${size} tiles`:''} · {mode==='online'?computerDisclosure:'Private rooms with real friends only.'}</p><button className="bl-primary" disabled={busy||!connected} onClick={start}>{mode==='online'?'Find players':'Create private room'}</button>{mode==='friends'&&<form onSubmit={e=>{e.preventDefault();run(()=>command('join',{code}));}}><input aria-label="Room code" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} maxLength={12} placeholder="Room code"/><button disabled={busy||code.length!==12}>Join</button></form>}{friends}<button onClick={onBack}>Back to game</button></>:<><h2>{r.stage==='cancelled'?'Room closed':r.mode==='online'?`Searching · ${Math.max(0,Math.ceil((r.deadline-now)/1000))}s`:'Waiting for friends'}</h2><p>{r.players.length}/{r.count} seats filled</p>{roster}{r.mode==='friends'&&<><div className="bl-code">{r.code}</div><button onClick={()=>navigator.clipboard?.writeText(r.code).then(()=>setNotice('Room code copied.')).catch(()=>setNotice('Copy the code manually.'))}>Copy room code</button>{friends}</>}<button disabled={busy} onClick={leave}>Leave room</button></>}</section></div>;
 const myTurn=connected&&!busy&&r.stage==='playing'&&(game==='ludo'?r.turn===r.meColor:r.game.players[r.game.currentIndex].id===r.meColor);
 const done=r.stage==='finished';
 const winner=game==='ludo'?r.players.find(p=>p.color===r.winner)?.name:r.game.players.filter(p=>r.game.winnerIds.includes(p.id)).map(p=>p.name).join(', ');
 return <div className="bl-match"><section className="bl-card bl-match-head">{shared}{roster}<button disabled={busy} onClick={leave}>Leave match</button></section>{game==='ludo'?<LudoScreen players={r.players.map(p=>({...p,name:seatLabel(p)}))} pawns={r.pawns} turn={r.turn} canRoll={myTurn&&r.phase==='roll'} canRollColor={r.meColor} onRoll={()=>action('roll')} onPawnClick={p=>action('move',{pawnId:p.id})} movableIds={myTurn&&r.phase==='select'?legalPawns(r.pawns,r.meColor,r.dice).map(p=>p.id):[]} winner={r.winner} onExit={leave} modeLabel="Free Online" status={r.status}/>:<section className="bl-card bl-snake"><h2>{r.status}</h2><p>Dice: {r.game.lastDice||'—'} · {Math.max(0,Math.ceil((r.game.turnDeadline-now)/1000))}s · Turn: {r.game.players[r.game.currentIndex].name}</p><div className="snk-board-frame"><SnakeBoard game={r.game} onTileClick={tile=>{if(myTurn&&target==='drop'){action('card',{card:'drop',target:tile});setTarget('');}}} selectTarget={myTurn&&target==='drop'?'drop':null}/></div><button className="bl-primary" disabled={!myTurn} onClick={()=>{setTarget('');action('roll');}}>Roll dice</button>{myTurn&&<div className="bl-actions"><button onClick={()=>action('card',{card:'shield'})}>Shield</button><button onClick={()=>setTarget(target==='swap'?'':'swap')}>Swap</button><button onClick={()=>setTarget(target==='drop'?'':'drop')}>Trap</button>{target==='swap'&&r.game.players.filter(p=>p.id!==r.meColor).map(p=><button key={p.id} onClick={()=>{action('card',{card:'swap',target:p.id});setTarget('');}}>{p.name}</button>)}</div>}</section>}{done&&<section className="bl-card bl-result"><h2>{winner?`Match finished · ${winner}`:'Match finished'}</h2><p>Free match · No wallet settlement.</p><button className="bl-primary" disabled={busy} onClick={()=>action('rematch')}>Rematch ({r.rematchVotes}/{r.humans} human votes)</button><p>All human players must agree. Same computer seats retained.</p>{roster}<button disabled={busy} onClick={leave}>Leave room</button></section>}</div>;
}
