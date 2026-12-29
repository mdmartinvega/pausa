import type { AppData, BreathingPause, JournalEntry } from "./types";

const DATA_KEY = "pausa.data.v1";
const INSTALL_KEY = "pausa.installDismissed.v1";
const SOUND_KEY = "pausa.soundEnabled.v1";
const FIRED_KEY = "pausa.alarmsFired.v1";
const MIGRATED_KEY = "pausa.migratedUsers.v1";

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function normalizeJournalEntry(entry: JournalEntry): JournalEntry {
  return {
    ...entry,
    context: typeof entry.context === "string" ? entry.context : "",
  };
}

export function loadData(): AppData {
  const data = readJSON<AppData>(DATA_KEY, { journal: [], pauses: [] });
  return {
    journal: Array.isArray(data.journal) ? data.journal.map(normalizeJournalEntry) : [],
    pauses: Array.isArray(data.pauses) ? data.pauses : [],
  };
}

export function saveData(data: AppData): void {
  writeJSON(DATA_KEY, data);
}

const INSTALL_DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

export function isInstallDismissed(now = Date.now()): boolean {
  const raw = localStorage.getItem(INSTALL_KEY);
  if (!raw) return false;
  // El valor antiguo "1" ocultaba el aviso para siempre; ahora vuelve a mostrarse.
  if (raw === "1") return false;
  const dismissedAt = Number(raw);
  if (!Number.isFinite(dismissedAt)) return false;
  return now - dismissedAt < INSTALL_DISMISS_MS;
}

export function dismissInstall(now = Date.now()): void {
  localStorage.setItem(INSTALL_KEY, String(now));
}

export function clearInstallDismissed(): void {
  localStorage.removeItem(INSTALL_KEY);
}

export function isSoundEnabled(): boolean {
  const value = localStorage.getItem(SOUND_KEY);
  return value !== "0";
}

export function setSoundEnabled(enabled: boolean): void {
  localStorage.setItem(SOUND_KEY, enabled ? "1" : "0");
}

export function loadFiredAlarms(): Record<string, string> {
  return readJSON<Record<string, string>>(FIRED_KEY, {});
}

export function saveFiredAlarms(fired: Record<string, string>): void {
  writeJSON(FIRED_KEY, fired);
}

export function hasMigrated(userId: string): boolean {
  const users = readJSON<string[]>(MIGRATED_KEY, []);
  return users.includes(userId);
}

export function markMigrated(userId: string): void {
  const users = readJSON<string[]>(MIGRATED_KEY, []);
  if (!users.includes(userId)) {
    users.push(userId);
    writeJSON(MIGRATED_KEY, users);
  }
}

export function sortJournal(entries: JournalEntry[]): JournalEntry[] {
  return [...entries].sort((a, b) => {
    if (a.entryDate !== b.entryDate) return b.entryDate.localeCompare(a.entryDate);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function sortPauses(pauses: BreathingPause[]): BreathingPause[] {
  return [...pauses].sort((a, b) => a.timeHhmm.localeCompare(b.timeHhmm) || a.label.localeCompare(b.label, "es"));
}
