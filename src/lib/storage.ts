import type { AppData, BreathingPause, GestureOverride, JournalEntry } from "./types";

const DATA_KEY = "pausa.data.v1";
const OVERRIDE_KEY = "pausa.gestureOverride.v1";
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

export function loadData(): AppData {
  const data = readJSON<AppData>(DATA_KEY, { journal: [], pauses: [] });
  return {
    journal: Array.isArray(data.journal) ? data.journal : [],
    pauses: Array.isArray(data.pauses) ? data.pauses : [],
  };
}

export function saveData(data: AppData): void {
  writeJSON(DATA_KEY, data);
}

export function loadOverride(): GestureOverride | null {
  return readJSON<GestureOverride | null>(OVERRIDE_KEY, null);
}

export function saveOverride(override: GestureOverride | null): void {
  if (!override) {
    localStorage.removeItem(OVERRIDE_KEY);
    return;
  }
  writeJSON(OVERRIDE_KEY, override);
}

export function isInstallDismissed(): boolean {
  return localStorage.getItem(INSTALL_KEY) === "1";
}

export function dismissInstall(): void {
  localStorage.setItem(INSTALL_KEY, "1");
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
