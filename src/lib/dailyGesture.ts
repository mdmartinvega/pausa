import { GESTURES, type Gesture } from "../data/gestures";

export const RECENT_GESTURE_LIMIT = 20;

const DAILY_KEY_PREFIX = "pausa.dailyGesture.v1";
const HISTORY_KEY_PREFIX = "pausa.gestureHistory.v1";
const LEGACY_OVERRIDE_KEY = "pausa.gestureOverride.v1";

interface StoredDailyGesture {
  date: string;
  gestureId: string;
}

function storageSuffix(userId: string | null): string {
  return userId ? `.${userId}` : "";
}

function dailyKey(userId: string | null): string {
  return `${DAILY_KEY_PREFIX}${storageSuffix(userId)}`;
}

function historyKey(userId: string | null): string {
  return `${HISTORY_KEY_PREFIX}${storageSuffix(userId)}`;
}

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

function gestureById(id: string): Gesture | undefined {
  return GESTURES.find((gesture) => gesture.id === id);
}

function randomIndex(length: number): number {
  if (length <= 1) return 0;

  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const buffer = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / length) * length;
    let value = 0;
    do {
      cryptoObj.getRandomValues(buffer);
      value = buffer[0] ?? 0;
    } while (value >= limit);
    return value % length;
  }

  return Math.floor(Math.random() * length);
}

function loadHistory(userId: string | null): string[] {
  const raw = readJSON<unknown>(historyKey(userId), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === "string" && Boolean(gestureById(id)));
}

function saveHistory(userId: string | null, history: string[]): void {
  writeJSON(historyKey(userId), history.slice(-RECENT_GESTURE_LIMIT));
}

function rememberGesture(userId: string | null, gestureId: string): void {
  const history = loadHistory(userId).filter((id) => id !== gestureId);
  history.push(gestureId);
  saveHistory(userId, history);
}

function pickRandomGesture(userId: string | null, excludeIds: string[]): Gesture {
  const excluded = new Set(excludeIds);
  let history = loadHistory(userId);
  let recent = new Set(history);
  let pool = GESTURES.filter((gesture) => !excluded.has(gesture.id) && !recent.has(gesture.id));

  if (pool.length === 0) {
    history = excludeIds.filter((id) => Boolean(gestureById(id)));
    saveHistory(userId, history);
    recent = new Set(history);
    pool = GESTURES.filter((gesture) => !excluded.has(gesture.id) && !recent.has(gesture.id));
  }

  if (pool.length === 0) {
    pool = GESTURES.filter((gesture) => !excluded.has(gesture.id));
  }

  if (pool.length === 0) {
    pool = [...GESTURES];
  }

  return pool[randomIndex(pool.length)] ?? GESTURES[0];
}

function saveDailyGesture(userId: string | null, date: string, gestureId: string): void {
  writeJSON(dailyKey(userId), { date, gestureId } satisfies StoredDailyGesture);
}

export function clearLegacyGestureOverride(): void {
  localStorage.removeItem(LEGACY_OVERRIDE_KEY);
}

export function loadOrCreateDailyGesture(userId: string | null, today: string): Gesture {
  const stored = readJSON<StoredDailyGesture | null>(dailyKey(userId), null);
  if (stored && stored.date === today && typeof stored.gestureId === "string") {
    const existing = gestureById(stored.gestureId);
    if (existing) return existing;
  }

  const gesture = pickRandomGesture(userId, []);
  saveDailyGesture(userId, today, gesture.id);
  rememberGesture(userId, gesture.id);
  return gesture;
}

export function replaceDailyGesture(userId: string | null, today: string, currentId: string): Gesture {
  const gesture = pickRandomGesture(userId, [currentId]);
  saveDailyGesture(userId, today, gesture.id);
  rememberGesture(userId, gesture.id);
  return gesture;
}
