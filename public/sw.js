const CACHE = "pausa-shell-v8";
const PRECACHE = [
  "/",
  "/index.html",
  "/privacidad",
  "/aviso-legal",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/favicon.png",
  "/favicon-32.png",
  "/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-192-maskable.png",
  "/icons/icon-512-maskable.png",
  "/fonts/NotoSerif-Regular.ttf",
  "/fonts/NotoSerif-Italic.ttf",
  "/fonts/NotoSerif-Bold.ttf",
  "/fonts/Inter-Regular.ttf",
  "/fonts/Inter-SemiBold.ttf",
  "/fonts/Inter-Bold.ttf",
];

function isAppShellNavigation(request, url) {
  if (request.mode !== "navigate") return false;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  return path === "/" || path === "/index.html" || path === "/privacidad" || path === "/aviso-legal";
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/_vercel/insights")) return;

  if (isAppShellNavigation(request, url)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const contentType = response.headers.get("content-type") || "";
          if (response.ok && contentType.includes("text/html")) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put("/index.html", copy));
          }
          return response;
        })
        .catch(() => caches.match("/index.html").then((cached) => cached || caches.match("/"))),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(request)));
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetched = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetched;
    }),
  );
});

function readPushPayload(event) {
  if (!event.data) {
    return {
      title: "Pausa",
      body: "Suelta el móvil y respira un minuto.",
      url: "/?respirar=1",
    };
  }
  try {
    return event.data.json();
  } catch {
    return {
      title: "Pausa",
      body: event.data.text() || "Suelta el móvil y respira un minuto.",
      url: "/?respirar=1",
    };
  }
}

self.addEventListener("push", (event) => {
  const payload = readPushPayload(event);
  const title = payload.title || "Pausa";
  const body = payload.body || "Suelta el móvil y respira un minuto.";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: payload.url || "/?respirar=1" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/?respirar=1";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.postMessage({ type: "pausa-respirar" });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
