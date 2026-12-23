import { supabase, supabaseConfigured } from "./supabase-client.js";

const KEYS = {
  journal: "pausa.journal",
  pauses: "pausa.pauses",
  prefs: "pausa.prefs",
  migrated: "pausa.migrated",
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadPrefs() {
  return {
    muted: false,
    gestureOffsetDate: "",
    gestureOffset: 0,
    installDismissed: false,
    firedAlarms: {},
    ...readJSON(KEYS.prefs, {}),
  };
}

export function savePrefs(prefs) {
  writeJSON(KEYS.prefs, prefs);
}

export function loadLocalJournal() {
  const entries = readJSON(KEYS.journal, []);
  return Array.isArray(entries) ? entries : [];
}

export function saveLocalJournal(entries) {
  writeJSON(KEYS.journal, entries);
}

export function loadLocalPauses() {
  const pauses = readJSON(KEYS.pauses, []);
  return Array.isArray(pauses) ? pauses : [];
}

export function saveLocalPauses(pauses) {
  writeJSON(KEYS.pauses, pauses);
}

function sortJournal(entries) {
  return [...entries].sort((a, b) => {
    if (a.entry_date !== b.entry_date) return a.entry_date < b.entry_date ? 1 : -1;
    return (b.created_at || "").localeCompare(a.created_at || "");
  });
}

function sortPauses(pauses) {
  return [...pauses].sort((a, b) => a.time_hhmm.localeCompare(b.time_hhmm));
}

function newer(a, b) {
  return (a.updated_at || a.created_at || "") >= (b.updated_at || b.created_at || "") ? a : b;
}

function mergeById(localItems, remoteItems) {
  const map = new Map();
  for (const item of remoteItems) map.set(item.id, item);
  for (const item of localItems) {
    const existing = map.get(item.id);
    map.set(item.id, existing ? newer(item, existing) : item);
  }
  return [...map.values()];
}

function journalFromRow(row) {
  return {
    id: row.id,
    entry_date: row.entry_date,
    gesture_id: row.gesture_id,
    category: row.category,
    gesture_text: row.gesture_text,
    feeling: row.feeling,
    note: row.note || "",
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function pauseFromRow(row) {
  return {
    id: row.id,
    time_hhmm: row.time_hhmm,
    label: row.label,
    enabled: row.enabled,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function getSessionUser() {
  if (!supabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user || null;
}

export async function pullRemote(userId) {
  const [journalResult, pausesResult] = await Promise.all([
    supabase
      .from("journal_entries")
      .select("id, entry_date, gesture_id, category, gesture_text, feeling, note, created_at, updated_at")
      .eq("user_id", userId)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("breathing_pauses")
      .select("id, time_hhmm, label, enabled, created_at, updated_at")
      .eq("user_id", userId)
      .order("time_hhmm", { ascending: true }),
  ]);

  if (journalResult.error) throw journalResult.error;
  if (pausesResult.error) throw pausesResult.error;

  return {
    journal: (journalResult.data || []).map(journalFromRow),
    pauses: (pausesResult.data || []).map(pauseFromRow),
  };
}

async function upsertJournal(userId, entries) {
  if (!entries.length) return;
  const rows = entries.map((entry) => ({
    id: entry.id,
    user_id: userId,
    entry_date: entry.entry_date,
    gesture_id: entry.gesture_id,
    category: entry.category,
    gesture_text: entry.gesture_text,
    feeling: entry.feeling,
    note: entry.note || null,
    created_at: entry.created_at,
    updated_at: entry.updated_at,
  }));
  const { error } = await supabase.from("journal_entries").upsert(rows, { onConflict: "id" });
  if (error) throw error;
}

async function upsertPauses(userId, pauses) {
  if (!pauses.length) return;
  const rows = pauses.map((pause) => ({
    id: pause.id,
    user_id: userId,
    time_hhmm: pause.time_hhmm,
    label: pause.label,
    enabled: pause.enabled,
    created_at: pause.created_at,
    updated_at: pause.updated_at,
  }));
  const { error } = await supabase.from("breathing_pauses").upsert(rows, { onConflict: "id" });
  if (error) throw error;
}

export async function syncAfterLogin(userId) {
  const localJournal = loadLocalJournal();
  const localPauses = loadLocalPauses();
  const remote = await pullRemote(userId);
  const migrated = readJSON(KEYS.migrated, {});

  const journal = sortJournal(mergeById(localJournal, remote.journal));
  const pauses = sortPauses(mergeById(localPauses, remote.pauses));

  await upsertJournal(userId, journal);
  await upsertPauses(userId, pauses);

  saveLocalJournal(journal);
  saveLocalPauses(pauses);
  migrated[userId] = new Date().toISOString();
  writeJSON(KEYS.migrated, migrated);

  return { journal, pauses, migratedLocal: localJournal.length + localPauses.length > 0 };
}

export async function persistJournal(entries, user) {
  const sorted = sortJournal(entries);
  saveLocalJournal(sorted);
  if (user && supabaseConfigured) {
    await upsertJournal(user.id, sorted);
  }
  return sorted;
}

export async function persistPauses(pauses, user) {
  const sorted = sortPauses(pauses);
  saveLocalPauses(sorted);
  if (user && supabaseConfigured) {
    await upsertPauses(user.id, sorted);
  }
  return sorted;
}

export async function deleteRemoteJournal(id, user) {
  if (!user || !supabaseConfigured) return;
  const { error } = await supabase.from("journal_entries").delete().eq("id", id).eq("user_id", user.id);
  if (error) throw error;
}

export async function deleteRemotePause(id, user) {
  if (!user || !supabaseConfigured) return;
  const { error } = await supabase.from("breathing_pauses").delete().eq("id", id).eq("user_id", user.id);
  if (error) throw error;
}

export async function refreshFromRemote(user) {
  if (!user || !supabaseConfigured) {
    return { journal: sortJournal(loadLocalJournal()), pauses: sortPauses(loadLocalPauses()) };
  }
  const remote = await pullRemote(user.id);
  const journal = sortJournal(remote.journal);
  const pauses = sortPauses(remote.pauses);
  saveLocalJournal(journal);
  saveLocalPauses(pauses);
  return { journal, pauses };
}
