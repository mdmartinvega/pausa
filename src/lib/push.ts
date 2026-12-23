import { getSupabase } from "./supabase";

export type PushUiState =
  | "unsupported"
  | "missing-config"
  | "needs-session"
  | "needs-install"
  | "blocked"
  | "inactive"
  | "active";

function readPublicEnv(name: "VITE_VAPID_PUBLIC_KEY"): string {
  const value = import.meta.env[name];
  return typeof value === "string" ? value.trim() : "";
}

export function getVapidPublicKey(): string {
  return readPublicEnv("VITE_VAPID_PUBLIC_KEY");
}

export function isPushConfigured(): boolean {
  return getVapidPublicKey().length > 0;
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid";
  } catch {
    return "Europe/Madrid";
  }
}

export function isIosDevice(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isStandaloneDisplay(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll("-", "+").replaceAll("_", "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index);
  }
  return output;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker.ready;
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  const ready = await registration();
  if (!ready) return null;
  return ready.pushManager.getSubscription();
}

export async function resolvePushUiState(userId: string | null): Promise<PushUiState> {
  if (!isPushConfigured()) return "missing-config";
  if (!pushSupported()) return "unsupported";
  if (isIosDevice() && !isStandaloneDisplay()) return "needs-install";
  if (!userId) return "needs-session";
  if (Notification.permission === "denied") return "blocked";
  const subscription = await currentPushSubscription();
  return subscription ? "active" : "inactive";
}

function subscriptionKeys(subscription: PushSubscription): { endpoint: string; p256dh: string; auth: string } | null {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) return null;
  return { endpoint: json.endpoint, p256dh, auth };
}

export async function enablePush(userId: string): Promise<PushUiState> {
  const state = await resolvePushUiState(userId);
  if (state !== "inactive" && state !== "active") return state;

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return permission === "denied" ? "blocked" : "inactive";
  }

  const ready = await registration();
  const vapid = getVapidPublicKey();
  if (!ready || !vapid) return "missing-config";

  const subscription =
    (await ready.pushManager.getSubscription()) ??
    (await ready.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid) as BufferSource,
    }));

  const keys = subscriptionKeys(subscription);
  const supabase = getSupabase();
  if (!keys || !supabase) {
    throw new Error("No se pudo guardar el aviso push.");
  }

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint: keys.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      timezone: deviceTimeZone(),
    },
    { onConflict: "user_id,endpoint" },
  );
  if (error) throw error;
  return "active";
}

export async function disablePush(userId: string): Promise<PushUiState> {
  const subscription = await currentPushSubscription();
  const supabase = getSupabase();
  if (subscription && supabase) {
    await supabase.from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", subscription.endpoint);
    await subscription.unsubscribe();
  }
  return resolvePushUiState(userId);
}

export async function showTestPushNotification(): Promise<void> {
  const ready = await registration();
  if (!ready) throw new Error("El service worker no está listo.");
  await ready.showNotification("Pausa · prueba", {
    body: "Así se verá el aviso cuando llegue tu momento de respirar.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: "/?respirar=1" },
  });
}
