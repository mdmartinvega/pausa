import { sanitizeContextIds, type GestureContextId } from "../data/contexts";

const INTERESTS_KEY = "pausa.interests.v1";

export interface InterestPrefs {
  decided: boolean;
  contexts: GestureContextId[];
  updatedAt: string;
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

export function emptyInterestPrefs(): InterestPrefs {
  return { decided: false, contexts: [], updatedAt: "" };
}

export function loadInterestPrefs(): InterestPrefs {
  const raw = readJSON<Partial<InterestPrefs> | null>(INTERESTS_KEY, null);
  if (!raw || typeof raw !== "object") return emptyInterestPrefs();
  return {
    decided: raw.decided === true,
    contexts: sanitizeContextIds(raw.contexts),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
}

export function saveInterestPrefs(prefs: InterestPrefs): void {
  localStorage.setItem(
    INTERESTS_KEY,
    JSON.stringify({
      decided: prefs.decided,
      contexts: sanitizeContextIds(prefs.contexts),
      updatedAt: prefs.updatedAt,
    } satisfies InterestPrefs),
  );
}

export function interestsPrefKey(prefs: InterestPrefs): string {
  if (!prefs.decided || prefs.contexts.length === 0) return "";
  return [...prefs.contexts].sort().join(",");
}

function prefsTimestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function mergeInterestPrefs(local: InterestPrefs, remote: InterestPrefs): InterestPrefs {
  if (!remote.decided && !remote.updatedAt) return local;
  if (!local.decided && !local.updatedAt) return remote;
  // Comparar instantes, no cadenas: Supabase puede devolver +00:00 y el cliente usa Z.
  if (prefsTimestamp(remote.updatedAt) > prefsTimestamp(local.updatedAt)) return remote;
  return local;
}
