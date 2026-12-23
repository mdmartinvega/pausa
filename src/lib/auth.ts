export type AuthMode = "signin" | "signup" | "otp";
export type AuthNoticeKind = "info" | "success" | "error";

export interface AuthCallbackState {
  pending: boolean;
  error: string | null;
  tokenHash: string | null;
  otpType: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_TYPES = new Set(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);
const OTP_TOKEN_PATTERN = /^\d{6,8}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email);
}

export function normalizeOtpToken(value: string): string {
  return value.replace(/\D+/g, "");
}

export function isValidOtpToken(value: string): boolean {
  return OTP_TOKEN_PATTERN.test(normalizeOtpToken(value));
}

export function authRedirectTo(): string {
  return window.location.origin;
}

export function friendlyAuthError(error: { message?: string; code?: string } | string): string {
  const message = typeof error === "string" ? error : (error.message ?? "");
  const code = typeof error === "string" ? "" : (error.code ?? "");
  const text = `${code} ${message}`.toLowerCase();

  if (text.includes("failed to fetch") || text.includes("network") || text.includes("load failed")) {
    return "No se pudo conectar ahora. Comprueba tu conexión e inténtalo de nuevo. Tus datos siguen guardados en este dispositivo.";
  }
  if (
    text.includes("rate limit") ||
    text.includes("too many requests") ||
    text.includes("over_email_send_rate_limit") ||
    text.includes("over_request_rate_limit") ||
    text.includes("for security purposes") ||
    text.includes("only request this after")
  ) {
    return "Has pedido demasiados correos. Espera un minuto e inténtalo de nuevo.";
  }
  if (
    text.includes("invalid login") ||
    text.includes("invalid credentials") ||
    text.includes("invalid_credentials")
  ) {
    return "Correo o contraseña incorrectos.";
  }
  if (text.includes("already registered") || text.includes("already been registered") || text.includes("user_already_exists")) {
    return "Esa cuenta ya existe. Entra con tu contraseña o pide un código al correo.";
  }
  if (text.includes("email not confirmed") || text.includes("email_not_confirmed")) {
    return "Confirma tu correo antes de entrar. Revisa tu bandeja y la carpeta de spam.";
  }
  if (
    text.includes("unable to validate email") ||
    text.includes("invalid format") ||
    text.includes("email_address_invalid") ||
    text.includes("invalid email") ||
    text.includes("email address") && text.includes("invalid")
  ) {
    return "Ese correo no es válido. Revísalo e inténtalo de nuevo.";
  }
  if (text.includes("weak_password") || text.includes("at least 6") || text.includes("password should be")) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }
  if (text.includes("signup_disabled") || text.includes("signups not allowed")) {
    return "Ahora mismo no se pueden crear cuentas nuevas.";
  }
  if (text.includes("otp_disabled") || text.includes("magic link") && text.includes("disabled")) {
    return "El código al correo no está disponible ahora. Prueba a entrar con correo y contraseña.";
  }
  if (
    text.includes("otp_expired") ||
    text.includes("expired") ||
    text.includes("invalid token") ||
    text.includes("token has expired") ||
    text.includes("flow_state")
  ) {
    return "Ese enlace ya no vale. Pide uno nuevo e inténtalo otra vez.";
  }
  if (text.includes("redirect") && (text.includes("not allowed") || text.includes("invalid"))) {
    return "No se pudo volver a Pausa desde el correo. Inténtalo de nuevo en un momento.";
  }
  if (text.includes("password")) {
    return "Revisa la contraseña e inténtalo de nuevo.";
  }
  return "No se pudo completar el acceso. Inténtalo de nuevo en un momento.";
}

export function friendlyOtpError(error: { message?: string; code?: string } | string): string {
  const message = typeof error === "string" ? error : (error.message ?? "");
  const code = typeof error === "string" ? "" : (error.code ?? "");
  const text = `${code} ${message}`.toLowerCase();

  if (text.includes("failed to fetch") || text.includes("network") || text.includes("load failed")) {
    return "No se pudo conectar ahora. Comprueba tu conexión e inténtalo de nuevo. Tus datos siguen guardados en este dispositivo.";
  }
  if (
    text.includes("rate limit") ||
    text.includes("too many requests") ||
    text.includes("over_email_send_rate_limit") ||
    text.includes("over_request_rate_limit") ||
    text.includes("for security purposes") ||
    text.includes("only request this after")
  ) {
    return "Has pedido demasiados correos. Espera un minuto e inténtalo de nuevo.";
  }
  if ((text.includes("otp_expired") || text.includes("expired")) && !text.includes("invalid")) {
    return "Ese código ya caducó. Pide uno nuevo e inténtalo otra vez.";
  }
  if (
    text.includes("otp_disabled") ||
    (text.includes("otp") && text.includes("disabled")) ||
    (text.includes("magic link") && text.includes("disabled"))
  ) {
    return "El código al correo no está disponible ahora. Prueba a entrar con correo y contraseña.";
  }
  if (
    text.includes("invalid") ||
    text.includes("token") ||
    text.includes("otp") ||
    text.includes("credentials")
  ) {
    return "Ese código no es correcto o ya caducó. Revísalo o pide uno nuevo.";
  }
  return friendlyAuthError(error);
}

function readParam(search: URLSearchParams, hash: URLSearchParams, key: string): string | null {
  return search.get(key) || hash.get(key);
}

export function readAuthCallback(): AuthCallbackState {
  const url = new URL(window.location.href);
  const search = url.searchParams;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const errorDescription = readParam(search, hash, "error_description");
  const error = readParam(search, hash, "error") || readParam(search, hash, "error_code");
  const tokenHash = readParam(search, hash, "token_hash");
  const otpType = readParam(search, hash, "type");
  const pending = Boolean(
    search.get("code") ||
      hash.get("access_token") ||
      hash.get("refresh_token") ||
      tokenHash ||
      (otpType && OTP_TYPES.has(otpType)),
  );

  return {
    pending,
    error: errorDescription || error,
    tokenHash,
    otpType: otpType && OTP_TYPES.has(otpType) ? otpType : tokenHash ? "email" : null,
  };
}

export function clearAuthCallbackFromUrl(): void {
  const url = new URL(window.location.href);
  const keys = [
    "code",
    "error",
    "error_code",
    "error_description",
    "state",
    "type",
    "token_hash",
    "access_token",
    "refresh_token",
    "expires_in",
    "expires_at",
    "token_type",
    "provider_token",
    "provider_refresh_token",
  ];
  let changed = false;
  for (const key of keys) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  if (url.hash) {
    url.hash = "";
    changed = true;
  }
  if (!changed) return;
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState({}, document.title, next || "/");
}
