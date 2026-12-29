import { currentPushSubscription } from "./push";
import { getSessionUser, getSupabase } from "./supabase";

export interface EraseResult {
  ok: boolean;
  remoteDeleted: boolean;
  message: string;
}

function isPausaStorageKey(key: string): boolean {
  return key.startsWith("pausa.") || key.startsWith("sb-");
}

export function clearLocalPersonalData(): void {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key && isPausaStorageKey(key)) keys.push(key);
  }
  for (const key of keys) {
    localStorage.removeItem(key);
  }
}

async function unsubscribePush(): Promise<void> {
  try {
    const subscription = await currentPushSubscription();
    if (subscription) await subscription.unsubscribe();
  } catch {
    // El borrado local sigue adelante aunque el navegador no pueda cancelar el aviso.
  }
}

async function deleteRemoteRows(userId: string): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const tables = ["journal_entries", "breathing_pauses", "gesture_preferences", "push_subscriptions"] as const;
  for (const table of tables) {
    const { error } = await supabase.from(table).delete().eq("user_id", userId);
    if (error) {
      return error.message || `No se pudieron borrar los datos de ${table}.`;
    }
  }
  return null;
}

export async function erasePersonalData(userId: string | null): Promise<EraseResult> {
  let remoteDeleted = false;
  let resolvedUserId = userId;
  if (!resolvedUserId) {
    const { user } = await getSessionUser();
    resolvedUserId = user?.id ?? null;
  }

  if (resolvedUserId) {
    const remoteError = await deleteRemoteRows(resolvedUserId);
    if (remoteError) {
      return {
        ok: false,
        remoteDeleted: false,
        message:
          "No se pudieron borrar ahora los datos guardados en el servidor. Comprueba la conexión e inténtalo de nuevo. Tus datos de este dispositivo no se han tocado.",
      };
    }
    remoteDeleted = true;
  }

  await unsubscribePush();

  const supabase = getSupabase();
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Si no hay sesión, igual se limpia el almacenamiento local.
    }
  }

  clearLocalPersonalData();

  return {
    ok: true,
    remoteDeleted,
    message: remoteDeleted
      ? "Listo. Hemos borrado tu diario, tus momentos, tus intereses y los avisos de este dispositivo."
      : "Listo. Hemos borrado los datos de Pausa en este dispositivo.",
  };
}
