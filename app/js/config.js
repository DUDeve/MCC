// Supabase project settings. Both values are public by design (the anon key only
// allows what the database's row level security permits). Never put the
// service_role key here.
//
// Leave SUPABASE_URL empty to run the app in demo mode with the bundled
// content in app/data and no login.
export const SUPABASE_URL = 'https://vuouyjmfrlyawpplityg.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ1b3V5am1mcmx5YXdwcGxpdHlnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NTgyMjIsImV4cCI6MjExMzMzNDIyMn0.yv2QAAC0teZV71aP47bRo8C2LSGsApbyFvzILWVnr8A';

export const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
