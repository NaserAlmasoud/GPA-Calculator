// Accounts and sync: keeps this device's data and the account's data in step.
//  - Signing in: an empty account takes this device's data; otherwise the newer copy wins,
//    and if this device holds someone else's (or no one's) data, the student chooses.
//  - Every change is saved to the account a moment later; coming back to the tab pulls newer data.
import { useCallback, useEffect, useRef, useState } from 'react';
import * as cloud from './lib/cloud.js';
import { catalogFromRows, sortCatalog, bundledCatalog } from './lib/catalog.js';

const hasData = (s) => s.terms.length > 0;
const CATALOG_CACHE = 'gpa-calculator:catalog:';

export function useCloud(state, update, replace) {
  const [user, setUser] = useState(null);
  const [admin, setAdmin] = useState(false);
  const [status, setStatus] = useState(cloud.cloudEnabled ? 'starting' : 'off'); // off | starting | signedOut | syncing | synced | error
  const [conflict, setConflict] = useState(null); // { remote }
  const [universities, setUniversities] = useState([]);
  const [catalog, setCatalog] = useState(() => sortCatalog(cloud.cloudEnabled ? [] : bundledCatalog));
  const [recovery, setRecovery] = useState(false);
  const ready = useRef(false); // true once this device and the account agree
  const stateRef = useRef(state);
  stateRef.current = state;
  const lastPushed = useRef(0);

  const adopt = useCallback((remote, uid) => {
    replace({ ...remote, settings: { ...remote.settings, accountId: uid } });
    lastPushed.current = remote.savedAt || 0;
  }, [replace]);

  const push = useCallback(async () => {
    const s = stateRef.current;
    if (!ready.current || !cloud.currentUser() || !s) return;
    if ((s.savedAt || 0) <= lastPushed.current) return;
    setStatus('syncing');
    try {
      await cloud.pushState(s);
      lastPushed.current = s.savedAt || 0;
      setStatus('synced');
    } catch {
      setStatus('error');
    }
  }, []);

  // Decide whose data wins after signing in or opening the site signed in.
  const reconcile = useCallback(async (u) => {
    ready.current = false;
    setStatus('syncing');
    try {
      setAdmin(await cloud.isAdmin());
      const remoteRow = await cloud.pullState();
      const local = stateRef.current;
      const remote = remoteRow?.state;
      if (!remote) {
        update((d) => { d.settings.accountId = u.id; });
        ready.current = true;
        setTimeout(push, 0);
        return;
      }
      if (local.settings.accountId === u.id || !hasData(local)) {
        if ((remote.savedAt || 0) >= (local.savedAt || 0) || local.settings.accountId !== u.id) adopt(remote, u.id);
        ready.current = true;
        setStatus('synced');
        setTimeout(push, 0);
        return;
      }
      setConflict({ remote });
      setStatus('synced');
    } catch {
      setStatus('error');
    }
  }, [adopt, push, update]);

  const resolveConflict = useCallback((useAccount) => {
    const u = cloud.currentUser();
    if (!conflict || !u) return;
    if (useAccount) adopt(conflict.remote, u.id);
    else update((d) => { d.settings.accountId = u.id; });
    setConflict(null);
    ready.current = true;
    setTimeout(push, 0);
  }, [adopt, conflict, push, update]);

  // start
  useEffect(() => {
    if (!cloud.cloudEnabled || !state) return undefined;
    let off = () => {};
    (async () => {
      try {
        const u = await cloud.initCloud();
        const params = new URLSearchParams(location.search);
        if (params.has('recovery') || params.has('code')) {
          if (params.has('recovery') && u) setRecovery(true);
          history.replaceState(null, '', location.pathname + location.hash);
        }
        setUser(u);
        cloud.listUniversities().then(setUniversities).catch(() => {});
        if (u) await reconcile(u); else setStatus('signedOut');
        off = cloud.onAuthChange((event, nu) => {
          if (event === 'PASSWORD_RECOVERY') setRecovery(true);
          if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
            setUser(nu);
            if (event === 'SIGNED_IN' && nu && stateRef.current.settings.accountId !== nu.id) reconcile(nu);
            if (event === 'SIGNED_OUT') { ready.current = false; setAdmin(false); setStatus('signedOut'); }
          }
        });
      } catch {
        setStatus('error');
      }
    })();
    return () => off();
  }, [state === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // save a moment after each change
  useEffect(() => {
    if (!ready.current || !state) return undefined;
    const id = setTimeout(push, 1200);
    return () => clearTimeout(id);
  }, [state?.savedAt, push]); // eslint-disable-line react-hooks/exhaustive-deps

  // coming back to the tab (e.g. after using the phone): pull newer data, push pending changes
  useEffect(() => {
    if (!cloud.cloudEnabled) return undefined;
    const on = async () => {
      if (document.visibilityState !== 'visible' || !ready.current || !cloud.currentUser()) return;
      try {
        const row = await cloud.pullState();
        const local = stateRef.current;
        if (row?.state && (row.state.savedAt || 0) > (local.savedAt || 0)) adopt(row.state, cloud.currentUser().id);
        else push();
      } catch { /* offline: try next time */ }
    };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('focus', on);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('focus', on); };
  }, [adopt, push]);

  // ready-made courses of the chosen university (cached for offline use)
  const universityId = state?.settings.universityId;
  const loadCatalog = useCallback(async () => {
    if (!cloud.cloudEnabled || !universityId) { setCatalog(sortCatalog(cloud.cloudEnabled ? [] : bundledCatalog)); return; }
    try {
      const cached = localStorage.getItem(CATALOG_CACHE + universityId);
      if (cached) setCatalog(sortCatalog(catalogFromRows(JSON.parse(cached))));
    } catch { /* ignore */ }
    try {
      const rows = await cloud.listCourses(universityId);
      try { localStorage.setItem(CATALOG_CACHE + universityId, JSON.stringify(rows)); } catch { /* full */ }
      setCatalog(sortCatalog(catalogFromRows(rows)));
    } catch { /* offline: keep cache */ }
  }, [universityId]);
  useEffect(() => { loadCatalog(); }, [loadCatalog]);

  const signOut = useCallback(async (keepOnDevice) => {
    await push();
    await cloud.signOut();
    ready.current = false;
    if (!keepOnDevice) {
      const s = stateRef.current;
      replace({ settings: { lang: s.settings.lang, theme: s.settings.theme, universityId: s.settings.universityId }, terms: [] });
    } else update((d) => { d.settings.accountId = ''; });
  }, [push, replace, update]);

  const reloadUniversities = useCallback(() => cloud.listUniversities().then(setUniversities).catch(() => {}), []);

  return {
    enabled: cloud.cloudEnabled, user, admin, status, conflict, resolveConflict, universities, reloadUniversities,
    catalog, reloadCatalog: loadCatalog, recovery, setRecovery, signOut, syncNow: push,
  };
}
