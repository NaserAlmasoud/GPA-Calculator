// Supabase connection (accounts, sync between devices, ready-made courses per university).
// Copy both values from Supabase → Project Settings → API:
//   Project URL      → SUPABASE_URL
//   anon public key  → SUPABASE_ANON_KEY
// The anon key is meant to be public; the data is protected by the Row Level Security rules in supabase/schema.sql.
// Leave them empty and the site works without accounts: data stays in the browser and the
// ready-made courses come from the syllabi/ folder.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
