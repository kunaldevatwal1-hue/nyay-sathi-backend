import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { I18nextProvider, useTranslation } from 'react-i18next';
import i18n, { setLanguage } from './i18n';
import { api, clearSession, setAccessToken } from './api';
import './styles.css';

type Lawyer = { id: number; name: string; email: string };
type Client = { id: number; name: string; phone?: string; village?: string };
type CaseItem = { id: number; case_number: string; court_name?: string; party_name?: string; case_status?: string; next_hearing_date?: string };
type DiaryItem = CaseItem & { previous_date?: string; case_stage?: string };

function languageButton() {
  return (
    <button className="language" onClick={() => setLanguage(i18n.language === 'hi' ? 'en' : 'hi')}>
      {i18n.language === 'hi' ? 'English' : 'हिन्दी'}
    </button>
  );
}

function Login({ onLogin }: { onLogin: () => void }) {
  const { t } = useTranslation();
  const [registering, setRegistering] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      if (registering) {
        await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) });
      }
      const result = await api<{ token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      setAccessToken(result.token);
      onLogin();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return <main className="login-screen">
    <div className="login-card">
      <div className="login-top"><h1>Nyay Sathi</h1>{languageButton()}</div>
      <p>Case diary and client records for your law practice.</p>
      <form onSubmit={submit}>
        {registering && <label>{t('name')}<input value={name} onChange={e => setName(e.target.value)} required minLength={1} maxLength={100} /></label>}
        <label>{t('email')}<input type="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={254} /></label>
        <label>{t('password')}<span className="password-row"><input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} required minLength={10} maxLength={72} /><button type="button" onClick={() => setShowPassword(v => !v)}>{showPassword ? 'Hide' : 'Show'}</button></span></label>
        {password && password.length < 10 && <small>Use at least 10 characters.</small>}
        {error && <div className="error" role="alert">{error}</div>}
        <button className="primary" disabled={busy}>{busy ? 'Please wait...' : registering ? t('register') : t('login')}</button>
        <button type="button" className="text-button" onClick={() => setRegistering(v => !v)}>{registering ? t('login') : t('register')}</button>
      </form>
    </div>
  </main>;
}

function dateText(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
}

function Diary() {
  const { t } = useTranslation();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<DiaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    api<DiaryItem[]>(`/api/diary?date=${date}`).then(setRows).finally(() => setLoading(false));
  }, [date]);
  const shift = (days: number) => {
    const next = new Date(`${date}T12:00:00`);
    next.setDate(next.getDate() + days);
    setDate(next.toISOString().slice(0, 10));
  };
  return <section><div className="page-title"><h1>{t('diary')}</h1>{languageButton()}</div>
    <div className="date-controls"><button onClick={() => shift(-1)}>{t('yesterday')}</button><button className="selected" onClick={() => setDate(new Date().toISOString().slice(0, 10))}>{t('today')}</button><button onClick={() => shift(1)}>{t('tomorrow')}</button><input aria-label="Date" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
    {loading ? <div className="skeleton">Loading...</div> : rows.length ? <div className="list">{rows.map(row => <Link className="row" key={row.id} to={`/cases/${row.id}`}><strong>{row.case_number}</strong><span>{row.court_name}</span><b>{row.party_name}</b><small>{row.previous_date ? `Previous: ${dateText(row.previous_date)}` : ''} {row.case_stage || ''}</small></Link>)}</div> : <div className="empty"><h2>{t('noHearings')}</h2><Link className="primary" to="/cases">{t('cases')}</Link></div>}
  </section>;
}

function Clients() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => api<Client[]>(`/api/clients${search ? `?search=${encodeURIComponent(search)}&limit=50` : '?limit=50'}`).then(setRows), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  return <section><div className="page-title"><h1>{t('clients')}</h1><Link className="primary" to="/clients/new">+ {t('addClient')}</Link></div>
    <input className="search" placeholder={t('search')} value={search} onChange={e => setSearch(e.target.value)} />
    <div className="list">{rows.map(row => <Link className="row" key={row.id} to={`/clients/${row.id}`}><strong>{row.name}</strong><span>{row.village || ''}</span>{row.phone && <a href={`tel:${row.phone}`}>{row.phone}</a>}</Link>)}</div>
  </section>;
}

function ClientForm({ newClient = false }: { newClient?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/clients', { method: 'POST', body: JSON.stringify({ name, phone, village }) });
      navigate('/clients');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not save.'); }
  }
  return <section><h1>{newClient ? t('addClient') : t('clients')}</h1><form className="form" onSubmit={submit}><label>{t('name')}<input value={name} onChange={e => setName(e.target.value)} required maxLength={200} /></label><label>Phone<input value={phone} onChange={e => setPhone(e.target.value)} maxLength={30} /></label><label>Village<input value={village} onChange={e => setVillage(e.target.value)} maxLength={100} /></label>{error && <div className="error">{error}</div>}<button className="primary">{t('save')}</button></form></section>;
}

function Cases() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<CaseItem[]>([]);
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => api<CaseItem[]>(`/api/cases?limit=50${search ? `&search=${encodeURIComponent(search)}` : ''}`).then(setRows), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  return <section><div className="page-title"><h1>{t('cases')}</h1><Link className="primary" to="/cases/new">+ {t('addCase')}</Link></div><input className="search" placeholder={t('search')} value={search} onChange={e => setSearch(e.target.value)} />
    <div className="list">{rows.map(row => <Link className="row" key={row.id} to={`/cases/${row.id}`}><strong>{row.case_number}</strong><span>{row.court_name}</span><small>{row.case_status}</small></Link>)}</div>
  </section>;
}

function CaseForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [caseNumber, setCaseNumber] = useState('');
  const [courtName, setCourtName] = useState('');
  const [hearingDate, setHearingDate] = useState('');
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError('');
    try {
      await api('/api/cases', { method: 'POST', body: JSON.stringify({ case_number: caseNumber, court_name: courtName, next_hearing_date: hearingDate || null }) });
      navigate('/cases');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not save.'); }
  }
  return <section><h1>{t('manualCase')}</h1><form className="form" onSubmit={submit}><label>Case number<input value={caseNumber} onChange={e => setCaseNumber(e.target.value)} required maxLength={100} /></label><label>Court<input value={courtName} onChange={e => setCourtName(e.target.value)} maxLength={200} /></label><label>Hearing date<input type="date" value={hearingDate} onChange={e => setHearingDate(e.target.value)} /></label>{error && <div className="error">{error}</div>}<button className="primary">{t('save')}</button></form></section>;
}

function CnrImport() {
  const [cnr, setCnr] = useState('');
  const [preview, setPreview] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  async function importCase() {
    setMessage('');
    try {
      const result = await api<{ id: number }>(`/api/cases/import/${cnr}`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
      setMessage(`Imported case ${result.id}`);
    } catch (caught) { setMessage(caught instanceof Error ? caught.message : 'Could not import.'); }
  }
  return <section><div className="page-title"><h1>CNR import</h1>{languageButton()}</div><label>CNR number<input value={cnr} onChange={e => setCnr(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16))} maxLength={16} /><small>Find this 16-character number on court documents.</small></label><p>This may use paid credits.</p><label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> I confirm this import</label><button className="primary" disabled={cnr.length !== 16} onClick={() => setPreview(true)}>Preview</button>{preview && <button className="primary" disabled={!confirmed} onClick={importCase}>Import case</button>}{message && <div className="notice">{message}</div>}</section>;
}

function Settings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    clearSession();
    navigate('/login');
  }
  return <section><h1>{t('settings')}</h1><div className="settings"><div><b>{t('language')}</b><button onClick={() => setLanguage('en')}>{t('english')}</button><button onClick={() => setLanguage('hi')}>{t('hindi')}</button></div><button className="danger" onClick={logout}>{t('logout')}</button></div></section>;
}

function Shell({ loggedIn, setLoggedIn }: { loggedIn: boolean; setLoggedIn: (value: boolean) => void }) {
  const { t } = useTranslation();
  if (!loggedIn) return <Login onLogin={() => setLoggedIn(true)} />;
  return <div className="app-shell"><aside><strong>Nyay Sathi</strong><nav><Link to="/">{t('diary')}</Link><Link to="/clients">{t('clients')}</Link><Link to="/cases">{t('cases')}</Link><Link to="/settings">{t('more')}</Link></nav></aside><main><Routes><Route path="/" element={<Diary />} /><Route path="/clients" element={<Clients />} /><Route path="/clients/new" element={<ClientForm newClient />} /><Route path="/cases" element={<Cases />} /><Route path="/cases/new" element={<CaseForm />} /><Route path="/cases/import" element={<CnrImport />} /><Route path="/cases/:id" element={<Cases />} /><Route path="/settings" element={<Settings />} /><Route path="/login" element={<Navigate to="/" replace />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></main><nav className="bottom-nav"><Link to="/">📅 {t('diary')}</Link><Link to="/clients">👤 {t('clients')}</Link><Link to="/cases">📁 {t('cases')}</Link><Link to="/settings">⋯ {t('more')}</Link></nav></div>;
}

function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  useEffect(() => {
    api<{ id: number }>('/api/auth/me').then(() => setLoggedIn(true)).catch(() => setLoggedIn(false));
  }, []);
  return <BrowserRouter><I18nextProvider i18n={i18n}><Shell loggedIn={loggedIn} setLoggedIn={setLoggedIn} /></I18nextProvider></BrowserRouter>;
}

createRoot(document.getElementById('root')!).render(<App />);
