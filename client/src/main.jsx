import React, { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, Boxes, Building2, ClipboardList, Crosshair, Factory, LayoutDashboard,
  LogOut, MapPin, PackageCheck, PanelsTopLeft, Radio, ShieldCheck, Truck, Zap } from 'lucide-react';
import { api, useAction, useResource } from './api.js';
import { Field, Notice } from './ui.jsx';
import { FactoryOverview, Impact, NewRequest, RequestDetail, Requests } from './factory.jsx';
import { Inventory, SupplierOverview, SupplierInbox, SupplierReservations } from './supplier.jsx';
import './style.css';

function Brand() {
  return <div className="brand"><div className="brand-mark"><Crosshair size={24} strokeWidth={2.6} /></div>
    <span>Part<span>Relay</span><small>INDUSTRIAL SOURCING</small></span></div>;
}

const demoUsers = [
  ['factory', 'Factory desk', 'Deccan Forgeworks', Factory],
  ['supplier', 'Supplier desk', 'Butibori Motion Supply', Boxes],
  ['stale', 'Factory stores', 'Vidarbha Toolworks', Building2]
];

function SignIn({ onLogin }) {
  const settings = useResource('/config');
  const action = useAction(onLogin);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = (account, pass) => action.confirm(() => api('/auth/login', { method: 'POST', body: { email: account, password: pass } }));
  return <div className="sign-screen">
    <aside className="sign-panel">
      <Brand />
      <div className="sign-panel-body">
        <span className="panel-label"><Radio size={15} /> EMERGENCY SOURCING</span>
        <h1>Find the right part.<br /><span>Restart production faster.</span></h1>
        <p>Route an urgent spare-part request through nearby stock discovery, supplier confirmation and handoff.</p>
        <div className="sign-steps">
          <span><Crosshair size={18} /> Specify the part</span><span><ShieldCheck size={18} /> Confirm stock</span>
          <span><PackageCheck size={18} /> Track receipt</span>
        </div>
      </div>
      <p className="sign-region"><MapPin size={16}/> Nagpur industrial network</p>
    </aside>
    <main className="sign-main"><div className="sign-form">
      {(settings.data?.demo || settings.data?.judge) && <span className="demo-label"><i /> Controlled demo · fictional organizations</span>}
      <h2>Sign in to PartRelay</h2>
      <p className="subtitle">Use your factory or supplier account.</p>
      <form onSubmit={event => { event.preventDefault(); login(email, password); }}>
        <Field label="Work email"><input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></Field>
        <Field label="Password"><input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></Field>
        <Notice error={action.error} />
        <button className="button primary sign-submit" disabled={action.pending}>{action.pending ? 'Signing in…' : 'Sign in'} <ArrowRight size={17} /></button>
      </form>
      {action.pending && <p className="muted" role="status">Checking your account…</p>}
      {settings.data?.demo && <section className="demo-accounts">
        <div className="demo-divider"><span /> Demo access <span /></div>
        {demoUsers.map(([account, title, org, Icon]) => <button className="demo-account" key={account}
          disabled={action.pending} onClick={() => login(`${account}@partrelay.demo`, 'RelayDemo!2027')}>
          <Icon size={20} /><span><strong>{title}</strong><small>{org}</small></span><ArrowRight size={16} />
        </button>)}
      </section>}
    </div></main>
  </div>;
}

const factoryNav = [
  ['/', 'Overview', LayoutDashboard], ['/requests', 'Emergency requests', ClipboardList], ['/impact', 'Impact', Activity]
];
const supplierNav = [
  ['/', 'Overview', LayoutDashboard], ['/confirmations', 'Confirmations', Radio], ['/inventory', 'Inventory', Boxes],
  ['/reservations', 'Reservations', Truck]
];

function Workspace({ session, onLogout }) {
  const { user, demo, judge } = session;
  const factory = user.role === 'FACTORY';
  const links = factory ? factoryNav : supplierNav;
  const location = useLocation();
  const active = [...links].reverse().find(([path]) => location.pathname.startsWith(path));
  const initials = user.name.split(/\s+/).slice(0, 2).map(name => name[0]).join('');
  const logout = useAction(onLogout);
  return <div className="workspace">
    <aside className="sidebar">
      <Link to="/" aria-label="PartRelay overview"><Brand /></Link>
      <div className="workspace-choice"><div className="workspace-icon">{factory ? <Factory size={17} /> : <Building2 size={17} />}</div>
        <div><strong>{user.organization}</strong><small>{factory ? 'Factory workspace' : 'Supplier workspace'}</small></div></div>
      <p className="nav-caption">OPERATIONS</p>
      <nav aria-label="Main navigation">{links.map(([path, name, Icon]) => <NavLink to={path} end={path === '/'} key={path}>
        <Icon size={18} /><span>{name}</span></NavLink>)}</nav>
      <div className="sidebar-bottom">
        <div className="region"><MapPin size={16} /><div><strong>{user.cluster}</strong><small>Nagpur industrial network</small></div></div>
      </div>
    </aside>
    <div className="workspace-content">
      <header className="topbar">
        <div className="crumb"><PanelsTopLeft size={17} /> <span>Workspace</span><b>/</b><strong>{active?.[1] ?? 'Overview'}</strong></div>
        <div className="top-actions">
          {(demo || judge) && <span className="demo-label"><i /> Fictional demo workspace</span>}
          <span className="avatar" aria-hidden="true">{initials}</span><span className="user-name">{user.name}</span>
          <button aria-label="Sign out" title="Sign out" className="icon-button" disabled={logout.pending}
            onClick={() => logout.confirm(() => api('/auth/logout', { method: 'POST' }))}><LogOut size={18} /></button>
        </div>
      </header>
      <main className="main-content" id="main">
        <Notice error={logout.error} />
        {factory ? <Routes>
          <Route index element={<FactoryOverview user={user} />} />
          <Route path="/requests" element={<Requests />} />
          <Route path="/requests/new" element={<NewRequest demo={demo || judge} />} />
          <Route path="/requests/:id" element={<RequestDetail />} />
          <Route path="/impact" element={<Impact demo={demo || judge} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes> : <Routes>
          <Route index element={<SupplierOverview user={user} />} />
          <Route path="/confirmations" element={<SupplierInbox />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/reservations" element={<SupplierReservations />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>}
      </main>
    </div>
  </div>;
}

function App() {
  const [session, setSession] = useState(undefined);
  const [sessionError, setSessionError] = useState(null);
  const navigate = useNavigate();
  const getSession = () => {
    setSessionError(null);
    api('/auth/me').then(setSession).catch(error => {
      if (error.status !== 401) setSessionError(error);
      setSession(null);
    });
  };
  useEffect(() => {
    getSession();
    const expire = () => setSession(null);
    window.addEventListener('partrelay-session-expired', expire);
    return () => window.removeEventListener('partrelay-session-expired', expire);
  }, []);
  if (session === undefined) return <main className="startup" role="status"><Zap size={22} /> Loading PartRelay…</main>;
  if (sessionError) return <main className="startup"><Notice error={sessionError} /><button className="button secondary" onClick={getSession}>Retry connection</button></main>;
  if (!session) return <SignIn onLogin={result => { setSession(result); navigate('/'); }} />;
  return <Workspace session={session} onLogout={() => { setSession(null); navigate('/'); }} />;
}

createRoot(document.getElementById('root')).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);
