import { createClient } from './vendor/supabase.js';
import { PROJECT_URL, PUBLIC_KEY } from './supabase-config.mjs';
export { PROJECT_URL } from './supabase-config.mjs';
// The public catalogue never needs the dashboard session. Avoid reading,
// refreshing, or changing it when the collection is embedded in a dashboard.
export const client = createClient(PROJECT_URL, PUBLIC_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});
