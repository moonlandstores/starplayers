import { ADMIN_ROOT } from './adminNavigation.js';
import {CashDeposits} from './AdminDesk.jsx';
import BankWithdrawal from './BankWithdrawal.jsx';
import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import './App.css';
import HomeGameStrip from './HomeGameStrip.jsx';
import './games/patang/tile.css';
import { PracticePanel } from './PracticePanel.jsx';
const AdminPortal = lazy(() => import('./AdminPortal.jsx'));
const UserSupport = lazy(() => import('./support/Support.jsx').then(m => ({default:m.UserSupport}))); 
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

const gameModules = {
  chicken: () => import('./games/chicken/ChickenRoad.jsx'),
  patang: () => import('./games/patang/PatangGame.jsx'),
  aviator: () => import('./games/aviator/AviatorGame.jsx'),
  ludo: () => import('./games/ludo/LudoGame.jsx'),
  snake: () => import('./games/Saanp-Seedhi/SnakeGame.jsx'),
  tictactoe: () => import('./games/tictactoe/TicTacToe.jsx'),
  matka: () => import('./games/matka/MatkaGame.jsx'),
};
const ChickenRoad = lazy(gameModules.chicken);
const PatangGame = lazy(gameModules.patang);
const AviatorGame = lazy(gameModules.aviator);
const LudoGame = lazy(gameModules.ludo);
const SnakeGame = lazy(gameModules.snake);
const TicTacToe = lazy(gameModules.tictactoe);
const MatkaGame = lazy(gameModules.matka);

function warmGame(key) {
  if (gameModules[key]) gameModules[key]().catch(() => {});
}
function readAccess() {
  return Promise.all([withTimeout(api('/practice/status'),7000), withTimeout(api('/health'),7000)])
    .then(([status,health]) => ({...status,cashMode:health.realMoney === true}));
}
function Opening() {
  return <main className="sp-entry" aria-busy="true"><strong>☆ StarPlayers</strong><progress aria-label="Loading StarPlayers" /></main>;
}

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
  const minPassword = 6;
  const [showPassword, setShowPassword] = useState(false);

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
  ['Tic Tac Toe', '/tic-tac-toe', 'tictactoe'],
  ['Chicken Road', '/chicken-road', 'chicken'],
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
        <strong className="sp-brand"><span className="sp-brand-star" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><polygon points="12.000,1.500 14.645,8.359 21.986,8.755 16.280,13.391 18.172,20.495 12.000,16.500 5.828,20.495 7.720,13.391 2.014,8.755 9.355,8.359" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg></span><span className="sp-brand-word"><span className="sp-brand-gold">S</span><span className="sp-brand-silver">tar</span><span className="sp-brand-gold">P</span><span className="sp-brand-silver">layers</span></span></strong>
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
        {page === 'home' ? <> <HomeGameStrip games={games} play={play} /><p className="sp-home-guest-note">First deposit: ₹200 or more</p></> : (
        <div className="sp-section-head">
          <h2>Explore games</h2>
          <span>First deposit: ₹200 or more</span>
        </div>
        )}
        <div className="sp-game-grid">
          {games.map(([name, route, key]) => (
            <button
              key={key}
              className="sp-art sp-game"
              onClick={play}
              aria-label={name + ' — sign in to play'}
            >
              <img src={key === 'tictactoe' ? '/images/lobby-tictactoe.svg' : key === 'patang' ? '/images/lobby-patang.webp' : '/images/lobby-' + key + '.webp'} alt={name} loading="lazy" decoding="async" />
              {key === 'patang' && <strong className="pu-tile-name">Patang Udaan</strong>}
              <span className="sp-game-state">🔒 Locked</span>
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
    window.addEventListener('withdrawal:updated',sync); window.addEventListener('focus',sync);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('withdrawal:updated',sync);window.removeEventListener('focus',sync);};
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

  useEffect(() => {
    if (!unlocked || !status?.settings?.games?.patang || navigator.connection?.saveData) return;
    const timer = setTimeout(() => warmGame('patang'), 150);
    return () => clearTimeout(timer);
  }, [unlocked, status?.settings?.games?.patang]);

  const play = (route, key) => {
    if (key === 'tictactoe') { navigate(route); return; }
    if (key === 'chicken' && (status?.cashMode || !(status?.sharedGameWallet || status?.localMatka))) { setNotice('Chicken Road is available in practice mode only.'); return; }
    if (!unlocked) {
      go('wallet');
      setNotice('Games unlock honge jab admin ₹200 ya zyada ki deposit UTR approve karega.');
      return;
    }
    if (key !== 'chicken' && !status?.settings?.games?.[key]) {
      setNotice('This game is currently paused.');
      return;
    }
    if (key === 'ludo') preloadLudoAssets();
    navigate(route);
  };

  return (
    <main className="sp-lobby">
      <header className="sp-lobby-head">
        <div className="sp-account-menu-anchor" onKeyDown={e=>{if(e.key==='Escape')setMenu(false);}}>
          <button aria-label="Menu" aria-expanded={menu} aria-controls="sp-account-menu" onClick={() => setMenu(v=>!v)}>☰</button>
          {menu && <div id="sp-account-menu" className="sp-lobby-menu sp-account-menu">
            <div className="sp-account-menu-title">Account</div>
            {status?.admin && <button onClick={() => {setMenu(false);navigate(ADMIN_ROOT);}}><span aria-hidden="true">⚙</span> Admin panel</button>}
            <button onClick={() => {setMenu(false);navigate('/support');}}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 14v-3a9 9 0 0 1 18 0v3M3 14v2a2 2 0 0 0 2 2h2v-7H5a2 2 0 0 0-2 2m18 1v2a2 2 0 0 1-2 2h-2v-7h2a2 2 0 0 1 2 2m0 3v2a4 4 0 0 1-4 4h-4"/></svg><span>Live Support</span><span className="sp-account-chevron" aria-hidden="true">›</span></button>
            <button className="sp-account-logout" onClick={()=>{setMenu(false);onLogout();}}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 17l5-5-5-5m5 5H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></svg><span>Logout</span></button>
          </div>}
        </div>
        <strong className="sp-brand"><span className="sp-brand-star" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><polygon points="12.000,1.500 14.645,8.359 21.986,8.755 16.280,13.391 18.172,20.495 12.000,16.500 5.828,20.495 7.720,13.391 2.014,8.755 9.355,8.359" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg></span><span className="sp-brand-word"><span className="sp-brand-gold">S</span><span className="sp-brand-silver">tar</span><span className="sp-brand-gold">P</span><span className="sp-brand-silver">layers</span></span></strong>
        <button className="sp-balance" onClick={() => go('wallet')}>
          {status?.cashMode ? cash ? '₹'+(cash.cashPaise/100).toLocaleString('en-IN') : 'Syncing…' : '₹'+Number(coins).toLocaleString('en-IN')}
        </button>
      </header>

      <div className="sp-lobby-content">
        {page==='wallet' && notice && !unlocked && <p role="status" className="sp-message">{notice}</p>}
        {['home', 'games'].includes(page) ? (
          <>
            {page === 'home' && <GameCarousel play={play} showGames={() => go('games')} />}
            {page === 'home' ? <HomeGameStrip games={games} play={play} /> : (
            <div className="sp-section-head">
              <h2>All games</h2>
              <span>{games.length} games</span>
            </div>
            )}
            <div className="sp-game-grid">
              {games.map(([name, route, key]) => (
                <button key={key} className="sp-art sp-game" onPointerEnter={() => warmGame(key)} onPointerDown={() => warmGame(key)} onFocus={() => warmGame(key)} onClick={() => play(route, key)} aria-label={name}>
                  <img src={key === 'tictactoe' ? '/images/lobby-tictactoe.svg' : key === 'patang' ? '/images/lobby-patang.webp' : '/images/lobby-' + key + '.webp'} alt={name} loading="lazy" decoding="async" />
                  {key === 'patang' && <strong className="pu-tile-name">Patang Udaan</strong>}
                  {key !== 'tictactoe' && (!unlocked || !status?.settings?.games[key]) ? (
                    <span className="sp-game-state">{!unlocked ? '🔒 Locked' : 'Paused'}</span>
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
            <CashDeposits/><BankWithdrawal key={player._id} />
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
      {type === 'chicken' ? <ChickenRoad onExit={exit} /> : type === 'tictactoe' ? <TicTacToe onExit={() => navigate('/')} /> : type === 'patang' ? <PatangGame onExit={exit} /> : type === 'aviator' ? (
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
  if (type === 'tictactoe') return <Game type={type} />;
  if (type === 'chicken') {
    if (!status) return <GameFallback />;
    return !status.cashMode && status.gameUnlocked && (status.sharedGameWallet || status.localMatka) ? <Game type={type} cashMode={false} /> : <Navigate to="/" replace />;
  }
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
    const s = await readAccess();
    await syncGrants(s);
    setStatus(s);
    return s;
  };

  useEffect(() => {
    let active = true;
    // Start independent checks together for returning users and game deep links.
    let returning = false;
    try { returning = !!localStorage.getItem('user'); } catch {}
    const directGame = games.find(([,route]) => location.pathname.split('/')[1] === route.slice(1));
    if (directGame) warmGame(directGame[2]);
    const access = returning || directGame ? readAccess().then(value => ({value}), error => ({error})) : null;
    withTimeout(api('/me'), 7000)
      .then(async (u) => {
        if (!active) return;
        loadPlayer(u);
        setPlayer(u);
        setReady(true);
        try {
          const result = access ? await access : {value:await readAccess()};
          if (!active) return;
          if (result.error) throw result.error;
          if (result.value.id !== u._id) throw Error('Account changed. Please retry.');
          await syncGrants(result.value);
          if (active) setStatus(result.value);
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

  if (!ready) return <Opening />;
  if (error)
    return (
      <div role="alert">
        <p>{error}</p>
        <button onClick={() => location.reload()}>Retry</button>
      </div>
    );

  // A missing access response is still loading, even when the session is valid.
  if (player && !status) {
    return <Opening />;
  }

  return (
    <Routes>
      <Route path="/reset" element={<AuthPage key="reset" reset onLogin={login} />} />
      <Route path="/password" element={<PasswordPage player={player} onLogout={logout} />} />
      <Route path="/support" element={player ? <Suspense fallback={<Opening />}><UserSupport key={player._id} /></Suspense> : <Navigate to="/login" replace />} />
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
        ['/tic-tac-toe', 'tictactoe'],
        ['/chicken-road', 'chicken'],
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
        <Route path={ADMIN_ROOT + '/*'} element={<Suspense fallback={<Opening />}><AdminPortal /></Suspense>} />
        <Route path="/admin/*" element={<Navigate to="/" replace />} />
        <Route path="/superadmin/*" element={<Navigate to="/" replace />} />
        <Route path="/*" element={<Shell />} />
      </Routes>
    </BrowserRouter>
  );
}