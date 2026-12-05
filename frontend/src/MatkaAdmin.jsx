import React,{useState,useEffect} from 'react';
import {api} from './practice';
import {marketNames,ResultLine} from './games/matka/MatkaGame';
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
  </article>;
}
export default function MatkaAdmin(){const [data,setData]=useState(null),[error,setError]=useState('');const reload=async()=>{setData(await api('/admin/matka'));setError('');};useEffect(()=>{reload().catch(e=>setError(e.message));const t=setInterval(()=>reload().catch(e=>setError(e.message)),5000);return()=>clearInterval(t);},[]);return <><h2>Matka sample results</h2><p className="sp-note">Create a free practice round, lock predictions, then publish Open panna. Publish Close panna at least two hours later. Local simulation rounds return amounts to the play balance (₹) using fixed practice multipliers. No payment wallet is involved. Published results cannot be changed. These are not verified market results.</p><button onClick={()=>reload().catch(e=>setError(e.message))}>Refresh rounds</button><p role="status">{error}</p><div className="mp-admin-grid">{data?.markets.map(item=><Market key={item.market} item={item} reload={reload}/>)}</div></>}
