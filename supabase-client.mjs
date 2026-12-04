import { createClient } from './vendor/supabase.js';
import { PROJECT_URL, PUBLIC_KEY } from './supabase-config.mjs';
export { PROJECT_URL, PUBLIC_KEY } from './supabase-config.mjs';
export const client = createClient(PROJECT_URL, PUBLIC_KEY);
