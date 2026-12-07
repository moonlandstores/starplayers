import React,{useEffect,useMemo,useRef,useState} from 'react';
import {io} from 'socket.io-client';
import {Link,useParams} from 'react-router-dom';
import {api,refreshGameWallet,flushGameWallet} from '../../practice';
import bg from './bg.png';
import './Matka.css';
import './MatkaPractice.css';

export const marketNames={kalyan:'Kalyan',mumbai:'Main Mumbai'};
export const predictionNames={OPEN:'Open',CLOSE:'Close',JODI:'Jodi',OPEN_PANNA:'Open panna',CLOSE_PANNA:'Close panna'};
const displayStatus={pending:'Pending',correct:'Win',incorrect:'Loss',cancelled:'Cancelled'};

export function ResultLine({result}){
  if(result && result.CLOSE_PANNA==null)return <div className="mp-result">{result.OPEN_PANNA} – {result.OPEN}* – ***<small>Open panna {result.OPEN_PANNA} · Open ank {result.OPEN} · Close pending</small></div>;
  return result
    ? <div className="mp-result">{result.OPEN_PANNA} – {result.JODI} – {result.CLOSE_PANNA}<small>Result • Open {result.OPEN} / Close {result.CLOSE}</small></div>
    : <p className="mp-muted">Result not published</p>;
}



const marketScheduleDefaults={
  kalyan:{predictionsOpenTime:'10:00 AM',openCloseCutoffTime:'03:30 PM',openResultTime:'03:45 PM',closeCutoffTime:'05:30 PM',closeResultTime:'05:45 PM'},
  mumbai:{predictionsOpenTime:'10:00 AM',openCloseCutoffTime:'03:30 PM',openResultTime:'03:45 PM',closeCutoffTime:'05:30 PM',closeResultTime:'05:45 PM'},
};
const formatIstDateTime=(value,withDate=true)=>{
  if(value==null||value==='')return null;
  const d=new Date(value);
  if(!Number.isFinite(d.getTime()))return typeof value==='string'?value:null;
  return new Intl.DateTimeFormat('en-IN',{
    timeZone:'Asia/Kolkata',
    day:withDate?'2-digit':undefined,
    month:withDate?'short':undefined,
    hour:'2-digit',minute:'2-digit',hour12:true
  }).format(d);
};
const formatIstTime=(value)=>formatIstDateTime(value,false);
function scheduleFor(market,round){
  const fallback=marketScheduleDefaults[market]||marketScheduleDefaults.kalyan;
  return {
    predictionsOpen: round?.predictionsOpenAt!=null ? formatIstDateTime(round.predictionsOpenAt) : fallback.predictionsOpenTime,
    openJodiCutoff: round?.openCutoffAt!=null ? formatIstDateTime(round.openCutoffAt) : round?.openJodiCutoffAt!=null ? formatIstDateTime(round.openJodiCutoffAt) : fallback.openCloseCutoffTime,
    openResult: round?.openResultAt!=null ? formatIstDateTime(round.openResultAt) : round?.openPublishedAt!=null ? formatIstDateTime(round.openPublishedAt) : fallback.openResultTime,
    closeCutoff: round?.closeCutoffAt!=null ? formatIstDateTime(round.closeCutoffAt) : fallback.closeCutoffTime,
    closeResult: round?.closeResultAt!=null ? formatIstDateTime(round.closeResultAt) : round?.closeAvailableAt!=null ? formatIstDateTime(round.closeAvailableAt) : round?.publishedAt!=null ? formatIstDateTime(round.publishedAt) : fallback.closeResultTime,
  };
}
function marketSummary(round){
  if(!round)return 'Waiting for admin to create a round';
  if(round.state==='open')return 'Market open for predictions';
  if(round.state==='locked' && round.result?.OPEN_PANNA)return 'Open result published · Close pending';
  if(round.state==='locked')return 'Open market closed · Waiting for Open result';
  if(round.state==='published')return 'Final result published';
  return 'Round status unavailable';
}
function MarketScheduleCard({marketKey,name,round}){
  const schedule=scheduleFor(marketKey,round);
  return <Link className="mp-market-link mp-market-stack" to={'/matka/'+marketKey}>
    <div className="mp-market-top">
      <div>
        <span className="mp-market-status">{round?.state||'Upcoming'}</span>
        <h2>{name}</h2>
      </div>
      <div className="mp-market-icon" aria-hidden="true">🗓️</div>
    </div>
    <ResultLine result={round?.result}/>
    <p className="mp-market-summary">{marketSummary(round)}</p>
    <div className="mp-market-timings">
      <div><span>Open Time</span><strong>{schedule.predictionsOpen}</strong></div>
      <div><span>Open Last Time</span><strong>{schedule.openJodiCutoff}</strong></div>
      <div><span>Open Result Time</span><strong>{schedule.openResult}</strong></div>
      <div><span>Close Last Time</span><strong>{schedule.closeCutoff}</strong></div>
      <div><span>Close Result Time</span><strong>{schedule.closeResult}</strong></div>
    </div>
    <span className="mp-market-cta">Open market →</span>
  </Link>;
}

const day=t=>{const d=new Date(t);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const key=p=>p.type+':'+p.number;
const ank=n=>[...n].reduce((a,b)=>a+Number(b),0)%10;

function Entries({entries=[]}){
  return entries.length
    ? <div className="mp-entrylist">{entries.map((p,i)=><div key={p.submissionId ? p.submissionId+key(p) : i}><strong>{predictionNames[p.type]} · {p.number}{p.selectionCoins!=null&&<small>{p.spentCoins!=null?'Used':'Selected'}: ₹{p.selectionCoins}</small>}</strong><span className={'mp-state '+p.status}>{displayStatus[p.status]} {p.spentCoins!=null&&p.status!=='pending'?` · Returned ₹${p.returnedCoins||0}`:p.points?` · +${p.points} point(s)`:''}</span></div>)}</div>
    : <p className="mp-muted">No predictions yet.</p>;
}

function downloadSlip(round){
  const rows=round.predictions;
  const canvas=document.createElement('canvas');
  const width=1000, firstRow=340, rowHeight=66;
  const rowsEnd=firstRow+rowHeight*rows.length;
  canvas.width=width;
  canvas.height=rowsEnd+200;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Canvas unavailable');
  const forest='#30472a', cream='#faf9f2', ink='#202a2d', gold='#f2be55';
  const timestamp=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true});
  const rupees=n=>'₹'+n.toLocaleString('en-IN');
  function text(value,x,y,size,color,weight=500,align='left'){
    ctx.font=weight+' '+size+'px system-ui, sans-serif';
    ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(value,x,y);
  }
  function rounded(x,y,w,h,r){
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);
    ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);
    ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
  }
  ctx.fillStyle=forest;ctx.fillRect(0,0,width,canvas.height);
  // Layered ink, ivory and gold curves across the top of the slip.
  ctx.fillStyle=gold;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(width,0);
  ctx.lineTo(width,117);ctx.bezierCurveTo(731,180,590,-40,0,132);ctx.fill();
  ctx.fillStyle=cream;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(width,0);
  ctx.lineTo(width,87);ctx.bezierCurveTo(690,170,535,-61,0,146);ctx.fill();
  ctx.fillStyle=ink;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(width,0);
  ctx.lineTo(width,62);ctx.bezierCurveTo(704,129,541,-103,0,72);ctx.fill();

  rounded(54,166,330,70,35);ctx.lineWidth=2.5;ctx.strokeStyle=gold;ctx.stroke();
  text('StarPlayers',219,214,42,gold,650,'center');
  text('https://starplayers.onrender.com',56,269,23,cream);
  text(marketNames[round.market],946,203,38,cream,700,'right');
  text('Matka bet slip',946,241,24,gold,500,'right');
  text('Bet type',74,324,23,cream,700);
  text('Number',317,324,23,cream,700,'center');
  text('Placed on (IST)',434,324,23,cream,700);
  text('Amount',924,324,23,cream,700,'right');
  let total=0,complete=true;
  rows.forEach((entry,i)=>{
    const top=firstRow+i*rowHeight, color=i%2?cream:ink;
    if(i%2===0){rounded(54,top,892,rowHeight-4,13);ctx.fillStyle=cream;ctx.fill();}
    const amount=entry.selectionCoins??entry.spentCoins;
    if(amount==null)complete=false;else total+=amount;
    const at=new Date(entry.at);
    const placed=entry.at!=null&&Number.isFinite(at.getTime())?timestamp.format(at):'—';
    text(predictionNames[entry.type],74,top+40,26,color);
    text(String(entry.number),317,top+40,27,color,700,'center');
    text(placed,434,top+40,22,color);
    text(amount==null?'—':rupees(amount),924,top+40,26,color,650,'right');
  });
  text(rows.length+' bets',74,rowsEnd+73,25,cream);
  rounded(592,rowsEnd+25,354,70,10);ctx.fillStyle=gold;ctx.fill();
  text('Total',616,rowsEnd+71,27,ink,600);
  text(complete?rupees(total):'—',922,rowsEnd+73,34,ink,750,'right');
  const link=document.createElement('a');
  link.download='StarPlayers-'+round.market+'-'+round.id+'.png';
  link.href=canvas.toDataURL('image/png');
  document.body.append(link);
  try{link.click();}finally{link.remove();}
}

export default function MatkaGame(){
  const {market:raw}=useParams(),market=Object.hasOwn(marketNames,raw)?raw:null,historyPage=raw==='history';
  const [data,setData]=useState(null),[type,setType]=useState('OPEN'),[selected,setSelected]=useState([]),[selectionCoins,setSelectionCoins]=useState('10'),[filter,setFilter]=useState(''),[date,setDate]=useState(''),[marketFilter,setMarketFilter]=useState('all'),[busy,setBusy]=useState(false),[message,setMessage]=useState('');

  const reload=async()=>{await flushGameWallet();const d=await api('/matka/status');setData(d);if(d.simulation)await refreshGameWallet();};

  useEffect(()=>{
    let live=true;
    const tick=()=>api('/matka/status')
      .then(d=>{if(live){setData(d);if(d.simulation)refreshGameWallet().catch(()=>{});}})
      .catch(e=>{if(live)setMessage(e.message);});
    const socket=io({withCredentials:true,reconnection:true});
    socket.on('connect',()=>socket.emit('matka:watch'));
    socket.on('matka:updated',tick);
    tick();
    const timer=setInterval(tick,15000);
    return()=>{live=false;clearInterval(timer);socket.removeAllListeners();socket.disconnect();};
  },[]);

  const round=data?.markets.find(m=>m.market===market)?.round;
  useEffect(()=>{setType('OPEN');setSelected([]);setSelectionCoins('10');setFilter('');setMessage('');},[market,round?.id]);

  const saved=round?.predictions||[];
  const max=20;
  const draft=selected;
  const attempt=useRef(null);
  const submitting=useRef(false);
  const length=type==='JODI'?2:type.endsWith('PANNA')?3:1;
  const numbers=Array.from({length:length===3?1000:length===2?100:10},(_,i)=>String(i).padStart(length,'0')).filter(n=>n.includes(filter));
  const validCoins=/^\d{1,5}$/.test(selectionCoins)&&Number(selectionCoins)>=1&&Number(selectionCoins)<=10000;
  const sim=!!data?.simulation&&(!round||!!round.simulation);
  const total=draft.reduce((sum,p)=>sum+p.selectionCoins,0);

  const history=(data?.history||[]).filter(r=>(marketFilter==='all'||r.market===marketFilter)&&(!date||(r.predictions||[]).some(p=>day(p.at||r.createdAt)===date)));
  const historyEntries=history.flatMap(r=>(r.predictions||[]).filter(p=>!date||day(p.at||r.createdAt)===date));
  const totals=historyEntries.reduce((a,p)=>({used:a.used+(p.spentCoins||0),returned:a.returned+(p.returnedCoins||0),correct:a.correct+(p.status==='correct'?1:0),incorrect:a.incorrect+(p.status==='incorrect'?1:0)}),{used:0,returned:0,correct:0,incorrect:0});

  const simpleTypes=useMemo(()=>Object.entries(predictionNames),[]);

  function toggle(number){
    const p={type,number,selectionCoins:Number(selectionCoins)};
    setSelected(old=>{
      if(old.some(x=>key(x)===key(p)))return old.filter(x=>key(x)!==key(p));
      return validCoins&&old.length<max?[...old,p]:old;
    });
  }

  async function submit(e){
    e.preventDefault();
    if(submitting.current||!round||!draft.length)return;
    submitting.current=true;
    setBusy(true);
    setMessage('');
    try{
      const signature=JSON.stringify([market,round.id,draft]);
      if(attempt.current?.signature!==signature)attempt.current={signature,id:crypto.randomUUID()};
      await api('/matka/predict',{market,id:round.id,predictions:draft,submissionId:attempt.current.id});
      attempt.current=null;
      setSelected([]);
      setMessage('Saved. Choose numbers for your next bet.');
      await reload();
    }catch(e){
      setMessage(e.message);
    }finally{submitting.current=false;setBusy(false);}
  }

  return <main className="mp-page" style={{backgroundImage:`linear-gradient(#080d18db,#080d18ef),url(${bg})`}}>
    <div className="mp-wrap">
      <header className="mp-head">
        <Link to={market||historyPage?'/matka':'/'}>← {market||historyPage?'Markets':'Lobby'}</Link>
        <h2>{historyPage?'Matka history':market?marketNames[market]:'MATKA'}</h2>
        <Link to="/matka/history">History</Link>
      </header>

      <div className="mp-topline">
        <strong>{data?.simulation?`₹${(data.coins??0).toLocaleString()}`:`${data?.points||0} score points`}</strong>
      </div>

      {historyPage ? (
        <section className="mp-card">
          <h3>Prediction history</h3>
          <div className="mp-history-filters">
            <label>Market<select value={marketFilter} onChange={e=>setMarketFilter(e.target.value)}><option value="all">All markets</option>{Object.entries(marketNames).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
            <label>Date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
            <button onClick={()=>{setDate('');setMarketFilter('all');}}>Clear filters</button>
          </div>
          {data?.simulation&&<div className="mp-history-summary"><span>Used <b>{totals.used}</b></span><span>Returned <b>{totals.returned}</b></span><span>Net <b>{totals.returned-totals.used}</b></span><span>Wins / losses <b>{totals.correct} / {totals.incorrect}</b></span></div>}
          {history.length?history.map(r=><article className="mp-history" key={r.id}><strong>{marketNames[r.market]} · {day(r.createdAt)}</strong><ResultLine result={r.result}/><Entries entries={(r.predictions||[]).filter(p=>!date||day(p.at||r.createdAt)===date)}/></article>):<p>No matching predictions.</p>}
        </section>
      ) : !market ? (
        <div className="mp-market-grid mp-market-grid-stack">{Object.entries(marketNames).map(([k,n])=>{const r=data?.markets.find(m=>m.market===k)?.round;return <MarketScheduleCard key={k} marketKey={k} name={n} round={r}/>})}</div>
      ) : (
        <>
          <section className="mp-card">
            <div className="mp-round-head"><h3>Current round</h3><span>{round?.state||'No round'}</span></div>
            <ResultLine result={round?.result}/>
            {round?.state==='open' ? (
              <form className="mp-select-form" onSubmit={submit}>
                <div className="mp-type-tabs">{simpleTypes.map(([k,label])=><button type="button" key={k} aria-pressed={type===k} onClick={()=>{setType(k);setFilter('');}}>{label}</button>)}</div>
                <p className="mp-muted mp-inline-note">Choose up to 20 numbers per confirmation.</p>

                <div className="mp-coins">
                  <strong>Choose amount (₹)</strong>
                  <div className="mp-coins-options">{[10,20,50,100].map(v=><button type="button" key={v} aria-pressed={Number(selectionCoins)===v} onClick={()=>setSelectionCoins(String(v))}>₹{v}</button>)}</div>
                  <label>Custom amount (₹)<input inputMode="numeric" maxLength={5} value={selectionCoins} onChange={e=>setSelectionCoins(e.target.value.replace(/\D/g,''))} placeholder="Enter amount"/></label>
                  {!validCoins&&<small role="alert">Enter 1 to 10,000.</small>}
                </div>

                {length===3&&<label className="mp-search">Search<input value={filter} inputMode="numeric" maxLength={3} onChange={e=>setFilter(e.target.value.replace(/\D/g,''))} placeholder="103"/></label>}

                <strong className="mp-step-title">Choose numbers</strong>
                <div className={'mp-number-grid '+(length>1?'mp-jodi':'')} key={type}>{numbers.map(n=>{const k=type+':'+n,active=draft.find(p=>key(p)===k);return <button type="button" key={n} aria-pressed={!!active} disabled={busy||(!active&&(!validCoins||draft.length>=max))} onClick={()=>toggle(n)}>{n}{active&&<small>₹{active.selectionCoins}</small>}{length===3&&<small>Ank {ank(n)}</small>}</button>})}</div>

                <div className="mp-picked">
                  <strong>{draft.length}</strong> selected · ₹{draft.reduce((sum,p)=>sum+p.selectionCoins,0).toLocaleString()}
                  <div className="mp-draft">{draft.map(p=><button type="button" disabled={busy} key={key(p)} onClick={()=>setSelected(old=>old.filter(x=>key(x)!==key(p)))}>{predictionNames[p.type]} {p.number} · ₹{p.selectionCoins} ×</button>)}</div>
                </div>

                {sim&&total>data.coins&&<p role="alert">Insufficient playable balance.</p>}
                <button disabled={busy||!draft.length||(sim&&total>data.coins)}>{busy?'Saving…':'Confirm'}</button>
              </form>
            ) : (
              <p>{round?.state==='locked'?(round.result?'Open published. Waiting for Close result.':'Predictions closed. Waiting for Open result.'):round?.state==='published'?'Result published.':'Waiting for admin to create a round.'}</p>
            )}
            <p role="status">{message}</p>
          </section>

          <section className="mp-card">
            <h3>Your saved predictions</h3>
            {saved.length>0&&<button type="button" onClick={()=>{
              try{downloadSlip(round);}catch{setMessage('Slip download nahi hui. Dobara try karein.');}
            }}>Download bet slip (PNG)</button>}
            <Entries entries={saved}/>
            <Link className="mp-history-link" to="/matka/history">View full prediction history →</Link>
          </section>
        </>
      )}
      {!market&&message&&<p role="status">{message}</p>}
    </div>
  </main>;
}
