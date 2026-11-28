import React, {useState, useEffect} from 'react';
import {api} from './practice';

const format = v => Number(v || 0).toLocaleString('en-IN');

function buildUpiQuery(payment, rupees) {
  const params = new URLSearchParams();
  params.set('pa', String(payment?.alias || '').trim());
  params.set('pn', String(payment?.holder || 'StarPlayers').trim());
  params.set('am', String(Number(rupees)));
  params.set('cu', 'INR');
  return params.toString();
}

function launchUpiApp(appKey, payment, rupees, setMessage) {
  const upiId = String(payment?.alias || '').trim();
  if (!upiId) {
    setMessage('UPI ID not configured by admin.');
    return;
  }
  const query = buildUpiQuery(payment, rupees);
  const standardUrl = `upi://pay?${query}`;
  const isAndroid = /Android/i.test(navigator.userAgent || '');
  const appSchemeUrl = appKey === 'gpay' ? `tez://upi/pay?${query}` : `phonepe://pay?${query}`;

  if (isAndroid) {
    let fallbackTimer = null;
    const clearFallback = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };
    document.addEventListener('visibilitychange', clearFallback, {once: true});
    window.location.href = appSchemeUrl;
    fallbackTimer = setTimeout(() => {
      document.removeEventListener('visibilitychange', clearFallback);
      window.location.href = standardUrl;
    }, 600);
  } else {
    window.location.href = standardUrl;
  }
  const label = appKey === 'gpay' ? 'GPay' : 'PhonePe';
  setMessage(`${label} selected for ₹${format(rupees)}. Opening UPI app...`);
}

export default function AccessPanel({status, refresh}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [started, setStarted] = useState(false);
  const [amount, setAmount] = useState('200');
  const [pendingAmount, setPendingAmount] = useState(null);
  const [orderId, setOrderId] = useState('');
  const [payment, setPayment] = useState(null);
  const [selectedApp, setSelectedApp] = useState('gpay');

  const selected = status.pendingDepositAmount || pendingAmount || amount;

  useEffect(() => {
    let active = true;
    api('/practice/deposits')
      .then(res => {
        if (active && res?.payment) setPayment(res.payment);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function startManualOrder() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const order = await api('/access/order', {amount: Number(selected)});
      if (!order.unlocked) {
        setStarted(true);
        setOrderId(order.orderId || '');
        setPendingAmount(order.amount / 100);
        setMessage(`Order created for ₹${format(order.amount / 100)}. Scan QR or tap PhonePe / GPay below.`);
      } else {
        setStarted(false);
        setPendingAmount(null);
        setOrderId('');
        await refresh();
        setMessage('Deposit credited.');
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeposit() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await api('/access/verify', orderId ? {orderId} : {});
      setStarted(false);
      setPendingAmount(null);
      setOrderId('');
      await refresh();
      setMessage('Deposit credited.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  const showUpiBox = started || status.paymentPending || Boolean(orderId);

  return (
    <section className="sp-panel">
      <h2 id="game-deposit-heading" tabIndex={-1} style={{scrollMarginTop: 90}}>
        {status.gameUnlocked ? 'Add money to your play wallet' : 'Deposit ₹200 or more to unlock all games'}
      </h2>
      <p>You can use your full deposit to play. Your games unlock when we confirm your first deposit.</p>
      {status.referralEligible && !status.gameUnlocked && (
        <p>After your first deposit, you and your inviter each receive ₹150 as a play-only bonus.</p>
      )}
      <label>
        Deposit amount (₹){' '}
        <input
          type="number"
          min="200"
          max="100000"
          step="1"
          value={selected}
          disabled={busy || Boolean(status.paymentPending || pendingAmount)}
          onChange={e => setAmount(e.target.value)}
        />
      </label>
      <button
        disabled={busy || Number(selected) < 200 || !Number.isInteger(Number(selected))}
        onClick={startManualOrder}
      >
        {busy ? 'Please wait…' : 'Add ₹' + selected}
      </button>

      {showUpiBox && (
        <div className="sp-upi-box">
          <p><strong>Pay ₹{format(selected)}</strong></p>
          {payment?.holder && <p>Merchant: <strong>{payment.holder}</strong></p>}
          {payment?.alias && <p>UPI ID: <strong>{payment.alias}</strong></p>}
          {payment?.scannerImage && (
            <div>
              <img
                src={payment.scannerImage}
                alt="UPI QR Scanner"
                style={{maxWidth: '180px', maxHeight: '180px', objectFit: 'contain', borderRadius: '8px'}}
              />
            </div>
          )}
          <div className="sp-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSelectedApp('phonepe');
                launchUpiApp('phonepe', payment, selected, setMessage);
              }}
            >
              PhonePe {selectedApp === 'phonepe' ? '✓' : ''}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSelectedApp('gpay');
                launchUpiApp('gpay', payment, selected, setMessage);
              }}
            >
              GPay {selectedApp === 'gpay' ? '✓' : ''}
            </button>
          </div>
          <button type="button" disabled={busy} onClick={confirmDeposit}>
            {busy ? 'Please wait…' : 'I have paid · Confirm deposit'}
          </button>
        </div>
      )}

      {message && <p role="status">{message}</p>}
    </section>
  );
}