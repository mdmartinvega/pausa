import { createClient, type Session, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { BreathingPause, JournalEntry } from "./types";

export interface JournalRow {
  id: string;
  user_id: string;
  entry_date: string;
  gesture_id: string | null;
  category: string;
  gesture_text: string;
  feeling: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PauseRow {
  id: string;
  user_id: string;
  time_hhmm: string;
  label: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

function readEnv(name: "VITE_SUPABASE_URL" | "VITE_SUPABASE_PUBLISHABLE_KEY" | "VITE_SUPABASE_ANON_KEY"): string {
  const value = import.meta.env[name];
  return typeof value === "string" ? value.trim() : "";
}

export function getSupabaseConfig(): { url: string; key: string } | null {
  const url = readEnv("VITE_SUPABASE_URL");
  const key = readEnv("VITE_SUPABASE_PUBLISHABLE_KEY") || readEnv("VITE_SUPABASE_ANON_KEY");
  if (!url || !key) return null;
  if (key.includes("service_role") || key.startsWith("sb_secret_")) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config) return null;
  if (!client) {
    client = createClient(config.url, config.key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    });
  }
  return client;
}

export function journalFromRow(row: JournalRow): JournalEntry {
  return {
    id: row.id,
    entryDate: row.entry_date,
    gestureId: row.gesture_id,
    category: row.category,
    gestureText: row.gesture_text,
    feeling: row.feeling,
    note: row.note ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function pauseFromRow(row: PauseRow): BreathingPause {
  return {
    id: row.id,
    timeHhmm: row.time_hhmm,
    label: row.label,
    enabled: row.enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function journalToRow(entry: JournalEntry, userId: string): JournalRow {
  return {
    id: entry.id,
    user_id: userId,
    entry_date: entry.entryDate,
    gesture_id: entry.gestureId,
    category: entry.category,
    gesture_text: entry.gestureText,
    feeling: entry.feeling,
    note: entry.note || null,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt,
  };
}

export function pauseToRow(pause: BreathingPause, userId: string): PauseRow {
  return {
    id: pause.id,
    user_id: userId,
    time_hhmm: pause.timeHhmm,
    label: pause.label,
    enabled: pause.enabled,
    created_at: pause.createdAt,
    updated_at: pause.updatedAt,
  };
}

export async function getSessionUser(): Promise<{ session: Session | null; user: User | null }> {
  const supabase = getSupabase();
  if (!supabase) return { session: null, user: null };
  const { data } = await supabase.auth.getSession();
  return { session: data.session, user: data.session?.user ?? null };
}
