import React,{useState,useEffect} from 'react';
import {api} from './practice';
import {marketNames,ResultLine,predictionNames} from './games/matka/MatkaGame';

const money=n=>'₹'+Number(n||0).toLocaleString('en-IN');
const dt=v=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
const statusName={pending:'Pending',correct:'Win',incorrect:'Loss',cancelled:'Cancelled'};

function Analytics({data}){
  if(!data)return null;
  return <div className="mp-admin-analytics">
    <div className="mp-admin-stats">
      <div><small>Active users</small><strong>{data.activeUsersCount}</strong></div>
      <div><small>Total bets</small><strong>{data.totalBets}</strong></div>
      <div><small>Total collected</small><strong>{money(data.totalCollected)}</strong></div>
      <div><small>Potential payout</small><strong>{money(data.totalPotentialReturn)}</strong></div>
    </div>

    <section className="mp-card">
      <h4>High risk numbers</h4>
      {data.topRisks?.length ? <div className="mp-risk-list">{data.topRisks.map(item=><div key={item.key} className="mp-risk-item"><strong>{predictionNames[item.type]} · {item.number}</strong><span>Stake {money(item.totalStake)}</span><span>Risk {money(item.totalLiability)}</span><small>{item.count} bet(s) · {item.players.join(', ')}</small></div>)}</div> : <p>No bets yet.</p>}
    </section>

    <section className="mp-card">
      <h4>Low risk numbers</h4>
      {data.lowRisks?.length ? <div className="mp-risk-list">{data.lowRisks.map(item=><div key={item.key} className="mp-risk-item"><strong>{predictionNames[item.type]} · {item.number}</strong><span>Stake {money(item.totalStake)}</span><span>Risk {money(item.totalLiability)}</span><small>{item.count} bet(s)</small></div>)}</div> : <p>No bets yet.</p>}
    </section>

    <section className="mp-card">
      <h4>Active users</h4>
      {data.activeUsers?.length ? <div className="mp-active-users">{data.activeUsers.map(user=><span key={user.id}>{user.name} · {money(user.totalStake)} · {user.betsCount} bet(s)</span>)}</div> : <p>No active users yet.</p>}
    </section>

    <section className="mp-card">
      <h4>Player-wise bets</h4>
      {data.activeUsers?.length ? data.activeUsers.map(user=><details key={user.id} className="mp-player-detail">
        <summary>
          <span><strong>{user.name}</strong> <small>({user.id})</small></span>
          <span>{money(user.totalStake)} · {user.betsCount} bet(s)</span>
        </summary>
        <div className="mp-entrylist">{user.bets.map((bet,idx)=><div key={user.id+bet.type+bet.number+idx}>
          <strong>{predictionNames[bet.type]} · {bet.number}<small>{dt(bet.at)}</small></strong>
          <span className={'mp-state '+bet.status}>{statusName[bet.status]||bet.status} · Stake {money(bet.amount)} · Potential {money(bet.potentialReturn)}</span>
        </div>)}</div>
      </details>) : <p>No player bets yet.</p>}
    </section>
  </div>;
}

function Market({item,reload}){
  const [value,setValue]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const r=item.round, closing=r?.result?.OPEN_PANNA!=null;
  const label=closing?'Close panna':'Open panna';
  const ready=!closing||Date.now()>=r.closeAvailableAt;
  useEffect(()=>setValue(''),[r?.id,closing]);
  async function action(path,extra={}){
    setBusy(true);setMessage('');
    try{
      await api('/admin/matka/'+path,{market:item.market,id:r?.id,...extra});
      await reload();setMessage('Saved.');
    }catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  return <article className="mp-card">
    <h3>{marketNames[item.market]}</h3><p>Status: {r?.state||'No round'}</p>
    <p>Predictions: {r?.count||0}</p><ResultLine result={r?.result}/>
    {!r||r.state==='published'?<button disabled={busy} onClick={()=>action('create')}>Create sample round</button>
      :r.state==='open'?<button disabled={busy} onClick={()=>action('lock')}>Lock predictions</button>
      :<form onSubmit={e=>{
        e.preventDefault();
        if(ready&&!busy&&confirm('Publish '+label+' '+value+' for '+marketNames[item.market]+'?'))
          action(closing?'publish':'publish-open',closing?{close:value}:{open:value});
      }}>
        {closing&&<p>Close publication opens {new Date(r.closeAvailableAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST.</p>}
        <label>{label} (3 digits)<input value={value} onChange={e=>setValue(e.target.value.replace(/\D/g,'').slice(0,3))}
          disabled={!ready||busy} inputMode="numeric" pattern="[0-9]{3}" maxLength={3} required/></label>
        {value.length===3&&<p>{closing?'Close':'Open'} ank · {[...value].reduce((a,n)=>a+Number(n),0)%10}</p>}
        <button disabled={!ready||busy||value.length!==3}>Publish {label}</button>
      </form>}
    <p role="status">{message}</p>
    <Analytics data={item.analytics}/>
  </article>;
}

export default function MatkaAdmin(){
  const [data,setData]=useState(null),[error,setError]=useState('');
  const reload=async()=>{setData(await api('/admin/matka'));setError('');};
  useEffect(()=>{reload().catch(e=>setError(e.message));const t=setInterval(()=>reload().catch(e=>setError(e.message)),5000);return()=>clearInterval(t);},[]);
  return <>
    <h2>Matka sample results</h2>
    <p className="sp-note">Create a free practice round, lock predictions, then publish Open panna. Publish Close panna later. The admin dashboard below now shows player-wise bets, total collection, high-risk numbers, low-risk numbers and active users.</p>
    <button onClick={()=>reload().catch(e=>setError(e.message))}>Refresh rounds</button>
    <p role="status">{error}</p>
    <div className="mp-admin-grid">{data?.markets.map(item=><Market key={item.market} item={item} reload={reload}/>)}</div>
  </>;
}
