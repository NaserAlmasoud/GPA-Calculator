// Supabase connection (accounts, sync between devices, ready-made courses per university).
// Copy both values from Supabase → Project Settings → API:
//   Project URL      → SUPABASE_URL
//   anon public key  → SUPABASE_ANON_KEY
// The anon key is meant to be public; the data is protected by the Row Level Security rules in supabase/schema.sql.
// Leave them empty and the site works without accounts: data stays in the browser and the
// ready-made courses come from the syllabi/ folder.
export const SUPABASE_URL = 'https://trvbfijrkjolvsmdpgtw.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRydmJmaWpya2pvbHZzbWRwZ3R3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNTc5MDUsImV4cCI6MjExMjYzMzkwNX0.QFpOmySEyE1fQmQKOVxquQx6JEMDmdxO0kTjg4Q567w';
