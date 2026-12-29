import type { GestureContextId } from "../data/contexts";
import { GESTURES, gestureHasContext, isGeneralGesture, type Gesture } from "../data/gestures";

export const RECENT_GESTURE_LIMIT = 20;
export const PREFERRED_GESTURE_CHANCE = 0.78;

const DAILY_KEY_PREFIX = "pausa.dailyGesture.v1";
const HISTORY_KEY_PREFIX = "pausa.gestureHistory.v1";
const LEGACY_OVERRIDE_KEY = "pausa.gestureOverride.v1";

interface StoredDailyGesture {
  date: string;
  gestureId: string;
  prefsKey?: string;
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

function randomChance(): number {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const buffer = new Uint32Array(1);
    cryptoObj.getRandomValues(buffer);
    return (buffer[0] ?? 0) / 0x1_0000_0000;
  }
  return Math.random();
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

function matchesPreferred(gesture: Gesture, preferred: GestureContextId[]): boolean {
  return preferred.some((contextId) => gestureHasContext(gesture, contextId));
}

function filterPool(gestures: Gesture[], excludeIds: string[], recent: Set<string>): Gesture[] {
  const excluded = new Set(excludeIds);
  return gestures.filter((gesture) => !excluded.has(gesture.id) && !recent.has(gesture.id));
}

function preferredGestures(preferred: GestureContextId[]): Gesture[] {
  if (preferred.length === 0) return [];
  return GESTURES.filter((gesture) => matchesPreferred(gesture, preferred));
}

function generalGestures(): Gesture[] {
  return GESTURES.filter((gesture) => isGeneralGesture(gesture));
}

function pickFromPools(pools: Gesture[][]): Gesture {
  for (const pool of pools) {
    if (pool.length > 0) {
      return pool[randomIndex(pool.length)] ?? GESTURES[0];
    }
  }
  return GESTURES[0];
}

function pickRandomGesture(
  userId: string | null,
  excludeIds: string[],
  preferred: GestureContextId[],
): Gesture {
  let history = loadHistory(userId);
  let recent = new Set(history);

  const preferredSource = preferredGestures(preferred);
  const generalSource = generalGestures();
  const usePreferences = preferred.length > 0 && preferredSource.length > 0;

  const buildPools = (recentIds: Set<string>): Gesture[][] => {
    const allFresh = filterPool(GESTURES, excludeIds, recentIds);
    if (!usePreferences) {
      return [allFresh, filterPool(GESTURES, excludeIds, new Set()), [...GESTURES]];
    }

    const preferredFresh = filterPool(preferredSource, excludeIds, recentIds);
    const generalFresh = filterPool(generalSource, excludeIds, recentIds);
    const preferInterest = randomChance() < PREFERRED_GESTURE_CHANCE;
    if (preferInterest) {
      return [preferredFresh, generalFresh, allFresh, preferredSource, [...GESTURES]];
    }
    return [generalFresh, preferredFresh, allFresh, generalSource, [...GESTURES]];
  };

  let pools = buildPools(recent);
  if (pools.every((pool) => pool.length === 0)) {
    history = excludeIds.filter((id) => Boolean(gestureById(id)));
    saveHistory(userId, history);
    recent = new Set(history);
    pools = buildPools(recent);
  }

  return pickFromPools(pools);
}

function saveDailyGesture(userId: string | null, date: string, gestureId: string, prefsKey: string): void {
  writeJSON(dailyKey(userId), { date, gestureId, prefsKey } satisfies StoredDailyGesture);
}

export function clearLegacyGestureOverride(): void {
  localStorage.removeItem(LEGACY_OVERRIDE_KEY);
}

export function loadOrCreateDailyGesture(
  userId: string | null,
  today: string,
  preferred: GestureContextId[] = [],
  prefsKey = "",
): Gesture {
  const stored = readJSON<StoredDailyGesture | null>(dailyKey(userId), null);
  if (stored && stored.date === today && typeof stored.gestureId === "string") {
    const existing = gestureById(stored.gestureId);
    const storedPrefs = typeof stored.prefsKey === "string" ? stored.prefsKey : "";
    if (existing && storedPrefs === prefsKey) return existing;
  }

  const gesture = pickRandomGesture(userId, [], preferred);
  saveDailyGesture(userId, today, gesture.id, prefsKey);
  rememberGesture(userId, gesture.id);
  return gesture;
}

export function replaceDailyGesture(
  userId: string | null,
  today: string,
  currentId: string,
  preferred: GestureContextId[] = [],
  prefsKey = "",
): Gesture {
  const gesture = pickRandomGesture(userId, [currentId], preferred);
  saveDailyGesture(userId, today, gesture.id, prefsKey);
  rememberGesture(userId, gesture.id);
  return gesture;
}

export function gestureDisplayContext(
  gesture: Gesture,
  preferred: GestureContextId[] = [],
): GestureContextId | null {
  const specific = gesture.contexts.filter((tag): tag is GestureContextId => tag !== "general");
  if (specific.length === 0) return null;
  const preferredMatch = preferred.find((id) => specific.includes(id));
  return preferredMatch ?? specific[0] ?? null;
}
