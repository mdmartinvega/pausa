import { clearInstallDismissed, dismissInstall, isInstallDismissed } from "./storage";

const IN_APP_SESSION_KEY = "pausa.inAppInstallHidden.v1";
const INSTALLED_TRACK_KEY = "pausa.appInstalledTracked.v1";
const CANONICAL_ORIGIN = "https://toma-una-pausa.vercel.app";

export type InAppBrowserId =
  | "instagram"
  | "facebook"
  | "tiktok"
  | "linkedin"
  | "snapchat"
  | "pinterest"
  | "twitter"
  | "line"
  | "gmail"
  | "whatsapp"
  | "android_webview";

export type InstallHelpContext =
  | InAppBrowserId
  | "ios_safari"
  | "ios_chrome"
  | "ios_firefox"
  | "ios_otro"
  | "android"
  | "escritorio";

export interface InstallHelpEnv {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  standalone: boolean;
}

const IN_APP_LABEL: Record<InAppBrowserId, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  snapchat: "Snapchat",
  pinterest: "Pinterest",
  twitter: "X",
  line: "Line",
  gmail: "Gmail",
  whatsapp: "WhatsApp",
  android_webview: "esta app",
};

export function readInstallHelpEnv(): InstallHelpEnv {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: isStandaloneDisplay(),
  };
}

export function isStandaloneDisplay(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function isIosDevice(
  ua = navigator.userAgent,
  platform = navigator.platform,
  maxTouchPoints = navigator.maxTouchPoints,
): boolean {
  return /iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && maxTouchPoints > 1);
}

export function isAndroidDevice(ua = navigator.userAgent): boolean {
  return /Android/i.test(ua);
}

export function isIosSafari(
  ua = navigator.userAgent,
  platform = navigator.platform,
  maxTouchPoints = navigator.maxTouchPoints,
): boolean {
  if (!isIosDevice(ua, platform, maxTouchPoints)) return false;
  if (!/WebKit/.test(ua)) return false;
  return !/CriOS|FxiOS|EdgiOS|OPiOS|Instagram|FBAN|FBAV|musical_ly|BytedanceWebview/i.test(ua);
}

export function detectInAppBrowser(ua = navigator.userAgent): InAppBrowserId | null {
  if (/Instagram/i.test(ua)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger/i.test(ua)) return "facebook";
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return "tiktok";
  if (/LinkedInApp/i.test(ua)) return "linkedin";
  if (/Snapchat/i.test(ua)) return "snapchat";
  if (/Pinterest/i.test(ua)) return "pinterest";
  if (/Twitter/i.test(ua)) return "twitter";
  if (/\bLine\//i.test(ua)) return "line";
  if (/WhatsApp/i.test(ua)) return "whatsapp";
  if (isIosDevice(ua) && (/Gmail/i.test(ua) || /\bGSA\//i.test(ua))) return "gmail";
  if (/Android/i.test(ua) && /; wv\)/.test(ua)) return "android_webview";
  return null;
}

export function inAppBrowserLabel(id: InAppBrowserId): string {
  return IN_APP_LABEL[id];
}

export function installHelpContext(env = readInstallHelpEnv()): InstallHelpContext {
  const inApp = detectInAppBrowser(env.userAgent);
  if (inApp) return inApp;
  if (isIosSafari(env.userAgent, env.platform, env.maxTouchPoints)) return "ios_safari";
  if (isIosDevice(env.userAgent, env.platform, env.maxTouchPoints)) {
    if (/CriOS/i.test(env.userAgent)) return "ios_chrome";
    if (/FxiOS/i.test(env.userAgent)) return "ios_firefox";
    return "ios_otro";
  }
  if (isAndroidDevice(env.userAgent)) return "android";
  return "escritorio";
}

export function preferredSystemBrowser(env = readInstallHelpEnv()): "Safari" | "Chrome" | "el navegador" {
  if (isIosDevice(env.userAgent, env.platform, env.maxTouchPoints)) return "Safari";
  if (isAndroidDevice(env.userAgent)) return "Chrome";
  return "el navegador";
}

export function installShareUrl(search = typeof window === "undefined" ? "" : window.location.search): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const source = params.get("utm_source")?.trim();
  if (!source) return CANONICAL_ORIGIN;
  return `${CANONICAL_ORIGIN}?utm_source=${encodeURIComponent(source)}`;
}

export function chromeIntentUrl(shareUrl = installShareUrl()): string {
  const withoutScheme = shareUrl.replace(/^https:\/\//, "");
  return `intent://${withoutScheme}#Intent;scheme=https;package=com.android.chrome;end`;
}

export function isInstallGuideDismissed(): boolean {
  try {
    return isInstallDismissed();
  } catch {
    return false;
  }
}

export function dismissInstallGuide(): void {
  try {
    dismissInstall();
  } catch {
    // Si no hay almacenamiento, el aviso se podrá cerrar igual en esta visita.
  }
}

export function isInAppHelpHiddenThisVisit(): boolean {
  try {
    return sessionStorage.getItem(IN_APP_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function hideInAppHelpThisVisit(): void {
  try {
    sessionStorage.setItem(IN_APP_SESSION_KEY, "1");
  } catch {
    // El aviso se oculta en memoria aunque no se pueda guardar la sesión.
  }
}

export function revealInstallGuide(): void {
  try {
    sessionStorage.removeItem(IN_APP_SESSION_KEY);
    clearInstallDismissed();
  } catch {
    // Si no hay almacenamiento, basta con volver a mostrar la guía en esta visita.
  }
}

export function shouldShowInstallHelp(options: {
  env?: InstallHelpEnv;
  hasInstallPrompt: boolean;
  force?: boolean;
}): boolean {
  const env = options.env ?? readInstallHelpEnv();
  if (env.standalone) return false;
  if (options.force) return true;
  if (detectInAppBrowser(env.userAgent)) return !isInAppHelpHiddenThisVisit();
  if (isInstallGuideDismissed()) return false;
  if (isIosDevice(env.userAgent, env.platform, env.maxTouchPoints)) return true;
  if (isAndroidDevice(env.userAgent)) return true;
  return options.hasInstallPrompt;
}

export function shouldTrackAppInstalled(): boolean {
  try {
    return localStorage.getItem(INSTALLED_TRACK_KEY) !== "1";
  } catch {
    return true;
  }
}

export function markAppInstalledTracked(): void {
  try {
    localStorage.setItem(INSTALLED_TRACK_KEY, "1");
  } catch {
    // El evento ya se envió en esta visita.
  }
}

export async function copyInstallShareUrl(url = installShareUrl()): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Algunos navegadores integrados bloquean el portapapeles; se prueba el método antiguo.
  }

  try {
    const field = document.createElement("textarea");
    field.value = url;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "-9999px";
    document.body.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    return copied;
  } catch {
    return false;
  }
}

function drawingPhoneChrome(kind: "dots" | "share" | "android-menu"): string {
  if (kind === "share") {
    return `
      <svg class="install-drawing" viewBox="0 0 120 88" aria-hidden="true">
        <rect x="28" y="8" width="64" height="72" rx="12" fill="#fff" stroke="#c4a882" stroke-width="2"/>
        <rect x="40" y="18" width="40" height="8" rx="4" fill="#efe4d4"/>
        <rect x="46" y="50" width="28" height="20" rx="4" fill="#f6e4dc" stroke="#b85c42" stroke-width="2"/>
        <path d="M60 46 v16 M54 52 l6-6 6 6" fill="none" stroke="#b85c42" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;
  }
  if (kind === "android-menu") {
    return `
      <svg class="install-drawing" viewBox="0 0 120 88" aria-hidden="true">
        <rect x="28" y="8" width="64" height="72" rx="12" fill="#fff" stroke="#c4a882" stroke-width="2"/>
        <rect x="36" y="16" width="48" height="12" rx="6" fill="#efe4d4"/>
        <circle cx="76" cy="22" r="2.1" fill="#b85c42"/>
        <circle cx="76" cy="28.5" r="2.1" fill="#b85c42"/>
        <circle cx="76" cy="35" r="2.1" fill="#b85c42"/>
        <rect x="40" y="46" width="40" height="22" rx="6" fill="#f6e4dc"/>
      </svg>
    `;
  }
  return `
    <svg class="install-drawing" viewBox="0 0 120 88" aria-hidden="true">
      <rect x="28" y="8" width="64" height="72" rx="12" fill="#fff" stroke="#c4a882" stroke-width="2"/>
      <rect x="36" y="16" width="48" height="12" rx="6" fill="#efe4d4"/>
      <circle cx="70" cy="22" r="2.2" fill="#b85c42"/>
      <circle cx="76.5" cy="22" r="2.2" fill="#b85c42"/>
      <circle cx="83" cy="22" r="2.2" fill="#b85c42"/>
      <rect x="40" y="42" width="40" height="26" rx="6" fill="#f6e4dc"/>
    </svg>
  `;
}

function drawingMenuChoice(label: string): string {
  return `
    <svg class="install-drawing" viewBox="0 0 120 88" aria-hidden="true">
      <rect x="18" y="10" width="84" height="68" rx="12" fill="#fff" stroke="#c4a882" stroke-width="2"/>
      <rect x="28" y="22" width="64" height="12" rx="6" fill="#efe4d4"/>
      <rect x="28" y="42" width="64" height="22" rx="8" fill="#f6e4dc" stroke="#b85c42" stroke-width="1.6"/>
      <text x="60" y="57" text-anchor="middle" font-size="8" fill="#8f4330" font-family="Inter, sans-serif">${label}</text>
    </svg>
  `;
}

function drawingHomeIcon(): string {
  return `
    <svg class="install-drawing" viewBox="0 0 120 88" aria-hidden="true">
      <rect x="28" y="8" width="64" height="72" rx="12" fill="#fff" stroke="#c4a882" stroke-width="2"/>
      <rect x="46" y="28" width="28" height="28" rx="8" fill="#dfe6d6" stroke="#6d7c62" stroke-width="2"/>
      <circle cx="60" cy="40" r="5" fill="#b85c42"/>
      <path d="M50 64 h20" stroke="#c4a882" stroke-width="3" stroke-linecap="round"/>
    </svg>
  `;
}

function stepItem(drawing: string, text: string): string {
  return `
    <li class="install-step">
      ${drawing}
      <p>${text}</p>
    </li>
  `;
}

function inAppSteps(env: InstallHelpEnv, app: InAppBrowserId): string {
  const ios = isIosDevice(env.userAgent, env.platform, env.maxTouchPoints);
  const browser = preferredSystemBrowser(env);
  const openLabel = ios ? "Safari" : "Chrome";
  const menuHint = ios ? "los tres puntos ⋯" : "el menú ⋮";
  const second =
    app === "instagram" || app === "facebook"
      ? ios
        ? "Elige «Abrir en el navegador externo» o «Abrir en Safari»."
        : "Elige «Abrir en Chrome» o «Abrir en el navegador»."
      : `Elige abrir en ${browser === "el navegador" ? "el navegador" : browser} o en el navegador externo.`;

  return `
    <ol class="install-steps">
      ${stepItem(drawingPhoneChrome(ios ? "dots" : "android-menu"), `Toca ${menuHint} arriba a la derecha.`)}
      ${stepItem(drawingMenuChoice(openLabel), second)}
    </ol>
  `;
}

function iosInstallSteps(kind: "safari" | "other"): string {
  const first =
    kind === "safari"
      ? "Toca Compartir: el cuadrado con la flecha hacia arriba."
      : "Toca Compartir. En iOS 16.4 o posterior también aparece en Chrome o Firefox.";
  return `
    <ol class="install-steps">
      ${stepItem(drawingPhoneChrome("share"), first)}
      ${stepItem(drawingMenuChoice("Añadir"), "Elige «Añadir a pantalla de inicio» y luego «Añadir».")}
    </ol>
    <div class="install-step">
      ${drawingHomeIcon()}
      <p>Después ábrela desde el icono de Pausa, no desde el navegador.</p>
    </div>
    ${
      kind === "other"
        ? "<p>Si no ves esa opción, abre esta página en Safari y sigue los mismos pasos.</p>"
        : ""
    }
  `;
}

function androidManualSteps(): string {
  return `
    <ol class="install-steps">
      ${stepItem(drawingPhoneChrome("android-menu"), "Toca el menú ⋮ de Chrome, arriba a la derecha.")}
      ${stepItem(drawingMenuChoice("Instalar"), "Elige «Instalar aplicación» o «Añadir a pantalla de inicio».")}
    </ol>
  `;
}

export function renderInstallHelp(options: {
  hasInstallPrompt: boolean;
  copiedLink: boolean;
  copyFailed?: boolean;
  env?: InstallHelpEnv;
}): string {
  const env = options.env ?? readInstallHelpEnv();
  const inApp = detectInAppBrowser(env.userAgent);
  const copyLabel = options.copiedLink ? "Enlace copiado" : "Copiar enlace";
  const shareUrl = installShareUrl();
  const closeButton = `<button class="icon-btn" data-action="dismiss-install" aria-label="Cerrar aviso de instalación">×</button>`;

  if (inApp) {
    const browser = preferredSystemBrowser(env);
    const appName = inAppBrowserLabel(inApp);
    const android = isAndroidDevice(env.userAgent);
    return `
      <aside class="install install-help in-app" id="guia-instalacion" role="dialog" aria-label="Abrir Pausa en el navegador">
        <div class="install-head">
          <strong>Para instalar Pausa y recibir avisos, ábrela en ${browser === "el navegador" ? "el navegador" : browser}</strong>
          ${closeButton}
        </div>
        <p>Ahora mismo la estás viendo dentro de ${appName}. Ahí no se puede añadir a la pantalla de inicio ni recibir avisos. En dos pasos la abres fuera:</p>
        ${inAppSteps(env, inApp)}
        <div class="install-actions">
          ${
            android
              ? `<a class="primary" data-action="open-chrome" href="${chromeIntentUrl()}">Abrir en Chrome</a>`
              : ""
          }
          <button class="ghost" data-action="copy-install-link">${copyLabel}</button>
        </div>
        <p class="install-note">${
          options.copyFailed
            ? `No se pudo copiar solo. Mantén pulsado este enlace y cópialo: ${shareUrl}`
            : `Si no ves esa opción, copia el enlace y pégalo en ${browser === "el navegador" ? "Safari o Chrome" : browser}.`
        }</p>
      </aside>
    `;
  }

  if (isIosSafari(env.userAgent, env.platform, env.maxTouchPoints)) {
    return `
      <aside class="install install-help" id="guia-instalacion" role="dialog" aria-label="Instalar Pausa en iPhone">
        <div class="install-head">
          <strong>Añade Pausa a tu pantalla de inicio</strong>
          ${closeButton}
        </div>
        <p>Así la tendrás a mano, como una app, y podrás recibir avisos de tus pausas.</p>
        ${iosInstallSteps("safari")}
      </aside>
    `;
  }

  if (isIosDevice(env.userAgent, env.platform, env.maxTouchPoints)) {
    return `
      <aside class="install install-help" id="guia-instalacion" role="dialog" aria-label="Instalar Pausa en iPhone">
        <div class="install-head">
          <strong>Añade Pausa a tu pantalla de inicio</strong>
          ${closeButton}
        </div>
        <p>En iPhone, los avisos funcionan cuando Pausa está en la pantalla de inicio.</p>
        ${iosInstallSteps("other")}
      </aside>
    `;
  }

  if (options.hasInstallPrompt) {
    return `
      <aside class="install install-help" id="guia-instalacion" role="dialog" aria-label="Instalar Pausa">
        <div class="install-head">
          <strong>Instala Pausa en tu móvil</strong>
          ${closeButton}
        </div>
        <p>Ábrela como una app, a pantalla completa, sin la barra del navegador. Así también podrás recibir avisos.</p>
        <button class="primary" data-action="install-app">Instalar Pausa</button>
      </aside>
    `;
  }

  if (isAndroidDevice(env.userAgent)) {
    return `
      <aside class="install install-help" id="guia-instalacion" role="dialog" aria-label="Instalar Pausa en Android">
        <div class="install-head">
          <strong>Instala Pausa en tu móvil</strong>
          ${closeButton}
        </div>
        <p>Ábrela como una app, a pantalla completa. Si Chrome no te ofrece el botón, puedes hacerlo así:</p>
        ${androidManualSteps()}
      </aside>
    `;
  }

  return "";
}
