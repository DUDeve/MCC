// Supabase project settings. Both values are public by design (the anon key only
// allows what the database's row level security permits). Never put the
// service_role key here.
//
// Leave SUPABASE_URL empty to run the app in demo mode with the bundled
// content in app/data and no login.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

export const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
