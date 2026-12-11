import { useState } from 'react';
import { useI18n } from '../i18n.js';
import * as cloud from '../lib/cloud.js';
import { Modal, Segmented } from './ui.jsx';

// Supabase error → readable message
export function authError(t, e) {
  const msg = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(msg)) return t('errLogin');
  if (/already registered|already been registered/i.test(msg)) return t('errExists');
  if (/Password should be at least|weak/i.test(msg)) return t('errWeak');
  if (/Email not confirmed/i.test(msg)) return t('errConfirm');
  if (/rate limit|too many/i.test(msg)) return t('errRate');
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return t('errNetwork');
  return msg || t('errGeneric');
}

export function AccountModal({ account, onClose }) {
  const { t } = useI18n();
  const [mode, setMode] = useState('signin'); // signin | signup | forgot
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  const [keep, setKeep] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  if (account.user) {
    const statusText = { syncing: t('syncSyncing'), synced: t('syncSynced'), error: t('syncError') }[account.status] || '';
    return (
      <Modal title={t('account')} onClose={onClose}>
        <div className="form">
          <p dir="ltr" className="account-email">{account.user.email}</p>
          {statusText && <p className={`status-line ${account.status === 'error' ? 'danger' : 'success'}`}>{statusText}</p>}
          {account.status === 'error' && <button type="button" className="btn btn-secondary" onClick={account.syncNow}>{t('syncRetry')}</button>}
          <button type="button" className="btn btn-secondary" onClick={() => setPwOpen(true)}>{t('changePassword')}</button>
          <label className="check">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            {t('keepOnDevice')}
          </label>
          <button type="button" className="btn btn-danger" disabled={busy}
            onClick={async () => { setBusy(true); try { await account.signOut(keep); onClose(); } catch (e) { setMsg({ ok: false, text: authError(t, e) }); setBusy(false); } }}>
            {t('signOut')}
          </button>
          {msg && <p className={`status-line ${msg.ok ? 'success' : 'danger'}`}>{msg.text}</p>}
        </div>
        {pwOpen && <NewPasswordModal onClose={() => setPwOpen(false)} />}
      </Modal>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === 'signin') { await cloud.signIn(email.trim(), password); onClose(); return; }
      if (mode === 'signup') {
        const r = await cloud.signUp(email.trim(), password);
        if (r.needsConfirm) setMsg({ ok: true, text: t('checkEmail') }); else { onClose(); return; }
      } else {
        await cloud.sendPasswordReset(email.trim());
        setMsg({ ok: true, text: t('resetSent') });
      }
    } catch (err) {
      setMsg({ ok: false, text: authError(t, err) });
    }
    setBusy(false);
  };

  return (
    <Modal title={t('account')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="muted">{t('accountWhy')}</p>
        {mode !== 'forgot' && (
          <Segmented label={t('account')} value={mode} onChange={(m) => { setMode(m); setMsg(null); }}
            options={[{ value: 'signin', label: t('signIn') }, { value: 'signup', label: t('signUp') }]} />
        )}
        <label className="field">
          <span>{t('email')}</span>
          <input type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'forgot' && (
          <label className="field">
            <span>{t('password')}</span>
            <input type="password" dir="ltr" minLength={6} required autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        {msg && <p className={`status-line ${msg.ok ? 'success' : 'danger'}`}>{msg.text}</p>}
        <div className="modal-foot">
          {mode === 'signin' && <button type="button" className="btn btn-ghost small" onClick={() => { setMode('forgot'); setMsg(null); }}>{t('forgot')}</button>}
          {mode === 'forgot' && <button type="button" className="btn btn-ghost small" onClick={() => { setMode('signin'); setMsg(null); }}>{t('backToSignIn')}</button>}
          <span className="spacer" />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {{ signin: t('signIn'), signup: t('signUp'), forgot: t('sendReset') }[mode]}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function NewPasswordModal({ onClose }) {
  const { t } = useI18n();
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await cloud.updatePassword(pw); setMsg({ ok: true, text: t('passwordChanged') }); }
    catch (err) { setMsg({ ok: false, text: authError(t, err) }); }
    setBusy(false);
  };
  return (
    <Modal title={t('changePassword')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>{t('newPassword')}</span>
          <input type="password" dir="ltr" minLength={6} required autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        {msg && <p className={`status-line ${msg.ok ? 'success' : 'danger'}`}>{msg.text}</p>}
        <div className="modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('close')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy || msg?.ok}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ConflictModal({ remote, local, onChoose }) {
  const { t } = useI18n();
  const count = (s) => s.terms.reduce((n, x) => n + x.courses.length, 0);
  return (
    <Modal title={t('conflictTitle')} onClose={() => {}}>
      <p>{t('conflictText')}</p>
      <div className="form">
        <button type="button" className="btn btn-primary" onClick={() => onChoose(true)}>
          {t('useAccountData', { terms: remote.terms?.length || 0, courses: count({ terms: remote.terms || [] }) })}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => onChoose(false)}>
          {t('useDeviceData', { terms: local.terms.length, courses: count(local) })}
        </button>
      </div>
    </Modal>
  );
}

export function UniversityModal({ universities, value, lang, onPick, onClose }) {
  const { t } = useI18n();
  return (
    <Modal title={t('university')} onClose={onClose}>
      <p className="muted">{t('universityHint')}</p>
      <div className="catalog-results">
        {universities.length === 0 && <p className="faint">{t('noUniversities')}</p>}
        {universities.map((u) => (
          <button type="button" key={u.id} className={`catalog-item ${u.id === value ? 'on' : ''}`} onClick={() => { onPick(u.id); onClose(); }}>
            <b dir="ltr">{u.code}</b><span dir="auto">{lang === 'ar' ? u.name_ar : u.name_en}</span>
            {u.id === value && <span className="spacer" />}{u.id === value && <span>✓</span>}
          </button>
        ))}
      </div>
    </Modal>
  );
}
