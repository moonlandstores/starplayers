import AccessPanel from './AccessPanel';
import { ADMIN_ROOT } from './adminNavigation.js';
import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import './App.css';
import './games/patang/tile.css';
import { PracticePanel } from './PracticePanel.jsx';
import AdminPortal from './AdminPortal.jsx';
import { defaultBanners, bannerSrc } from './BannerManager.jsx';
import { syncGrants } from './practice';
import { connectSocket, disconnectSocket } from './socket.js';
import {
  api,
  readPractice,
  readCashState,
  writePractice,
  loadPlayer,
  savePractice,
  clearPlayer,
  flushGameWallet,
  refreshGameWallet,
} from './practice.js';

const PatangGame = lazy(() => import('./games/patang/PatangGame.jsx'));
const AviatorGame = lazy(() => import('./games/aviator/AviatorGame.jsx'));
const LudoGame = lazy(() => import('./games/ludo/LudoGame.jsx'));
const SnakeGame = lazy(() => import('./games/Saanp-Seedhi/SnakeGame.jsx'));
const MatkaGame = lazy(() => import('./games/matka/MatkaGame.jsx'));

const LUDO_PRELOAD_IMAGES = [
  '/images/LudoImages/board.jpg',
  '/images/LudoImages/panel-red.png',
  '/images/LudoImages/panel-green.png',
  '/images/LudoImages/panel-blue.png',
  '/images/LudoImages/panel-yellow.png',
];

function preloadLudoAssets() {
  if (typeof Image === 'undefined') return;
  for (const src of LUDO_PRELOAD_IMAGES) {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }
}

function BrandLogo({ height = 46 }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <span style={{ color: '#facc15', fontWeight: 900, fontSize: '18px' }}>STARPLAYER</span>;
  }

  return (
    <img
      src="/images/starplayers.png"
      alt="StarPlayer"
      onError={() => setFailed(true)}
      style={{
        height: `${height}px`,
        width: 'auto',
        maxWidth: '220px',
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
      }}
    />
  );
}

function CasinoCard({ src, alt, onClick, isFeatured = false }) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      onClick={onClick}
      style={{
        background: '#111318',
        borderRadius: '12px',
        overflow: 'hidden',
        cursor: 'pointer',
        border: isFeatured ? '2px solid #f59e0b' : '1px solid rgba(250, 204, 21, 0.28)',
        boxShadow: '0 8px 20px rgba(0,0,0,0.55)',
        aspectRatio: '16 / 10',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {!failed && src ? (
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      ) : (
        <span style={{ fontSize: '28px' }}>🎰</span>
      )}
    </div>
  );
}

function withTimeout(promise, ms = 8000, label = 'Request timed out. Try again.') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(label), { status: 408 })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const field = {
  padding: '12px',
  background: '#1e222b',
  color: '#fff',
  border: '1px solid #333',
  borderRadius: '8px',
  outline: 'none',
};

const action = {
  padding: '12px',
  background: '#eab308',
  color: '#000',
  border: 'none',
  borderRadius: '8px',
  fontWeight: 'bold',
  cursor: 'pointer',
};

function AuthPage({ onLogin, reset = false, signup = false }) {
  const [mode, setMode] = useState(reset ? 'reset' : signup ? 'signup' : 'login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [referrerId, setReferrerId] = useState(() => new URLSearchParams(location.search).get('ref') || '');
  const navigate = useNavigate();
  const [minPassword, setMinPassword] = useState(12);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    withTimeout(api('/health'), 5000)
      .then((r) => setMinPassword(r.minPasswordLength === 6 ? 6 : 12))
      .catch(() => {});
  }, []);

  const [link] = useState(() => new URLSearchParams(location.hash.slice(1)));

  useEffect(() => {
    if (reset) history.replaceState(null, '', location.pathname);
  }, [reset]);

  const change = (m) => {
    setMode(m);
    setMessage('');
    setPassword('');
    setConfirm('');
  };

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'login') {
        const u = await withTimeout(api('/login', { username, password }), 10000);
        await onLogin(u);
        const room = new URLSearchParams(location.search).get('room');
        navigate(room && /^[A-F0-9]{12}$/i.test(room) ? '/ludo?room=' + encodeURIComponent(room) : '/');
      } else if (mode === 'signup') {
        const r = await withTimeout(api('/register', { name, phone, email, referrerId }), 10000);
        change('login');
        setMessage(r.message);
      } else if (mode === 'forgot') {
        const r = await withTimeout(api('/forgot-password', { email }), 10000);
        setMessage(r.message);
      } else {
        if (password !== confirm) throw Error('Passwords do not match.');
        const r = await withTimeout(
          api('/reset-password', { id: link.get('id'), token: link.get('token'), password }),
          10000
        );
        change('login');
        setUsername(link.get('id') || '');
        setMessage(r.message);
      }
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="sp-auth-page"
      style={{
        backgroundImage:
          'linear-gradient(rgba(0, 0, 0, 0.72), rgba(0, 0, 0, 0.9)), url("/images/StarPlayers-bg1.jpg")',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 15,
        boxSizing: 'border-box',
      }}
    >
      <div
        className="sp-auth-card"
        style={{
          background: 'rgba(15,17,22,.94)',
          padding: '24px 18px',
          borderRadius: 14,
          width: '100%',
          maxWidth: 380,
          border: '1px solid #facc15',
          boxSizing: 'border-box',
        }}
      >
        <button type="button" className="sp-auth-back" onClick={() => navigate('/' + location.search)}>
          ← Home
        </button>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
          <BrandLogo height={54} />
        </div>
        <h2 style={{ textAlign: 'center', color: '#facc15' }}>
          {({ login: 'Sign in', signup: 'Create account', forgot: 'Forgot password', reset: 'Set your password' })[mode]}
        </h2>
        {mode === 'signup' && (
          <p style={{ textAlign: 'center', color: '#cbd5e1' }}>
            Sign up for free. Deposit ₹200 or more to unlock the games. You can use the full amount to play.
          </p>
        )}
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {mode === 'signup' && (
            <>
              <input
                style={field}
                placeholder="Full name"
                aria-label="Full name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                maxLength={80}
              />
              <input
                style={field}
                type="tel"
                placeholder="10-digit mobile number"
                aria-label="10-digit mobile number"
                autoComplete="tel-national"
                inputMode="numeric"
                pattern="[0-9]{10}"
                minLength={10}
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </>
          )}
          {mode === 'signup' && (
            <input
              style={field}
              placeholder="Referral code (optional)"
              aria-label="Referral code"
              value={referrerId}
              onChange={(e) => setReferrerId(e.target.value)}
              maxLength={19}
            />
          )}
          {['signup', 'forgot'].includes(mode) && (
            <input
              style={field}
              type="email"
              placeholder="Gmail / Email"
              aria-label="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          )}
          {mode === 'login' && (
            <input
              className="auth-unified-identifier"
              style={field}
              placeholder="Email, mobile number or User ID"
              aria-label="Email, mobile number or User ID"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          )}
          {['login', 'reset'].includes(mode) && (
            <div className="auth-password-row">
              <input
                style={field}
                type={showPassword ? 'text' : 'password'}
                placeholder={mode === 'reset' ? `New password (${minPassword}+ characters)` : 'Password'}
                aria-label="Password"
                autoComplete={mode === 'reset' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === 'reset' ? minPassword : undefined}
                maxLength={128}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
              >
                <svg
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                  {showPassword && <path d="M3 3l18 18" />}
                </svg>
              </button>
            </div>
          )}
          {mode === 'reset' && (
            <input
              style={field}
              type="password"
              placeholder="Confirm password"
              aria-label="Confirm password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={minPassword}
              maxLength={128}
            />
          )}
          <button style={action} disabled={busy}>
            {busy
              ? 'Submitting…'
              : ({ login: 'Login', signup: 'Sign Up', forgot: 'Send reset link', reset: 'Save password' })[mode]}
          </button>
        </form>
        <p role="status" style={{ color: '#facc15', overflowWrap: 'anywhere' }}>
          {message}
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
          {mode === 'login' ? (
            <>
              <button style={action} onClick={() => change('signup')}>
                Sign Up
              </button>
              <button style={action} onClick={() => change('forgot')}>
                Forgot password?
              </button>
            </>
          ) : (
            <button
              style={action}
              onClick={() => {
                navigate('/login' + location.search);
                change('login');
              }}
            >
              Back to login
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const games = [
  ['Ludo', '/ludo', 'ludo'],
  ['Patang Udaan', '/patang-udaan', 'patang'],
  ['Aviator', '/aviator', 'aviator'],
  ['Snakes and Ladders', '/saanp-seedhi', 'snake'],
  ['Matka', '/matka', 'matka'],
];

function GameCarousel({ play, showGames }) {
  const [config, setConfig] = useState(defaultBanners);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);

  useEffect(() => {
    let alive = true;
    let revision = '';
    async function refresh() {
      if (document.hidden) return;
      try {
        const c = await withTimeout(api('/banners?revision=' + encodeURIComponent(revision)), 5000);
        if (alive && !c.unchanged) {
          revision = c.revision;
          setConfig(c);
          setIndex(0);
        }
      } catch {}
    }
    refresh();
    const t = setInterval(refresh, 30000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const slides = config.slides.filter((s) => s.enabled);
  const active = slides[index % Math.max(1, slides.length)];

  useEffect(() => {
    if (
      !config.enabled ||
      paused ||
      hover ||
      slides.length < 2 ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const t = setInterval(() => setIndex((i) => (i + 1) % slides.length), config.interval * 1000);
    return () => clearInterval(t);
  }, [config.enabled, config.interval, paused, hover, slides.length]);

  if (!config.enabled || !active) return null;

  const target = games.find((g) => g[2] === active.game);
  const feature = !active.image && active.asset !== 'hero';

  return (
    <section
      className="sp-carousel"
      aria-label="Featured banners"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        className={'sp-art sp-hero ' + (active.image ? 'sp-uploaded-hero' : feature ? 'sp-feature' : '')}
        onClick={() => (target ? play(target[1], target[2]) : showGames())}
        aria-label={active.title}
        key={active.id}
      >
        <img src={bannerSrc(active)} alt={active.title} />
        {feature && (
          <span className="sp-feature-caption">
            <small>FEATURED GAME</small>
            <strong>{active.title}</strong>
            <span>Explore game →</span>
          </span>
        )}
      </button>
      <div className="sp-dots">
        {slides.map((s, i) => (
          <button
            key={s.id}
            aria-label={s.title}
            aria-current={i === index % slides.length ? 'true' : undefined}
            onClick={() => setIndex(i)}
          />
        ))}
        {slides.length > 1 && (
          <button
            className="sp-pause"
            onClick={() => setPaused((v) => !v)}
            aria-label={paused ? 'Resume slider' : 'Pause slider'}
          >
            {paused ? '▶' : 'Ⅱ'}
          </button>
        )}
      </div>
    </section>
  );
}

function NavIcon({ name }) {
  const paths = {
    home: (
      <>
        <path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" />
      </>
    ),
    games: (
      <>
        <rect x="3" y="6" width="18" height="13" rx="5" />
        <path d="M7 10v5m-2.5-2.5h5M15 11h.01M18 14h.01" />
      </>
    ),
    wallet: (
      <>
        <rect x="3" y="5" width="18" height="15" rx="3" />
        <path d="M21 10h-6a2 2 0 0 0 0 4h6M15 12h.01" />
      </>
    ),
    refer: (
      <>
        <rect x="3" y="8" width="18" height="4" rx="1" />
        <path d="M5 12v9h14v-9M12 8v13M12 8C3 8 5 0 9 3c2 1 3 5 3 5Zm0 0c9 0 7-8 3-5-2 1-3 5-3 5Z" />
      </>
    ),
    profile: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
      </>
    ),
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

const navItems = [
  ['home', 'Home'],
  ['games', 'Games'],
  ['wallet', 'Wallet'],
  ['refer', 'Refer'],
  ['profile', 'Profile'],
];

function LobbyNav({ page, go }) {
  return (
    <nav className="sp-lobby-nav" aria-label="Main navigation">
      {navItems.map(([p, label]) => (
        <button key={p} aria-current={page === p ? 'page' : undefined} onClick={() => go(p)}>
          <NavIcon name={p} />
          {label}
        </button>
      ))}
    </nav>
  );
}

function GuestLobby() {
  const navigate = useNavigate();
  const [page, setPage] = useState('home');
  const [menu, setMenu] = useState(false);
  const [prompt, setPrompt] = useState(false);
  const auth = (mode) => navigate('/' + mode + location.search);
  const go = (p) => {
    setMenu(false);
    if (p === 'home' || p === 'games') {
      setPage(p);
      window.scrollTo(0, 0);
    } else setPrompt(true);
  };
  const play = () => setPrompt(true);

  useEffect(() => {
    if (!prompt) return;
    const close = (e) => {
      if (e.key === 'Escape') setPrompt(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [prompt]);

  return (
    <main className="sp-lobby sp-guest">
      <header className="sp-lobby-head">
        <button aria-label="Menu" onClick={() => setMenu((v) => !v)}>
          ☰
        </button>
        <strong className="sp-brand">☆ StarPlayers</strong>
        <div className="sp-guest-actions">
          <button onClick={() => auth('login')}>Login</button>
          <button className="sp-join" onClick={() => auth('signup')}>
            Sign up
          </button>
        </div>
      </header>
      {menu && (
        <div className="sp-lobby-menu">
          <button onClick={() => go('home')}>Home</button>
          <button onClick={() => go('games')}>Games</button>
          <button onClick={() => auth('login')}>Login</button>
          <button onClick={() => auth('signup')}>Create account</button>
        </div>
      )}
      <div className="sp-lobby-content">
        {page === 'home' && <GameCarousel play={play} showGames={() => go('games')} />}
        <div className="sp-section-head">
          <h2>Explore games</h2>
          <span>First deposit: ₹200 or more</span>
        </div>
        <div className="sp-game-grid">
          {games.map(([name, route, key]) => (
            <button
              key={key}
              className="sp-art sp-game"
              onClick={play}
              aria-label={name + ' — sign in to play'}
            >
              <img src={key === 'patang' ? '/images/lobby-patang.png' : '/images/lobby-' + key + '.webp'} alt={name} loading="lazy" decoding="async" />
              {key === 'patang' && <strong className="pu-tile-name">Patang Udaan</strong>}
              <span className="sp-game-state">🔒 ₹200+ deposit</span>
            </button>
          ))}
        </div>
        {page === 'home' && (
          <button
            className="sp-art sp-invite"
            onClick={() => auth('signup')}
            aria-label="Create account to invite friends"
          >
            <img src="/images/lobby-invite.webp" alt="Invite friends" loading="lazy" decoding="async" />
          </button>
        )}
        <p className="sp-guest-note">
          Already registered? <button onClick={() => auth('login')}>Sign in</button>
        </p>
      </div>
      <LobbyNav page={page} go={go} />
      {prompt && (
        <div className="sp-auth-overlay" onClick={() => setPrompt(false)}>
          <section
            className="sp-auth-prompt"
            role="dialog"
            aria-modal="true"
            aria-label="Sign in to play"
            onClick={(e) => e.stopPropagation()}
          >
            <button className="sp-prompt-close" aria-label="Close" onClick={() => setPrompt(false)}>
              ×
            </button>
            <h2>Sign in to play</h2>
            <p>
              Sign up for free. Your games unlock when we confirm your first deposit of ₹200 or more. You can use the
              full amount to play.
            </p>
            <button className="sp-join" onClick={() => auth('signup')}>
              Create account
            </button>
            <button onClick={() => auth('login')}>Login</button>
          </section>
        </div>
      )}
    </main>
  );
}

function Lobby({ player, onLogout, status, refresh }) {
  const navigate = useNavigate();
  const [coins, setCoins] = useState(readPractice);
  const [page, setPage] = useState('home');
  const [menu, setMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const unlocked = !!status?.gameUnlocked;
  const [cash,setCash]=useState(null);
  useEffect(()=>{
    if(!status?.cashMode)return;
    let active=true,sequence=0;
    async function sync(){
      const index=++sequence;
      try {
        const wallet=await readCashState();
        if(active && index===sequence)setCash(wallet);
      } catch {if(active && index===sequence)setCash(null);}
    }
    sync();
    const timer=setInterval(()=>{if(!document.hidden)sync();},5000);
    window.addEventListener('focus',sync);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',sync);};
  },[status?.cashMode,player._id]);

  useEffect(() => {
    refreshGameWallet().catch(() => {});
    preloadLudoAssets();
    const sync = () => setCoins(readPractice());
    window.addEventListener('storage', sync);
    window.addEventListener('wallet:updated', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('wallet:updated', sync);
    };
  }, []);

  const go = (p) => {
    setPage(p);
    setMenu(false);
    setNotice('');
    window.scrollTo(0, 0);
  };

  const play = (route, key) => {
    if (!unlocked) {
      document.getElementById('game-deposit-heading')?.focus();
      return;
    }
    if (!status?.settings?.games?.[key]) {
      setNotice('This game is currently paused.');
      return;
    }
    if (key === 'ludo') preloadLudoAssets();
    navigate(route);
  };

  return (
    <main className="sp-lobby">
      <header className="sp-lobby-head">
        <button aria-label="Menu" onClick={() => setMenu(!menu)}>
          ☰
        </button>
        <strong className="sp-brand">☆ StarPlayers</strong>
        <button className="sp-balance" onClick={() => go('wallet')}>
          {status?.cashMode ? cash ? '₹'+(cash.cashPaise/100).toLocaleString('en-IN') : 'Syncing…' : '₹'+Number(coins).toLocaleString('en-IN')}
        </button>
      </header>
      {menu && (
        <div className="sp-lobby-menu">
          {status?.admin && <button onClick={() => navigate(ADMIN_ROOT)}>Admin panel</button>}
          <button onClick={() => go('profile')}>My profile</button>
          <button onClick={onLogout}>Logout</button>
        </div>
      )}
      <div className="sp-lobby-content">
        {status && !status.cashMode && !unlocked && <AccessPanel status={status} refresh={refresh} />}
        {['home', 'games'].includes(page) ? (
          <>
            {page === 'home' && <GameCarousel play={play} showGames={() => go('games')} />}
            <div className="sp-section-head">
              <h2>All games</h2>
              <span>{games.length} games</span>
            </div>
            <div className="sp-game-grid">
              {games.map(([name, route, key]) => (
                <button key={key} className="sp-art sp-game" onClick={() => play(route, key)} aria-label={name}>
                  <img src={key === 'patang' ? '/images/lobby-patang.png' : '/images/lobby-' + key + '.webp'} alt={name} loading="lazy" decoding="async" />
                  {key === 'patang' && <strong className="pu-tile-name">Patang Udaan</strong>}
                  {!unlocked || !status?.settings?.games[key] ? (
                    <span className="sp-game-state">{!unlocked ? '🔒 ₹200+ deposit' : 'Paused'}</span>
                  ) : null}
                </button>
              ))}
            </div>
            {notice && (
              <p role="status" className="sp-message">
                {notice}{' '}
              </p>
            )}
            {page === 'home' && (
              <button
                className="sp-art sp-invite"
                aria-label="Invite friends now"
                onClick={() => go('refer')}
              >
                <img src="/images/lobby-invite.webp" alt="Refer & Earn — Invite Now" loading="lazy" decoding="async" />
              </button>
            )}
          </>
        ) : page === 'profile' ? (
          <section className="sp-panel">
            <h2>My profile</h2>
            <p>{player.name}</p>
            <p>User ID: {player.username}</p>
            <p>Email: {player.email}</p>
            <p>Mobile: {player.phone}</p>
            <div className="sp-actions">
              <button onClick={() => navigate('/password')}>Change password</button>
              {status?.admin && <button onClick={() => navigate(ADMIN_ROOT)}>Admin panel</button>}
              <button onClick={onLogout}>Logout</button>
            </div>
          </section>
        ) : status?.cashMode && page==='wallet' ? (
          <section className="sp-panel"><h2>Wallet</h2>
            {cash ? <><p>Available ₹{(cash.cashPaise/100).toFixed(2)}</p>
              <p>Referral bonus ₹{(cash.bonusPaise/100).toFixed(2)}</p>
              <p>Withdrawal pending ₹{(cash.heldPaise/100).toFixed(2)}</p></> : <p>Syncing wallet…</p>}
          </section>
        ) : (
          <PracticePanel
            key={page}
            player={player}
            status={status}
            refresh={refresh}
            section={page}
            gameCoins={coins}
          />
        )}
      </div>
      <LobbyNav page={page} go={go} />
    </main>
  );
}

function GameFallback() {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        background: '#0f172a',
        color: '#facc15',
        fontWeight: 700,
      }}
    >
      Loading game…
    </div>
  );
}

function Game({ type, cashMode }) {
  const navigate = useNavigate();
  const [coins, setCoins] = useState(readPractice);

  useEffect(() => {
    const sync = () => setCoins(readPractice());
    window.addEventListener('wallet:updated', sync);
    return () => {
      window.removeEventListener('wallet:updated', sync);
      savePractice();
    };
  }, []);

  const exit = useCallback(async () => {
    savePractice();
    await flushGameWallet();
    await refreshGameWallet().catch(() => {});
    navigate('/');
  }, [navigate]);

  const update = useCallback((v) => {
    writePractice(v, 'aviator');
    setCoins(readPractice());
  }, []);

  return (
    <Suspense fallback={<GameFallback />}>
      {type === 'patang' ? <PatangGame onExit={exit} /> : type === 'aviator' ? (
        <AviatorGame key={String(cashMode)} cashMode={cashMode} walletCoins={coins} onWalletChange={update} onExit={exit} />
      ) : type === 'ludo' ? (
        <LudoGame onExit={exit} />
      ) : type === 'snake' ? (
        <SnakeGame onExit={exit} />
      ) : (
        <MatkaGame />
      )}
    </Suspense>
  );
}

function Gate({ type, status }) {
  if (type === 'patang' && !status) return <GameFallback />;
  if (status) {
    return status.gameUnlocked && status.settings?.games?.[type] ? (
      <Game type={type} cashMode={status.cashMode} />
    ) : (
      <Navigate to="/" replace />
    );
  }
  return <Navigate to="/" replace />;
}

function Shell() {
  const [player, setPlayer] = useState(null);
  const [status, setStatus] = useState(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const warn = (e) => window.alert('Local game wallet sync: ' + e.detail);
    window.addEventListener('wallet:error', warn);
    return () => window.removeEventListener('wallet:error', warn);
  }, []);

  useEffect(() => {
    if (!player) {
      disconnectSocket();
      return;
    }
    connectSocket();
  }, [player]);

  const refresh = async () => {
    const [s,health] = await Promise.all([withTimeout(api('/practice/status'),7000),withTimeout(api('/health'),7000)]);
    s.cashMode = health.realMoney === true;
    await syncGrants(s);
    setStatus(s);
    return s;
  };

  useEffect(() => {
    let active = true;
    withTimeout(api('/me'), 7000)
      .then(async (u) => {
        if (!active) return;
        loadPlayer(u);
        setPlayer(u);
        setReady(true);
        try {
          await refresh();
        } catch (e) {
          if (active) setError(e.message || "Account status could not load.");
        }
      })
      .catch((e) => {
        if (!active) return;
        if (e.status !== 401) setError(e.message);
        clearPlayer();
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!player) return;
    const timer = setInterval(() => {
      if (!document.hidden)
        refresh().catch((e) => {
          if (e.status === 401) {
            savePractice();
            clearPlayer();
            setPlayer(null);
            setStatus(null);
            disconnectSocket();
            navigate('/');
          }
        });
    }, 30000);
    return () => clearInterval(timer);
  }, [player]);

  const login = async (u) => {
    loadPlayer(u);
    setPlayer(u);
    connectSocket();
    refresh().catch(e => setError(e.message || "Account status could not load."));
  };

  const logout = async () => {
    try {
      await withTimeout(flushGameWallet(), 5000).catch(() => {});
      await api('/logout', {});
      savePractice();
      clearPlayer();
      setPlayer(null);
      setStatus(null);
      disconnectSocket();
      navigate('/');
    } catch (e) {
      alert(e.message);
    }
  };

  if (!ready) return <p>Loading…</p>;
  if (error)
    return (
      <div role="alert">
        <p>{error}</p>
        <button onClick={() => location.reload()}>Retry</button>
      </div>
    );

  // A missing access response is still loading, even when the session is valid.
  if (player && !status) {
    return <main className="sp-lobby" aria-busy="true"><p role="status">StarPlayers account load ho raha hai…</p></main>;
  }

  return (
    <Routes>
      <Route path="/reset" element={<AuthPage key="reset" reset onLogin={login} />} />
      <Route path="/password" element={<PasswordPage player={player} onLogout={logout} />} />
      <Route
        path="/"
        element={player ? <Lobby player={player} onLogout={logout} status={status} refresh={refresh} /> : <GuestLobby />}
      />
      <Route path="/login" element={player ? <Navigate to="/" replace /> : <AuthPage key="login" onLogin={login} />} />
      <Route
        path="/signup"
        element={player ? <Navigate to="/" replace /> : <AuthPage key="signup" signup onLogin={login} />}
      />
      {[
        ['/patang-udaan', 'patang'],
        ['/aviator', 'aviator'],
        ['/ludo', 'ludo'],
        ['/saanp-seedhi', 'snake'],
        ['/matka', 'matka'],
        ['/matka/:market', 'matka'],
      ].map(([route, type]) => (
        <Route
          key={route}
          path={route}
          element={
            player ? (
              <Gate key={type} type={type} status={status} />
            ) : (
              <Navigate
                to={
                  type === 'ludo' && new URLSearchParams(location.search).has('room')
                    ? '/login' + location.search
                    : '/login'
                }
                replace
              />
            )
          }
        />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function PasswordPage({ player, onLogout }) {
  const [message, setMessage] = useState('');
  const navigate = useNavigate();
  if (!player) return <Navigate to="/" replace />;
  return (
    <main className="sp-admin">
      <h1>Change password</h1>
      <p>A one-time password reset link will be sent to your registered email.</p>
      <button
        onClick={async () => {
          try {
            const r = await api('/forgot-password', { email: player.email });
            setMessage(r.message);
          } catch (e) {
            setMessage(e.message);
          }
        }}
      >
        Send reset link
      </button>
      <p role="status">{message}</p>
      <button onClick={() => navigate('/')}>Back</button>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={ADMIN_ROOT + '/*'} element={<AdminPortal />} />
        <Route path="/admin/*" element={<Navigate to="/" replace />} />
        <Route path="/superadmin/*" element={<Navigate to="/" replace />} />
        <Route path="/*" element={<Shell />} />
      </Routes>
    </BrowserRouter>
  );
}

backend/game-wallet.js

'use strict';
// Play-only balance. Withdrawals never debit this store.
const START_COINS=0;
const unlocked=u=>u?.freeGameUnlocked===true;
const balancePath=id=>`matkaSimulation/${id}`; // Preserve existing local Matka balances and refunds.
const balanceOf=v=>v?.coins??START_COINS;
const fail=(status,message)=>Object.assign(Error(message),{status});
function gameWalletRoutes({app,store,wrap,auth,rate,enabled}){

 const aut=wrap(auth);
 app.get('/api/game-wallet',aut,wrap(async(req,res)=>res.json({coins:balanceOf(await store.get(balancePath(req.player.id)))})));
 app.post('/api/game-wallet/change',aut,rate(240,60000),wrap(async(req,res)=>{
  const {delta,requestId,game='unknown'}=req.body||{};if(!['ludo','aviator','snake','unknown'].includes(game))throw fail(400,'Invalid game label');const id=req.player.id;
  if(!Number.isFinite(delta)||Math.abs(delta)>1000000||Math.abs(delta*100-Math.round(delta*100))>0.000001||typeof requestId!=='string'||! /^[a-f0-9-]{36}$/i.test(requestId))throw fail(400,'Invalid local coin adjustment');
  const coins=await store.tx(async t=>{
   const u=await t.get(`players/${id}`);if(!(unlocked(u)||(!enabled&&u.activated&&u.accessPolicy!==2))||u.suspended||u.archived)throw fail(403,'Complete activation to unlock games');
   const account=await t.get(balancePath(id)),op=`localGameOps/${id}_${requestId}`,old=await t.get(op);
   if(old){if(old.delta!==delta||(old.game||'unknown')!==game)throw fail(409,'Request ID already used');return balanceOf(account);}
   const next=Math.round((balanceOf(account)+delta)*100)/100;
   if(next<0||next>1e12)throw fail(409,'Insufficient playable balance or balance limit reached');
   t.set(balancePath(id),{coins:next});t.set(op,{playerId:id,game,delta,at:Date.now()});return next;
  });res.json({coins});
 }));
}
module.exports={gameWalletRoutes,balancePath,balanceOf,START_COINS,unlocked};

// Real-money records use integer paise. The existing HTTP routes above only
// address practice coins. Never seed a cash account from practice balances.
const games = new Set(['aviator', 'ludo', 'snake', 'patang']);
function checkId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw fail(400, 'Invalid wallet record ID');
  }
}
function cashWalletPath(playerId) {
  checkId(playerId);
  return 'cashWallets/' + playerId;
}
function betPaths({playerId, game, betId}) {
  const wallet = cashWalletPath(playerId);
  checkId(betId);
  if (!games.has(game)) throw fail(400, 'Invalid wallet game');
  const key = game + ':' + betId;
  return {wallet, bet: wallet + '/bets/' + key, ledger: wallet + '/ledger/' + key};
}
function checkPaise(amount) {
  if (!Number.isSafeInteger(amount) || amount < 0) throw fail(400, 'Invalid paise amount');
}
function currentCash(account) {
  if (!account) return 0;
  checkPaise(account.cashPaise);
  return account.cashPaise;
}

// Call inside the game server's transaction after checking login, ownership,
// eligibility and the round window. Use a stable betId per round and panel
// (or match entry). On reconnect reuse it. Read game state before wallet writes.
async function debitGameEntry(tx, entry) {
  const {playerId, game, betId, roundId, stakePaise, autoTargetHundredths = null} = entry;
  const paths = betPaths(entry);
  checkId(roundId);
  checkPaise(stakePaise);
  if (!stakePaise) throw fail(400, 'Stake must be positive');
  if (autoTargetHundredths !== null && (!['aviator','patang'].includes(game) ||
      !Number.isSafeInteger(autoTargetHundredths) || autoTargetHundredths <= 100)) {
    throw fail(400, 'Invalid auto cash-out target');
  }
  const prior = await tx.get(paths.bet);
  if (prior) {
    if (prior.roundId !== roundId || prior.stakePaise !== stakePaise ||
        prior.autoTargetHundredths !== autoTargetHundredths) throw fail(409, 'Bet ID already used');
    return prior.entryReceipt;
  }
  const account = await tx.get(paths.wallet);
  const balance = currentCash(account);
  if (balance < stakePaise) throw fail(409, 'Insufficient cash balance');
  const cashPaise = balance - stakePaise;
  const receipt = {playerId, game, betId, roundId, kind: 'stake', deltaPaise: -stakePaise,
    balanceAfterPaise: cashPaise, at: Date.now()};
  tx.set(paths.wallet, {...account, cashPaise});
  tx.set(paths.bet, {playerId, game, betId, roundId, stakePaise, autoTargetHundredths,
    status: 'active', entryReceipt: receipt});
  tx.set(paths.ledger + ':entry', receipt);
  return receipt;
}

// Caller determines the outcome from authoritative game state in the same
// transaction. Aviator accepts the server multiplier in hundredths (200 = 2x).
async function settleGameEntry(tx, result) {
  const {kind, multiplierHundredths, prizePaise} = result;
  const paths = betPaths(result);
  if (!['payout', 'refund', 'loss'].includes(kind)) throw fail(400, 'Invalid settlement');
  const bet = await tx.get(paths.bet);
  if (!bet) throw fail(404, 'Bet not found');
  if (bet.status !== 'active') {
    if (bet.settlementReceipt?.kind === kind) return bet.settlementReceipt;
    throw fail(409, 'Bet already settled');
  }
  let credit = 0;
  if (kind === 'refund') credit = bet.stakePaise;
  if (kind === 'payout') {
    if (['aviator','patang'].includes(bet.game)) {
      if (!Number.isSafeInteger(multiplierHundredths) || multiplierHundredths < 100) {
        throw fail(400, 'Invalid accepted multiplier');
      }
      // Round a fractional paisa down once, using integer arithmetic.
      credit = Number(BigInt(bet.stakePaise) * BigInt(multiplierHundredths) / 100n);
    } else {
      credit = prizePaise;
    }
    checkPaise(credit);
  }
  const account = await tx.get(paths.wallet);
  const cashPaise = currentCash(account) + credit;
  checkPaise(cashPaise);
  const receipt = {playerId: bet.playerId, game: bet.game, betId: bet.betId, roundId: bet.roundId,
    kind, deltaPaise: credit, balanceAfterPaise: cashPaise, at: Date.now()};
  if (kind === 'payout' && ['aviator','patang'].includes(bet.game)) receipt.multiplierHundredths = multiplierHundredths;
  if (credit) tx.set(paths.wallet, {...account, cashPaise});
  const status = {payout: 'paid', refund: 'refunded', loss: 'lost'}[kind];
  tx.set(paths.bet, {...bet, status, settlementReceipt: receipt});
  tx.set(paths.ledger + ':settlement', receipt);
  return receipt;
}

Object.assign(module.exports, {cashWalletPath, debitGameEntry, settleGameEntry});