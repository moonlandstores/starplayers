import React, {useState} from 'react';
import {Link} from 'react-router-dom';
import {ADMIN_ROOT, adminPage} from './adminNavigation';
import './admin-layout.css';

const groups = [
  ['Workspace', ['overview', 'deposit attempts', 'deposits', 'withdrawals', 'players', 'support']],
  ['Operations', ['games', 'banners', 'performance', 'manual', 'bulk', 'rewards']],
  ['Administration', ['settings', 'payment', 'events', 'audit', 'test reset']]
];

export default function AdminLayout({tabs, labels, tab, title, role, pending, onLogout, onRefresh, busy, message, children}) {
  const [expanded, setExpanded] = useState(false);
  return <main className="sp-admin admin-workspace">
    <header className="aw-bar">
      <Link to={ADMIN_ROOT} className="aw-brand">StarPlayers <small>{role}</small></Link>
      <div className="aw-controls"><Link to="/">Lobby</Link><button disabled={busy} onClick={onRefresh}>Refresh</button>
        <button onClick={onLogout}>Logout</button><button className="aw-menu" aria-expanded={expanded} aria-controls="admin-sections" onClick={()=>setExpanded(!expanded)}>☰ Menu</button></div>
    </header>
    <div className="aw-grid">
      <nav id="admin-sections" aria-label="Admin pages" className={'aw-nav'+(expanded?' expanded':'')}>
        {groups.map(([name,items])=>{
          const allowed=items.filter(id=>tabs.includes(id));
          return allowed.length>0 && <section key={name}><h2>{name}</h2>{allowed.map(id=>
            <Link key={id} to={id==='overview'?ADMIN_ROOT:adminPage(id)} aria-current={tab===id?'page':undefined}
              onClick={()=>setExpanded(false)}>{labels[id]}{pending[id]>0&&<b>{pending[id]}</b>}</Link>)}</section>;
        })}
      </nav>
      <div className="aw-content"><h1>{title}</h1>{message&&<p role="status">{message}</p>}{children}</div>
    </div>
  </main>;
}
