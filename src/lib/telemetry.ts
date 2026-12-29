import { getSessionUser, getSupabase } from "./supabase";

const USER_WAIT_MS = 4000;
const MAX_PROP_KEYS = 8;
const MAX_PROP_KEY = 32;
const MAX_PROP_VALUE = 80;

export type TelemetryProps = Record<string, string | number | boolean>;

export function clipText(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function sanitizeToken(value: string | null | undefined, max: number): string | null {
  if (!value) return null;
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max);
  return cleaned || null;
}

export function sanitizeEventName(value: string): string | null {
  const cleaned = value.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeProps(input?: Record<string, unknown> | null): TelemetryProps {
  if (!input) return {};
  const props: TelemetryProps = {};
  for (const [rawKey, rawValue] of Object.entries(input)) {
    if (Object.keys(props).length >= MAX_PROP_KEYS) break;
    const key = rawKey.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]*$/.test(key) || key.length > MAX_PROP_KEY) continue;
    if (typeof rawValue === "boolean") {
      props[key] = rawValue;
      continue;
    }
    if (typeof rawValue === "number" && Number.isFinite(rawValue)) {
      props[key] = rawValue;
      continue;
    }
    if (typeof rawValue === "string") {
      props[key] = clipText(rawValue, MAX_PROP_VALUE);
    }
  }
  return props;
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function referrerDomain(referrer = typeof document === "undefined" ? "" : document.referrer): string | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    const host = url.hostname.trim().toLowerCase();
    if (!host) return null;
    if (typeof window !== "undefined" && host === window.location.hostname.toLowerCase()) return null;
    return clipText(host, 253);
  } catch {
    return null;
  }
}

async function waitForUserId(): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const current = await getSessionUser();
  if (current.user?.id) return current.user.id;

  return await new Promise((resolve) => {
    let settled = false;
    const finish = (userId: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      subscription.data.subscription.unsubscribe();
      resolve(userId);
    };

    const timer = window.setTimeout(() => finish(null), USER_WAIT_MS);
    const subscription = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user?.id) finish(session.user.id);
    });

    void getSessionUser().then(({ user }) => {
      if (user?.id) finish(user.id);
    });
  });
}

export async function insertTelemetryRow(
  table: "visit_arrivals" | "usage_events",
  row: Record<string, unknown>,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;

  try {
    const userId = await waitForUserId();
    const payload = userId ? { ...row, user_id: userId } : row;
    const { error } = await supabase.from(table).insert(payload);
    if (error) {
      console.error(`No se pudo guardar el registro de ${table}.`, error);
    }
  } catch (error) {
    console.error(`No se pudo guardar el registro de ${table}.`, error);
  }
}
