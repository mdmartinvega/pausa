import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";

export const config = {
  runtime: "nodejs",
};

interface PauseRow {
  id: string;
  user_id: string;
  time_hhmm: string;
  label: string;
  enabled: boolean;
  last_notified_date: string | null;
}

interface SubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  timezone: string;
}

interface VercelRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function readEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function headerValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function authorized(req: VercelRequest, secret: string): boolean {
  const header = headerValue(req.headers.authorization);
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const cronHeader = headerValue(req.headers["x-cron-secret"]).trim();
  return Boolean(secret) && (bearer === secret || cronHeader === secret);
}

function zonedParts(timeZone: string, date = new Date()): { date: string; hhmm: string; previousHhmm: string } {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : "Europe/Madrid";
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  const hhmm = `${parts.hour}:${parts.minute}`;
  const previous = new Date(date.getTime() - 60_000);
  const previousParts = Object.fromEntries(formatter.formatToParts(previous).map((part) => [part.type, part.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hhmm,
    previousHhmm: `${previousParts.hour}:${previousParts.minute}`,
  };
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function pauseMatchesNow(pause: PauseRow, parts: { date: string; hhmm: string; previousHhmm: string }): boolean {
  if (pause.last_notified_date === parts.date) return false;
  return pause.time_hhmm === parts.hhmm || pause.time_hhmm === parts.previousHhmm;
}

async function loadDueWork(supabase: SupabaseClient): Promise<{
  pauses: PauseRow[];
  subscriptions: SubscriptionRow[];
}> {
  const [{ data: pauses, error: pauseError }, { data: subscriptions, error: subscriptionError }] = await Promise.all([
    supabase.from("breathing_pauses").select("id, user_id, time_hhmm, label, enabled, last_notified_date").eq("enabled", true),
    supabase.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth, timezone"),
  ]);
  if (pauseError) throw pauseError;
  if (subscriptionError) throw subscriptionError;
  return {
    pauses: (pauses ?? []) as PauseRow[],
    subscriptions: (subscriptions ?? []) as SubscriptionRow[],
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET" && req.method !== "POST") {
    res.status(405).json({ error: "Método no permitido." });
    return;
  }

  const cronSecret = readEnv("CRON_SECRET");
  if (!authorized(req, cronSecret)) {
    res.status(401).json({ error: "No autorizado." });
    return;
  }

  const supabaseUrl = readEnv("SUPABASE_URL", "VITE_SUPABASE_URL");
  const serviceKey = readEnv("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY");
  const vapidPublic = readEnv("VAPID_PUBLIC_KEY", "VITE_VAPID_PUBLIC_KEY");
  const vapidPrivate = readEnv("VAPID_PRIVATE_KEY");
  const vapidSubject = readEnv("VAPID_SUBJECT") || "mailto:pausa@localhost";

  if (!supabaseUrl || !serviceKey || !vapidPublic || !vapidPrivate) {
    res.status(500).json({ error: "Faltan variables de servidor para enviar los avisos." });
    return;
  }

  setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { pauses, subscriptions } = await loadDueWork(supabase);
    const subscriptionsByUser = new Map<string, SubscriptionRow[]>();
    for (const subscription of subscriptions) {
      const list = subscriptionsByUser.get(subscription.user_id) ?? [];
      list.push(subscription);
      subscriptionsByUser.set(subscription.user_id, list);
    }

    let sent = 0;
    let removed = 0;
    const notifiedPauseIds: string[] = [];
    const notifiedDates = new Map<string, string>();

    for (const pause of pauses) {
      const userSubscriptions = subscriptionsByUser.get(pause.user_id) ?? [];
      if (userSubscriptions.length === 0) continue;

      let matchedDate: string | null = null;
      let delivered = false;
      for (const subscription of userSubscriptions) {
        const parts = zonedParts(subscription.timezone);
        if (!pauseMatchesNow(pause, parts)) continue;
        matchedDate = parts.date;

        try {
          await sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            JSON.stringify({
              title: `Pausa · ${pause.label}`,
              body: "Suelta el móvil y respira un minuto.",
              url: "/?respirar=1",
            }),
          );
          sent += 1;
          delivered = true;
        } catch (error) {
          const statusCode = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
          if (statusCode === 404 || statusCode === 410) {
            await supabase.from("push_subscriptions").delete().eq("id", subscription.id);
            removed += 1;
          }
        }
      }

      if (!delivered) matchedDate = null;

      if (matchedDate) {
        notifiedPauseIds.push(pause.id);
        notifiedDates.set(pause.id, matchedDate);
      }
    }

    for (const pauseId of notifiedPauseIds) {
      const date = notifiedDates.get(pauseId);
      if (!date) continue;
      await supabase.from("breathing_pauses").update({ last_notified_date: date }).eq("id", pauseId);
    }

    res.status(200).json({ ok: true, sent, removed, pauses: notifiedPauseIds.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudieron enviar los avisos.";
    res.status(500).json({ error: message });
  }
}
