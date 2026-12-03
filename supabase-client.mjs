import { createClient } from './vendor/supabase.js';
// This publishable key identifies the project; RLS protects the data.
export const PROJECT_URL = 'https://hejydtznwsxbhyipdpjc.supabase.co';
export const PUBLIC_KEY = 'sb_publishable_f4IxBOEcs-ZMJ1A9zeh4Hg_PAkQiJ6H';
export const client = createClient(PROJECT_URL, PUBLIC_KEY);
