import React, {useState} from 'react';
import {api} from './practice';

let loading;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!loading) loading = new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://checkout.razorpay.com/v1/checkout.js';
    script.onload=resolve;
    script.onerror=()=>{loading=null;script.remove();reject(Error('Checkout could not load. Please retry.'));};
    document.head.appendChild(script);
  });
  return loading;
}

export default function AccessPanel({status,refresh}) {
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [started,setStarted]=useState(false);
  const [amount,setAmount]=useState('200');
  const [pendingAmount,setPendingAmount]=useState(null);
  const selected=status.pendingDepositAmount||pendingAmount||amount;
  async function activate(checkOnly=false) {
    if(busy)return;
    setBusy(true);
    setMessage('');
    try {
      if(checkOnly) await api('/access/verify',{});
      else {
        const order=await api('/access/order',{amount:Number(selected)});
        if(!order.unlocked) {
          setStarted(true);setPendingAmount(order.amount/100);
          await loadCheckout();
          await new Promise((resolve,reject)=>{
            const checkout=new window.Razorpay({
              key:order.key, order_id:order.orderId, amount:order.amount,currency:order.currency,
              name:'StarPlayers',description:'Playable game wallet deposit',
              handler:resolve,modal:{ondismiss:()=>reject(Error('Checkout closed. If you paid, check payment status.'))}
            });
            checkout.open();
          });
          await api('/access/verify',{orderId:order.orderId});
        }
      }
      setStarted(false);setPendingAmount(null);await refresh();setMessage('Deposit credited.');
    } catch(error){setMessage(error.message);} finally{setBusy(false);}
  }
  return <section className="sp-panel"><h2 id="game-deposit-heading" tabIndex={-1} style={{scrollMarginTop:90}}>{status.gameUnlocked?'Add money to your play wallet':'Deposit ₹200 or more to unlock all games'}</h2>
    <p>You can use your full deposit to play. Your games unlock when we confirm your first deposit.</p>
    {status.referralEligible&&!status.gameUnlocked&&<p>After your first deposit, you and your inviter each receive ₹150 as a play-only bonus.</p>}
    <label>Deposit amount (₹) <input type="number" min="200" max="100000" step="1" value={selected}
      disabled={busy||Boolean(status.paymentPending||pendingAmount)} onChange={e=>setAmount(e.target.value)}/></label>
    <button disabled={busy||Number(selected)<200||!Number.isInteger(Number(selected))} onClick={()=>activate()}>{busy?'Please wait…':'Add ₹'+selected}</button>
    {(started||status.paymentPending)&&<button disabled={busy} onClick={()=>activate(true)}>Check payment status</button>}
    {message&&<p role="status">{message}</p>}</section>;
}
