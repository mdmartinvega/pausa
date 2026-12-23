import { createClient } from "@supabase/supabase-js";

const url = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const publishable = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
const key = publishable || anon;

export const supabaseConfigured = Boolean(url && key);

export const supabase = supabaseConfigured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
