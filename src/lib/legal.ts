/**
 * Datos del titular. Cámbialos aquí si hay que actualizar el aviso legal
 * o la política de privacidad.
 */
export const LEGAL_OWNER_NAME = "Loli Martin Vega";
export const LEGAL_OWNER_EMAIL = "mdmartinvega@gmail.com";
export const LEGAL_UPDATED_AT = "29 de diciembre de 2026";

export const PRIVACY_PATH = "/privacidad";
export const LEGAL_NOTICE_PATH = "/aviso-legal";

export type AppRoute = "home" | "privacy" | "legal";

export function normalizePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

export function routeFromPath(pathname: string): AppRoute {
  const path = normalizePath(pathname);
  if (path === PRIVACY_PATH) return "privacy";
  if (path === LEGAL_NOTICE_PATH) return "legal";
  return "home";
}

export function titleForRoute(route: AppRoute): string {
  if (route === "privacy") return "Privacidad · Pausa";
  if (route === "legal") return "Aviso legal · Pausa";
  return "Pausa";
}

export function mailtoOwner(): string {
  return `mailto:${LEGAL_OWNER_EMAIL}`;
}
