import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { authStorage } from '@/platform/auth-storage';

// Only the public address and the publishable key live in the app. The secret / service_role key never does.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Where supabase-js keeps the session; the app also reads it to open at once, with no network. */
export const SESSION_KEY = 'train.auth.session';

let client: SupabaseClient | null | undefined;

/** `null` while the app is not connected to a database (the screens then say nothing is connected). */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  client = url && publishableKey
    ? createClient(url, publishableKey, {
        auth: { storage: authStorage, storageKey: SESSION_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      })
    : null;
  return client;
}
