export function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

export function isIOS() {
  const ua = window.navigator.userAgent || "";
  const iOS = /iphone|ipad|ipod/i.test(ua);
  const iPadOS = window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1;
  return iOS || iPadOS;
}

export function isIOSSafari() {
  if (!isIOS()) return false;
  const ua = window.navigator.userAgent || "";
  return /safari/i.test(ua) && !/crios|fxios|edgios|optios/i.test(ua);
}

export function isMobileInstallContext() {
  const ua = window.navigator.userAgent || "";
  const narrow = window.matchMedia("(max-width: 820px)").matches;
  return isIOS() || /android/i.test(ua) || narrow;
}

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* el modo local sigue funcionando aunque el SW no se registre */
    });
  });
}
