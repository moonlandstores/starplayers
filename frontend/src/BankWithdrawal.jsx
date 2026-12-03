import React, {useEffect, useRef, useState} from 'react';
import {useDirectory} from './AdminDesk';
import {api,refreshGameWallet} from './practice';

const amountLabel = value => '₹' + Number(value).toLocaleString('en-IN');
const statusLabel = row => row.state === 'approved' && row.reference ? 'Sent successfully' :
  ({pending:'Pending', processing:'Pending · under review', rejected:'Rejected', approved:'Approved'}[row.state] || row.state);

export default function BankWithdrawal() {
  const [history, setHistory] = useState([]);
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = useRef(null);
  const walletVersion=useRef('');
  const locked = useRef(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true, seq = 0;
    async function load() {
      const n = ++seq;
      try {
        const rows = await api('/cash/withdrawals');
        if (active && n === seq) { setHistory(rows); setLoadError(''); const version=rows.map(r=>r.id+r.state).join('|'); if(version!==walletVersion.current){ walletVersion.current=version; window.dispatchEvent(new Event('withdrawal:updated')); await refreshGameWallet(); } }
      } catch (e) { if (active && n === seq) setLoadError(e.message); }
    }
    load();
    const interval = setInterval(() => { if (!document.hidden) load(); }, 8000);
    return () => { active = false; clearInterval(interval); };
  }, [revision]);
  async function submit(e) {
    e.preventDefault();
    if (locked.current) return;
    const form = e.currentTarget;
    const {confirm, ...fields} = Object.fromEntries(new FormData(form));
    if (confirm !== fields.accountNumber) { setMessage('Account numbers must match.'); return; }
    const body = {...fields,confirmAccountNumber:confirm, amount:Number(fields.amount), ifsc:fields.ifsc.trim().toUpperCase()};
    const key = JSON.stringify(body);
    if (attempt.current?.key !== key) attempt.current = {key, id:crypto.randomUUID()};
    locked.current = true; setBusy(true); setMessage('');
    try {
      await api('/cash/withdrawals', {...body, requestId:attempt.current.id});
      attempt.current = null; form.reset(); refresh(n => n+1);
      setMessage('Withdrawal submitted. See status below.');
    } catch (err) { setMessage(err.message); }
    finally { locked.current = false; setBusy(false); }
  }
  return <section className="sp-panel"><h2>Bank withdrawal</h2>
    <form onSubmit={submit}><fieldset disabled={busy}>
      <label>Amount (₹)<input required type="number" name="amount" min="1" max="100000" step="1"/></label>
      <label>Account holder name<input required name="accountHolder" minLength={2} maxLength={100}/></label>
      <label>Bank account number<input required name="accountNumber" inputMode="numeric" pattern="[0-9]{9,18}"/></label>
      <label>Confirm account number<input required name="confirm" inputMode="numeric" pattern="[0-9]{9,18}"/></label>
      <label>IFSC<input required name="ifsc" pattern="[a-zA-Z]{4}0[a-zA-Z0-9]{6}" maxLength={11}/></label>
      <button>{busy ? 'Submitting…' : 'Submit withdrawal'}</button>
    </fieldset></form><p role="status">{message}</p>
    <h3>Withdrawal history</h3>{loadError && <p role="alert">{loadError}</p>}
    {history.map(row => <article key={row.id}><strong>{amountLabel(row.amount)} · {statusLabel(row)}</strong>
      <p>{new Date(row.at).toLocaleString()} {row.last4 && ' · A/c XXXX '+row.last4}</p>
      {row.reference && <p>Transfer reference · {row.reference}</p>}{row.reason && <p>Reason · {row.reason}</p>}</article>)}
  </section>;
}

function ReviewRow({row, reload, cash}) {
  const [details, setDetails] = useState(null);
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(decision) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (decision !== 'view') await api(cash||row.debitOnApproval||row.debitedAtSubmit?'/admin/cash-withdrawal':'/admin/withdrawal', {id:row.id, decision, reason, reference});
      if (decision === 'view' || decision === 'processing') {
        setDetails(await api('/admin/cash-withdrawal-bank/'+row.id));
      } else setDetails(null);
      await reload();
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  }
  const open = ['pending','processing'].includes(row.state);
  return <article><strong>{amountLabel(row.amount)} · {statusLabel(row)}</strong>
    <p>Player {row.playerId} · {new Date(row.at).toLocaleString()}</p>
    {open && <fieldset disabled={busy}>
      {cash||row.debitOnApproval||row.debitedAtSubmit ? <button onClick={()=>act(row.state==='pending'?'processing':'view')}>{row.state==='pending'?'Claim request':'View bank details'}</button> : <button onClick={()=>act('approved')}>Approve old sample</button>}
      {details && row.state==='processing' && <section><p>{details.accountHolder} · {details.accountNumber} · {details.ifsc}</p>
        {!row.debitOnApproval && <label>Transfer reference after bank payment<input value={reference} onChange={e=>setReference(e.target.value)}/></label>}
        <button disabled={!row.debitOnApproval && !reference.trim()} onClick={()=>act('approved')}>{row.debitOnApproval?'Approve and deduct':'Mark as sent'}</button></section>}
      <label>Rejection reason<input value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <button disabled={!reason.trim()} onClick={()=>act('rejected')}>Reject</button>
    </fieldset>}
    {row.reference && <p>{row.reference}</p>}{row.reason && <p>{row.reason}</p>}
    {error && <p role="alert">{error}</p>}</article>;
}

export function WithdrawalReview({rows, reload, cash=true}) {
  const [query,search]=useState(''),[from,start]=useState(''),[to,end]=useState('');
  const [order,sort]=useState('new'),[filter,setFilter]=useState('all'),[limit,more]=useState(50),[revision,bump]=useState(0);
  const archive=useDirectory('withdrawals',revision), users=useDirectory('players',0);
  const names=new Map(users.items.map(p=>[p.id,p.name]));
  const merged=new Map(archive.items.map(r=>[r.id,r]));
  rows.forEach(r=>{const old=merged.get(r.id);if(!old||!old.reviewedAt||r.reviewedAt)merged.set(r.id,r);});
  const dateKey=ts=>new Date(ts).toLocaleDateString('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'});
  const inRange=ts=>{const day=dateKey(ts);return (!from||day>=from)&&(!to||day<=to);};
  const totals=new Map();
  for(const r of merged.values()){
    if(r.state==='approved' && (r.debitedAtSubmit||r.reference) && inRange(r.reviewedAt||r.at))
      totals.set(r.playerId,(totals.get(r.playerId)||0)+r.amount);
  }
  const leaders=[...totals].sort((a,b)=>b[1]-a[1]);
  const matches=[...merged.values()].filter(r=>inRange(r.at)&&(filter==='all'||(filter==='pending'?['processing','pending'].includes(r.state):filter===r.state))&&
    [r.playerId,names.get(r.playerId),r.last4,r.reference,r.id].some(v=>String(v||'').toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a,b)=>({new:b.at-a.at,old:a.at-b.at,high:b.amount-a.amount,low:a.amount-b.amount}[order]||b.at-a.at));
  async function update(){await reload();bump(n=>n+1);}
  return <section><h2>Withdrawal requests</h2>
    <label>Search customer, ID, last 4 or reference<input type="search" value={query} onChange={e=>search(e.target.value)}/></label>
    <label>From (IST)<input type="date" value={from} max={to||undefined} onChange={e=>start(e.target.value)}/></label>
    <label>To (IST)<input type="date" value={to} min={from||undefined} onChange={e=>end(e.target.value)}/></label>
    <select aria-label="Sort requests" value={order} onChange={e=>sort(e.target.value)}>{Object.entries({new:'Newest',old:'Oldest',high:'Highest amount',low:'Lowest amount'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
    <select aria-label="Status" value={filter} onChange={e=>setFilter(e.target.value)}>{['all','pending','approved','rejected'].map(k=><option key={k}>{k}</option>)}</select>
    <h3>Highest withdrawals by customer</h3><p>Total sent in the selected date range, by approval date.</p>
    {archive.error||users.error?<p role="alert">{archive.error||users.error}</p>:archive.loading?<p>Loading history…</p>:leaders.length?<ol>{leaders.slice(0,10).map(([id,total])=><li key={id}>{names.get(id)||id} ({id}) · {amountLabel(total)}</li>)}</ol>:<p>No completed transfers in this period.</p>}
    <h3>Requests by submission date</h3>
    {matches.slice(0,limit).map(row=><div key={row.id}><strong>{names.get(row.playerId)||row.playerId}</strong><ReviewRow cash={cash} row={row} reload={update}/></div>)}
    {!matches.length&&<p>No matching requests.</p>}{matches.length>limit&&<button onClick={()=>more(n=>n+50)}>Load more</button>}</section>;
}
