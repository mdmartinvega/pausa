import { getSupabase } from "./supabase";

export type PushUiState =
  | "unsupported"
  | "missing-config"
  | "needs-session"
  | "needs-install"
  | "blocked"
  | "inactive"
  | "active";

const SERVICE_WORKER_READY_MS = 12000;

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
    window.matchMedia("(display-mode: fullscreen)").matches ||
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

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "";
}

function errorName(error: unknown): string {
  if (typeof error === "object" && error && "name" in error && typeof error.name === "string") {
    return error.name;
  }
  return "";
}

export function friendlyPushError(error: unknown): string {
  const message = errorText(error);
  const name = errorName(error);
  const text = `${name} ${message}`.toLowerCase();

  if (text.includes("notallowed") || text.includes("permission") || text.includes("denied")) {
    return "No se concedió el permiso de avisos. Actívalo en Ajustes del iPhone o del navegador e inténtalo de nuevo.";
  }
  if (text.includes("service worker") || text.includes("no active worker") || text.includes("subscription failed")) {
    return "Pausa todavía no está lista para recibir avisos. Cierra la app, ábrela otra vez desde la pantalla de inicio e inténtalo de nuevo.";
  }
  if (
    text.includes("applicationserverkey") ||
    text.includes("invalidaccess") ||
    text.includes("vapid") ||
    text.includes("p256dh")
  ) {
    return `No se pudo crear la suscripción de avisos. ${message || "La clave de notificaciones no es válida."}`;
  }
  if (
    text.includes("jwt") ||
    text.includes("not authenticated") ||
    text.includes("row-level security") ||
    text.includes("42501") ||
    text.includes("permission denied")
  ) {
    return "No se pudo guardar el aviso en el servidor. Recarga Pausa e inténtalo de nuevo.";
  }
  if (text.includes("failed to fetch") || text.includes("network") || text.includes("load failed")) {
    return "No se pudo guardar el aviso porque no hay conexión. Comprueba internet e inténtalo de nuevo.";
  }
  if (message) {
    return `No se pudo activar el aviso: ${message}`;
  }
  return "No se pudo activar el aviso. Inténtalo de nuevo.";
}

async function ensureServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Este navegador no admite el service worker necesario para los avisos.");
  }

  const existing = await navigator.serviceWorker.getRegistration();
  if (!existing) {
    await navigator.serviceWorker.register("/sw.js");
  }

  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => {
      window.setTimeout(() => {
        reject(new Error("El service worker no llegó a estar listo."));
      }, SERVICE_WORKER_READY_MS);
    }),
  ]);
  return ready;
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    const ready = await ensureServiceWorkerRegistration();
    return ready.pushManager.getSubscription();
  } catch (error) {
    console.error("No se pudo leer la suscripción push actual.", error);
    return null;
  }
}

export async function resolvePushUiState(userId: string | null): Promise<PushUiState> {
  if (!isPushConfigured()) return "missing-config";
  if (isIosDevice() && !isStandaloneDisplay()) return "needs-install";
  if (!pushSupported()) return "unsupported";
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

async function savePushSubscription(userId: string, subscription: PushSubscription): Promise<void> {
  const keys = subscriptionKeys(subscription);
  const supabase = getSupabase();
  if (!keys) {
    throw new Error("El navegador no devolvió las claves de la suscripción push.");
  }
  if (!supabase) {
    throw new Error("Supabase no está configurado, así que no se puede guardar el aviso.");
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
  if (error) {
    throw new Error(error.message || "No se pudo guardar la suscripción push.");
  }
}

export function requestPushPermissionFromGesture(): Promise<NotificationPermission> {
  if (!("Notification" in window)) {
    return Promise.reject(new Error("Este navegador no puede pedir permiso de avisos."));
  }
  return Notification.requestPermission();
}

export async function enablePush(userId: string, permission: NotificationPermission): Promise<PushUiState> {
  if (isIosDevice() && !isStandaloneDisplay()) return "needs-install";
  if (!pushSupported()) return "unsupported";
  if (!isPushConfigured()) return "missing-config";
  if (!userId) return "needs-session";

  if (permission === "denied") return "blocked";
  if (permission !== "granted") {
    throw new Error("No se concedió el permiso de avisos. Si no viste el diálogo, abre Pausa desde la pantalla de inicio e inténtalo otra vez.");
  }

  const vapid = getVapidPublicKey();
  if (!vapid) return "missing-config";

  const ready = await ensureServiceWorkerRegistration();
  const applicationServerKey = urlBase64ToUint8Array(vapid);
  const subscription =
    (await ready.pushManager.getSubscription()) ??
    (await ready.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey as BufferSource,
    }));

  await savePushSubscription(userId, subscription);
  return "active";
}

export async function resyncPushSubscription(userId: string): Promise<string | null> {
  try {
    if (!userId || !isPushConfigured() || !pushSupported()) return null;
    if (isIosDevice() && !isStandaloneDisplay()) return null;
    if (!("Notification" in window) || Notification.permission !== "granted") return null;
    const subscription = await currentPushSubscription();
    if (!subscription) return null;
    await savePushSubscription(userId, subscription);
    return null;
  } catch (error) {
    console.error("No se pudo volver a guardar la suscripción push en el servidor.", error);
    return friendlyPushError(error);
  }
}

export async function disablePush(userId: string): Promise<PushUiState> {
  const subscription = await currentPushSubscription();
  const supabase = getSupabase();
  if (subscription && supabase) {
    const { error } = await supabase
      .from("push_subscriptions")
      .delete()
      .eq("user_id", userId)
      .eq("endpoint", subscription.endpoint);
    if (error) {
      throw new Error(error.message || "No se pudo borrar la suscripción push del servidor.");
    }
    await subscription.unsubscribe();
  } else if (subscription) {
    await subscription.unsubscribe();
  }
  return resolvePushUiState(userId);
}

export async function showTestPushNotification(): Promise<void> {
  const ready = await ensureServiceWorkerRegistration();
  await ready.showNotification("Pausa · prueba", {
    body: "Así se verá el aviso cuando llegue tu momento de respirar.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: "/?respirar=1" },
  });
}
