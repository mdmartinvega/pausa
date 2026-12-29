function envFlagEnabled(value: string | undefined): boolean {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}

/**
 * Interfaz de cuenta (entrar, crear cuenta, código al correo, cerrar sesión).
 * Déjala en false para ocultarla. Para volver a mostrarla:
 *   - cambia SHOW_ACCOUNT_UI a true, o
 *   - define VITE_SHOW_LOGIN=true
 */
const SHOW_ACCOUNT_UI_DEFAULT = false;
export const SHOW_ACCOUNT_UI = SHOW_ACCOUNT_UI_DEFAULT || envFlagEnabled(import.meta.env.VITE_SHOW_LOGIN);
