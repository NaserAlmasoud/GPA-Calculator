// In-browser stand-in for Supabase, used only by `npm run build:mock` to test accounts and sync locally.
// Data lives in localStorage under "gpa-mock-server". Never part of the real build.
const KEY = 'gpa-mock-server';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
const id = () => crypto.randomUUID();

function db() {
  let d = load();
  if (!d) {
    const kfupm = { id: id(), code: 'KFUPM', name_en: 'KFUPM', name_ar: 'جامعة الملك فهد' };
    d = { users: [], session: null, tables: { gpa_universities: [kfupm], gpa_courses: [], gpa_profiles: [], gpa_user_state: [] } };
    save(d);
  }
  return d;
}

function query(table) {
  const filters = [];
  let op = 'select';
  let payload = null;
  let single = false;
  const q = {
    select() { return q; }, order() { return q; },
    eq(col, v) { filters.push([col, v]); return q; },
    maybeSingle() { single = 'maybe'; return q; }, single() { single = true; return q; },
    insert(p) { op = 'insert'; payload = p; return q; },
    upsert(p) { op = 'upsert'; payload = p; return q; },
    update(p) { op = 'update'; payload = p; return q; },
    delete() { op = 'delete'; return q; },
    then(res, rej) {
      try {
        const d = db();
        const rows = d.tables[table];
        const match = (r) => filters.every(([c, v]) => r[c] === v);
        let out;
        if (op === 'select') out = rows.filter(match);
        else if (op === 'insert') { const r = { id: id(), ...payload }; rows.push(r); out = [r]; }
        else if (op === 'upsert') {
          const i = rows.findIndex((r) => r.user_id === payload.user_id);
          if (i >= 0) rows[i] = { ...rows[i], ...payload }; else rows.push({ ...payload });
          out = [payload];
        } else if (op === 'update') { out = rows.filter(match); out.forEach((r) => Object.assign(r, payload)); }
        else { d.tables[table] = rows.filter((r) => !match(r)); out = []; }
        save(d);
        const data = single ? out[0] ?? null : out;
        res({ data, error: null });
      } catch (e) { rej(e); }
    },
  };
  return q;
}

export function createMockClient() {
  const listeners = [];
  const emit = (ev) => { const s = db().session; listeners.forEach((f) => f(ev, s)); };
  const setSession = (u) => { const d = db(); d.session = u ? { user: u } : null; save(d); };
  return {
    from: query,
    auth: {
      async getSession() { return { data: { session: db().session } }; },
      onAuthStateChange(f) { listeners.push(f); return { data: { subscription: { unsubscribe() {} } } }; },
      async signUp({ email, password }) {
        const d = db();
        if (d.users.some((u) => u.email === email)) return { data: null, error: { message: 'User already registered' } };
        const u = { id: id(), email, password };
        d.users.push(u);
        d.tables.gpa_profiles.push({ id: u.id, is_admin: d.users.length === 1 }); // first user is admin in the mock
        save(d);
        setSession({ id: u.id, email });
        emit('SIGNED_IN');
        return { data: { user: { id: u.id, email }, session: {} }, error: null };
      },
      async signInWithPassword({ email, password }) {
        const u = db().users.find((x) => x.email === email && x.password === password);
        if (!u) return { data: null, error: { message: 'Invalid login credentials' } };
        setSession({ id: u.id, email });
        emit('SIGNED_IN');
        return { data: { user: { id: u.id, email } }, error: null };
      },
      async signOut() { setSession(null); emit('SIGNED_OUT'); return { error: null }; },
      async resetPasswordForEmail() { return { data: {}, error: null }; },
      async updateUser() { return { data: {}, error: null }; },
    },
  };
}
