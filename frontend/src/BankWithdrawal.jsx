import React, {useEffect, useRef, useState} from 'react';
import {api} from './practice';

const amountLabel = value => '₹' + Number(value).toLocaleString('en-IN');
const statusLabel = row => row.state === 'approved' && row.reference ? 'Sent' :
  ({pending:'Pending', processing:'Processing', rejected:'Rejected', approved:'Approved'}[row.state] || row.state);

export default function BankWithdrawal() {
  const [history, setHistory] = useState([]);
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = useRef(null);
  const locked = useRef(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true, seq = 0;
    async function load() {
      const n = ++seq;
      try {
        const rows = await api('/cash/withdrawals');
        if (active && n === seq) { setHistory(rows); setLoadError(''); }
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
    const body = {...fields, amount:Number(fields.amount), ifsc:fields.ifsc.trim().toUpperCase()};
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
      <label>Account holder name<input required name="accountHolder" minLength={2} maxLength={100}/></label>
      <label>Bank account number<input required name="accountNumber" inputMode="numeric" pattern="[0-9]{9,18}"/></label>
      <label>Confirm account number<input required name="confirm" inputMode="numeric" pattern="[0-9]{9,18}"/></label>
      <label>IFSC<input required name="ifsc" pattern="[a-zA-Z]{4}0[a-zA-Z0-9]{6}" maxLength={11}/></label>
      <label>Amount (₹)<input required type="number" name="amount" min="1" max="100000" step="1"/></label>
      <button>{busy ? 'Submitting…' : 'Submit withdrawal'}</button>
    </fieldset></form><p role="status">{message}</p>
    <h3>Withdrawal history</h3>{loadError && <p role="alert">{loadError}</p>}
    {history.map(row => <article key={row.id}><strong>{amountLabel(row.amount)} · {statusLabel(row)}</strong>
      <p>{new Date(row.at).toLocaleString()} {row.last4 && ' · Account ending '+row.last4}</p>
      {row.reference && <p>Transfer reference · {row.reference}</p>}{row.reason && <p>Reason · {row.reason}</p>}</article>)}
  </section>;
}

function ReviewRow({row, reload}) {
  const [details, setDetails] = useState(null);
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(decision) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (decision !== 'view') await api('/admin/cash-withdrawal', {id:row.id, decision, reason, reference});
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
      <button onClick={()=>act(row.state==='pending'?'processing':'view')}>{row.state==='pending'?'Claim request':'View bank details'}</button>
      {details && row.state==='processing' && <section><p>{details.accountHolder} · {details.accountNumber} · {details.ifsc}</p>
        <label>Transfer reference after bank payment<input value={reference} onChange={e=>setReference(e.target.value)}/></label>
        <button disabled={!reference.trim()} onClick={()=>act('approved')}>Mark as sent</button></section>}
      <label>Rejection reason<input value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <button disabled={!reason.trim()} onClick={()=>act('rejected')}>Reject and release funds</button>
    </fieldset>}
    {row.reference && <p>{row.reference}</p>}{row.reason && <p>{row.reason}</p>}
    {error && <p role="alert">{error}</p>}</article>;
}

export function WithdrawalReview({rows, reload}) {
  return <section><h2>Bank withdrawal requests</h2><p>Claim a request, send the transfer through your bank, then enter its reference.</p>
    {rows.length ? rows.map(row=><ReviewRow key={row.id} row={row} reload={reload}/>) : <p>No requests yet.</p>}</section>;
}
