// Cloud layer: Supabase accounts, each student's saved data, universities and ready-made courses.
// Everything here is a no-op unless src/config.js is filled in.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

const MOCK = import.meta.env.VITE_CLOUD_MOCK === '1'; // local testing only (npm run build:mock)
export const cloudEnabled = MOCK || Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let sb = null;
let user = null;

const check = ({ data, error }) => {
  if (error) throw error;
  return data;
};
const siteUrl = () => location.origin + location.pathname;

export async function initCloud() {
  if (!cloudEnabled) return null;
  if (MOCK) {
    const { createMockClient } = await import('./cloudMock.js');
    sb = createMockClient();
  } else {
    const { createClient } = await import('@supabase/supabase-js');
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      // PKCE returns with ?code=… so it doesn't clash with the #hash routing
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  return user;
}

export const currentUser = () => user;

export function onAuthChange(cb) {
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((event, session) => {
    user = session?.user || null;
    // don't call Supabase inside the listener (library advice): defer
    setTimeout(() => cb(event, user), 0);
  });
  return () => data.subscription.unsubscribe();
}

export async function signUp(email, password) {
  const data = check(await sb.auth.signUp({ email, password, options: { emailRedirectTo: siteUrl() } }));
  return { user: data.user, needsConfirm: !data.session };
}
export async function signIn(email, password) {
  return check(await sb.auth.signInWithPassword({ email, password })).user;
}
export async function signOut() { check(await sb.auth.signOut()); }
export async function sendPasswordReset(email) {
  check(await sb.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}?recovery=1` }));
}
export async function updatePassword(password) { check(await sb.auth.updateUser({ password })); }

export async function isAdmin() {
  if (!user) return false;
  const row = check(await sb.from('gpa_profiles').select('is_admin').eq('id', user.id).maybeSingle());
  return !!row?.is_admin;
}

// ---- each student's data ----
export async function pullState() {
  const row = check(await sb.from('gpa_user_state').select('state, updated_at').eq('user_id', user.id).maybeSingle());
  return row ? { state: row.state, updatedAt: row.updated_at } : null;
}
export async function pushState(state) {
  check(await sb.from('gpa_user_state').upsert({ user_id: user.id, state, updated_at: new Date().toISOString() }));
}

// ---- universities and ready-made courses ----
export async function listUniversities() {
  return check(await sb.from('gpa_universities').select('id, code, name_en, name_ar').order('code'));
}
export async function listCourses(universityId) {
  return check(await sb.from('gpa_courses').select('id, code, term, name, credits, distribution')
    .eq('university_id', universityId).order('code').order('term', { ascending: false }));
}
export async function saveUniversity(u) {
  return check(await sb.from('gpa_universities').insert(u).select().single());
}
export async function saveCourse(c) {
  const { id, ...row } = c;
  if (id) return check(await sb.from('gpa_courses').update(row).eq('id', id).select().single());
  return check(await sb.from('gpa_courses').insert(row).select().single());
}
export async function deleteCourse(id) { check(await sb.from('gpa_courses').delete().eq('id', id)); }
