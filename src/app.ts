import { FEELING_CHIPS, GESTURES, type Gesture } from "./data/gestures";
import { playBreathCue, playSoftChime, unlockAudio } from "./lib/audio";
import { formatHeaderDate, formatJournalDate, hashString, localHHMM, localISODate } from "./lib/dates";
import { createId } from "./lib/ids";
import {
  dismissInstall,
  hasMigrated,
  isInstallDismissed,
  isSoundEnabled,
  loadData,
  loadFiredAlarms,
  loadOverride,
  markMigrated,
  saveData,
  saveFiredAlarms,
  saveOverride,
  setSoundEnabled,
  sortJournal,
  sortPauses,
} from "./lib/storage";
import {
  getSessionUser,
  getSupabase,
  isSupabaseConfigured,
  journalFromRow,
  journalToRow,
  pauseFromRow,
  pauseToRow,
  type JournalRow,
  type PauseRow,
} from "./lib/supabase";
import type { BreathingPause, JournalEntry } from "./lib/types";

type BreathPhase = "inhale" | "hold" | "exhale";

interface FeelingDraft {
  gesture: Gesture;
  chips: string[];
  note: string;
}

interface AppState {
  today: string;
  gestureOffset: number;
  journal: JournalEntry[];
  pauses: BreathingPause[];
  pauseTime: string;
  pauseLabel: string;
  feeling: FeelingDraft | null;
  editingId: string | null;
  editFeeling: string;
  editNote: string;
  confirmDeleteId: string | null;
  breathingOpen: boolean;
  breathSeconds: number;
  breathPhase: BreathPhase;
  soundEnabled: boolean;
  alarmBanner: string | null;
  authOpen: boolean;
  authEmail: string;
  authPassword: string;
  authMessage: string;
  userEmail: string | null;
  userId: string | null;
  syncMessage: string;
  installEvent: BeforeInstallPromptEvent | null;
  showInstall: boolean;
  copied: boolean;
}

const PRESETS = [
  { time: "10:30", label: "Media mañana" },
  { time: "14:00", label: "Después de comer" },
  { time: "18:00", label: "Al terminar el día" },
  { time: "21:30", label: "Antes de dormir" },
];

const PHASES: BreathPhase[] = ["inhale", "hold", "exhale"];
const PHASE_LABEL: Record<BreathPhase, string> = {
  inhale: "Inhala",
  hold: "Mantén",
  exhale: "Exhala",
};

let root: HTMLElement;
let state: AppState;
let breathTimer: number | null = null;
let alarmTimer: number | null = null;
let midnightTimer: number | null = null;

function currentGesture(): Gesture {
  const index = (hashString(state.today) + state.gestureOffset) % GESTURES.length;
  return GESTURES[index] ?? GESTURES[0];
}

function persist(): void {
  saveData({ journal: state.journal, pauses: state.pauses });
}

function journalCountLabel(count: number): string {
  if (count === 0) return "0 gestos";
  if (count === 1) return "1 gesto";
  return `${count} gestos`;
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const webkit = /WebKit/.test(ua);
  const crios = /CriOS|FxiOS|EdgiOS/.test(ua);
  return iOS && webkit && !crios;
}

function friendlyAuthError(message: string): string {
  const text = message.toLowerCase();
  if (text.includes("failed to fetch") || text.includes("network") || text.includes("load failed")) {
    return "No se pudo conectar ahora. Tus datos siguen guardados en este dispositivo.";
  }
  if (text.includes("invalid login") || text.includes("invalid credentials")) {
    return "Correo o contraseña incorrectos.";
  }
  if (text.includes("already registered") || text.includes("already been registered")) {
    return "Esa cuenta ya existe. Prueba a entrar.";
  }
  if (text.includes("email not confirmed")) {
    return "Confirma tu correo antes de entrar.";
  }
  if (text.includes("password")) {
    return "Revisa la contraseña e inténtalo de nuevo.";
  }
  return "No se pudo completar el acceso. Inténtalo de nuevo en un momento.";
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function activePauses(): BreathingPause[] {
  return state.pauses.filter((pause) => pause.enabled);
}

function scheduleSummary(): string {
  return activePauses()
    .map((pause) => `${pause.timeHhmm} · ${pause.label}`)
    .join("\n");
}

async function syncNow(): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !state.userId) return;

  const userId = state.userId;
  let journalRows: JournalRow[] | null = null;
  let pauseRows: PauseRow[] | null = null;
  try {
    const [journalResult, pauseResult] = await Promise.all([
      supabase.from("journal_entries").select("*").eq("user_id", userId),
      supabase.from("breathing_pauses").select("*").eq("user_id", userId),
    ]);
    if (journalResult.error || pauseResult.error) {
      throw journalResult.error ?? pauseResult.error;
    }
    journalRows = (journalResult.data ?? []) as JournalRow[];
    pauseRows = (pauseResult.data ?? []) as PauseRow[];
  } catch {
    state.syncMessage = "No se pudo sincronizar ahora. Tus datos siguen guardados en este dispositivo.";
    render();
    return;
  }

  try {
    await syncRemoteData(userId, journalRows, pauseRows);
  } catch {
    state.syncMessage = "No se pudo sincronizar ahora. Tus datos siguen guardados en este dispositivo.";
    render();
  }
}

async function syncRemoteData(userId: string, journalRows: JournalRow[], pauseRows: PauseRow[]): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;

  const remoteJournal = ((journalRows ?? []) as JournalRow[]).map(journalFromRow);
  const remotePauses = ((pauseRows ?? []) as PauseRow[]).map(pauseFromRow);

  if (!hasMigrated(userId)) {
    const remoteJournalIds = new Set(remoteJournal.map((entry) => entry.id));
    const remotePauseIds = new Set(remotePauses.map((pause) => pause.id));
    const localOnlyJournal = state.journal.filter((entry) => !remoteJournalIds.has(entry.id));
    const localOnlyPauses = state.pauses.filter((pause) => !remotePauseIds.has(pause.id));

    if (localOnlyJournal.length) {
      await supabase.from("journal_entries").upsert(localOnlyJournal.map((entry) => journalToRow(entry, userId)));
    }
    if (localOnlyPauses.length) {
      await supabase.from("breathing_pauses").upsert(localOnlyPauses.map((pause) => pauseToRow(pause, userId)));
    }
    markMigrated(userId);
  }

  const mergedJournal = mergeByUpdated(state.journal, remoteJournal);
  const mergedPauses = mergeByUpdated(state.pauses, remotePauses);
  state.journal = sortJournal(mergedJournal);
  state.pauses = sortPauses(mergedPauses);
  persist();

  await supabase.from("journal_entries").upsert(state.journal.map((entry) => journalToRow(entry, userId)));
  await supabase.from("breathing_pauses").upsert(state.pauses.map((pause) => pauseToRow(pause, userId)));

  const remoteJournalIds = new Set(remoteJournal.map((entry) => entry.id));
  const localJournalIds = new Set(state.journal.map((entry) => entry.id));
  const remotePauseIds = new Set(remotePauses.map((pause) => pause.id));
  const localPauseIds = new Set(state.pauses.map((pause) => pause.id));

  const journalToDelete = [...remoteJournalIds].filter((id) => !localJournalIds.has(id));
  const pausesToDelete = [...remotePauseIds].filter((id) => !localPauseIds.has(id));
  if (journalToDelete.length) {
    await supabase.from("journal_entries").delete().in("id", journalToDelete).eq("user_id", userId);
  }
  if (pausesToDelete.length) {
    await supabase.from("breathing_pauses").delete().in("id", pausesToDelete).eq("user_id", userId);
  }

  state.syncMessage = "Diario y pausas sincronizados con tu cuenta.";
  render();
}

function mergeByUpdated<T extends { id: string; updatedAt: string }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of remote) map.set(item.id, item);
  for (const item of local) {
    const existing = map.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      map.set(item.id, item);
    }
  }
  return [...map.values()];
}

async function pushJournal(entry: JournalEntry): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !state.userId) return;
  await supabase.from("journal_entries").upsert(journalToRow(entry, state.userId));
}

async function removeJournalRemote(id: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !state.userId) return;
  await supabase.from("journal_entries").delete().eq("id", id).eq("user_id", state.userId);
}

async function pushPause(pause: BreathingPause): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !state.userId) return;
  await supabase.from("breathing_pauses").upsert(pauseToRow(pause, state.userId));
}

async function removePauseRemote(id: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !state.userId) return;
  await supabase.from("breathing_pauses").delete().eq("id", id).eq("user_id", state.userId);
}

function stopBreathing(): void {
  if (breathTimer !== null) {
    window.clearInterval(breathTimer);
    breathTimer = null;
  }
  state.breathingOpen = false;
}

function startBreathing(): void {
  void unlockAudio();
  state.breathingOpen = true;
  state.breathSeconds = 60;
  state.breathPhase = "inhale";
  if (state.soundEnabled) void playBreathCue("inhale");
  render();

  if (breathTimer !== null) window.clearInterval(breathTimer);
  breathTimer = window.setInterval(() => {
    state.breathSeconds -= 1;
    const elapsed = 60 - state.breathSeconds;
    const nextPhase = PHASES[Math.floor(elapsed / 4) % PHASES.length] ?? "inhale";
    if (nextPhase !== state.breathPhase) {
      state.breathPhase = nextPhase;
      if (state.soundEnabled) void playBreathCue(nextPhase);
    }
    if (state.breathSeconds <= 0) {
      stopBreathing();
    }
    render();
  }, 1000);
}

async function fireAlarm(pause: BreathingPause): Promise<void> {
  state.alarmBanner = `Es hora de pausar: ${pause.label}. Suelta el móvil y respira un minuto.`;
  if (state.soundEnabled) await playSoftChime();
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification("Pausa", {
        body: `${pause.timeHhmm} · ${pause.label}. Un minuto para respirar.`,
        icon: "/icons/icon-192.png",
      });
    } catch {
      // Algunos navegadores móviles solo permiten notificaciones desde el service worker.
    }
  }
  render();
}

function checkAlarms(): void {
  const today = localISODate();
  if (today !== state.today) {
    refreshDay();
  }
  const now = localHHMM();
  const fired = loadFiredAlarms();
  let changed = false;
  for (const pause of state.pauses) {
    if (!pause.enabled || pause.timeHhmm !== now) continue;
    const key = `${today}:${pause.id}`;
    if (fired[key]) continue;
    fired[key] = now;
    changed = true;
    void fireAlarm(pause);
  }
  if (changed) saveFiredAlarms(fired);
}

function refreshDay(): void {
  state.today = localISODate();
  const override = loadOverride();
  state.gestureOffset = override?.date === state.today ? override.offset : 0;
  if (override && override.date !== state.today) saveOverride(null);
  render();
}

function renderInstall(): string {
  if (!state.showInstall) return "";
  if (state.installEvent) {
    return `
      <aside class="install" role="dialog" aria-label="Instalar Pausa">
        <div class="install-head">
          <strong>Instala Pausa en tu móvil</strong>
          <button class="icon-btn" data-action="dismiss-install" aria-label="Cerrar aviso de instalación">×</button>
        </div>
        <p>Ábrela como una app, a pantalla completa, sin la barra del navegador.</p>
        <button class="primary" data-action="install-app">Instalar Pausa</button>
      </aside>
    `;
  }
  if (isIosSafari()) {
    return `
      <aside class="install" role="dialog" aria-label="Instalar Pausa en iPhone">
        <div class="install-head">
          <strong>Añade Pausa a tu pantalla de inicio</strong>
          <button class="icon-btn" data-action="dismiss-install" aria-label="Cerrar aviso de instalación">×</button>
        </div>
        <p>1. Toca Compartir en Safari.<br />2. Elige Añadir a pantalla de inicio.</p>
      </aside>
    `;
  }
  return "";
}

function renderAuth(): string {
  if (!isSupabaseConfigured()) {
    return `<p class="auth-status">Tus datos se guardan en este dispositivo. Cuando conectes Supabase, podrás sincronizarlos con tu cuenta.</p>`;
  }

  const toggle = state.userEmail
    ? `<button class="sync-toggle" data-action="toggle-auth">${escapeHtml(state.userEmail)}</button>`
    : `<button class="sync-toggle" data-action="toggle-auth">Sincronizar con tu cuenta</button>`;

  if (!state.authOpen) return toggle;

  if (state.userEmail) {
    return `
      ${toggle}
      <div class="auth-panel">
        <p class="auth-status">Sesión iniciada. El diario y las pausas se sincronizan entre dispositivos.</p>
        <p class="auth-status">${escapeHtml(state.syncMessage)}</p>
        <div class="auth-actions">
          <button class="soft" data-action="sync-now">Sincronizar ahora</button>
          <button class="ghost" data-action="sign-out">Cerrar sesión</button>
        </div>
      </div>
    `;
  }

  return `
    ${toggle}
    <form class="auth-panel" data-form="auth">
      <p class="auth-status">Opcional. Sin cuenta, Pausa funciona igual en este dispositivo.</p>
      <label>Correo
        <input type="email" name="email" autocomplete="email" value="${escapeHtml(state.authEmail)}" required />
      </label>
      <label>Contraseña
        <input type="password" name="password" autocomplete="current-password" value="${escapeHtml(state.authPassword)}" />
      </label>
      <div class="auth-actions">
        <button class="primary" type="submit" data-auth="signin">Entrar</button>
        <button class="soft" type="button" data-action="sign-up">Crear cuenta</button>
        <button class="ghost" type="button" data-action="magic-link">Enviar enlace mágico</button>
      </div>
      <p class="auth-status">${escapeHtml(state.authMessage)}</p>
    </form>
  `;
}

function renderFeeling(): string {
  if (!state.feeling) return "";
  return `
    <div class="feeling-panel">
      <p class="kicker">¿CÓMO TE SENTISTE?</p>
      <div class="chips">
        ${FEELING_CHIPS.map(
          (chip) =>
            `<button type="button" class="chip ${state.feeling?.chips.includes(chip) ? "active" : ""}" data-action="toggle-feeling" data-chip="${chip}">${chip}</button>`,
        ).join("")}
      </div>
      <label>Si quieres, añade unas palabras
        <textarea data-field="feeling-note" placeholder="Hoy me sentí...">${escapeHtml(state.feeling.note)}</textarea>
      </label>
      <div class="actions">
        <button class="primary" data-action="save-feeling">Guardar en Tu diario</button>
        <button class="ghost" data-action="cancel-feeling">Cancelar</button>
      </div>
    </div>
  `;
}

function renderPauses(): string {
  const list = sortPauses(state.pauses);
  return `
    <section class="card section">
      <h2>Pausas para respirar</h2>
      <p class="section-copy">Programa momentos del día para soltar el móvil y respirar un minuto, antes de que la saturación te lo pida a gritos. Cuando llegue la hora, Pausa te avisará con una alarma suave.</p>
      <button class="primary saturado" data-action="breathe">Estoy saturado: respirar ahora</button>
      ${
        list.length === 0
          ? `<p class="empty">Todavía no tienes momentos programados. Elige uno de estos o crea el tuyo:</p>`
          : ""
      }
      <div class="presets">
        ${PRESETS.map(
          (preset) =>
            `<button class="preset" data-action="preset" data-time="${preset.time}" data-label="${preset.label}">${preset.time} · ${preset.label}</button>`,
        ).join("")}
      </div>
      <form class="form-grid two" data-form="pause">
        <label>Hora
          <input type="time" name="time" value="${escapeHtml(state.pauseTime)}" required />
        </label>
        <label>Nombre del momento
          <input type="text" name="label" maxlength="80" placeholder="P. ej. Al salir del trabajo" value="${escapeHtml(state.pauseLabel)}" required />
        </label>
        <button class="primary" type="submit">Programar</button>
      </form>
      <div class="pause-list">
        ${list
          .map(
            (pause) => `
          <article class="pause-item">
            <div>
              <div class="pause-time">${escapeHtml(pause.timeHhmm)}</div>
              <div>${escapeHtml(pause.label)}</div>
              <label class="switch">
                <input type="checkbox" data-action="toggle-pause" data-id="${pause.id}" ${pause.enabled ? "checked" : ""} />
                ${pause.enabled ? "Activo" : "Inactivo"}
              </label>
            </div>
            <div class="row">
              <button class="ghost" data-action="test-sound">Probar sonido</button>
              <button class="danger" data-action="delete-pause" data-id="${pause.id}">Borrar</button>
            </div>
          </article>
        `,
          )
          .join("")}
      </div>
    </section>
  `;
}

function renderClosedAppNotice(): string {
  const hasActive = activePauses().length > 0;
  const permission = "Notification" in window ? Notification.permission : "unsupported";
  return `
    <section class="card section">
      <h2>¿Y si no tienes Pausa abierta?</h2>
      <p class="section-copy">La alarma suave suena dentro de la app. Si Pausa está cerrada, el navegador no puede despertarla solo. Puedes activar las notificaciones del navegador cuando haya al menos un momento activo, o copiar el resumen de horarios si quieres programar avisos en tu chat.</p>
      ${
        hasActive
          ? `<div class="row">
              <button class="soft" data-action="enable-notifications">${
                permission === "granted" ? "Notificaciones activadas" : "Activar notificaciones del navegador"
              }</button>
              <button class="ghost" data-action="copy-schedule">${state.copied ? "Horarios copiados" : "Copiar resumen de horarios"}</button>
            </div>
            ${scheduleSummary() ? `<p class="muted">${escapeHtml(scheduleSummary()).replaceAll("\n", "<br />")}</p>` : ""}`
          : `<p class="empty">Activa al menos un momento para poder recibir avisos en el chat.</p>`
      }
    </section>
  `;
}

function renderJournal(): string {
  const entries = sortJournal(state.journal);
  return `
    <section class="card section">
      <h2>Tu diario</h2>
      <p class="section-copy">${journalCountLabel(entries.length)}</p>
      <div class="journal-list">
        ${
          entries.length === 0
            ? `<p class="empty">Cuando completes un gesto, aparecerá aquí con la fecha y cómo te sentiste.</p>`
            : entries
                .map((entry) => {
                  if (state.editingId === entry.id) {
                    return `
                      <article class="journal-item">
                        <p class="journal-meta">${escapeHtml(formatJournalDate(entry.entryDate))} · ${escapeHtml(entry.category)}</p>
                        <p>${escapeHtml(entry.gestureText)}</p>
                        <label>Me sentí
                          <input type="text" data-field="edit-feeling" value="${escapeHtml(state.editFeeling)}" />
                        </label>
                        <label>Nota
                          <textarea data-field="edit-note">${escapeHtml(state.editNote)}</textarea>
                        </label>
                        <div class="journal-actions">
                          <button class="primary" data-action="save-edit" data-id="${entry.id}">Guardar</button>
                          <button class="ghost" data-action="cancel-edit">Cancelar</button>
                        </div>
                      </article>
                    `;
                  }
                  return `
                    <article class="journal-item">
                      <p class="journal-meta">${escapeHtml(formatJournalDate(entry.entryDate))} · ${escapeHtml(entry.category)}</p>
                      <p>${escapeHtml(entry.gestureText)}</p>
                      <p class="feeling-line">Me sentí: ${escapeHtml(entry.feeling)}</p>
                      ${entry.note ? `<p class="muted">${escapeHtml(entry.note)}</p>` : ""}
                      ${
                        state.confirmDeleteId === entry.id
                          ? `<div class="journal-actions">
                              <span class="muted">¿Borrar esta entrada?</span>
                              <button class="danger" data-action="confirm-delete" data-id="${entry.id}">Sí, borrar</button>
                              <button class="ghost" data-action="cancel-delete">Conservar</button>
                            </div>`
                          : `<div class="journal-actions">
                              <button class="ghost" data-action="edit-entry" data-id="${entry.id}">Editar</button>
                              <button class="danger" data-action="ask-delete" data-id="${entry.id}">Borrar</button>
                            </div>`
                      }
                    </article>
                  `;
                })
                .join("")
        }
      </div>
    </section>
  `;
}

function renderBreathing(): string {
  if (!state.breathingOpen) return "";
  return `
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Guía de respiración">
      <div class="breath-card">
        <h2>Respira un momento</h2>
        <div class="breath-circle ${state.breathPhase}">
          <div class="phase">${PHASE_LABEL[state.breathPhase]}</div>
        </div>
        <p class="timer">${state.breathSeconds} segundos</p>
        <div class="row" style="justify-content:center">
          <button class="ghost" data-action="toggle-sound">${state.soundEnabled ? "Silenciar sonido" : "Activar sonido"}</button>
          <button class="primary" data-action="close-breathe">Cerrar</button>
        </div>
      </div>
    </div>
  `;
}

function render(): void {
  const gesture = currentGesture();
  root.innerHTML = `
    <div class="shell">
      ${renderInstall()}
      ${state.alarmBanner ? `<div class="banner" role="status"><p>${escapeHtml(state.alarmBanner)}</p><button class="primary" data-action="breathe">Respirar ahora</button> <button class="ghost" data-action="dismiss-alarm">Cerrar</button></div>` : ""}
      <header class="topbar">
        <div class="brand">Pausa</div>
        <h1 class="date">${escapeHtml(formatHeaderDate())}</h1>
        <p class="motto">Menos prisa. Más humanidad.</p>
        <div class="auth-slot">${renderAuth()}</div>
      </header>

      <section class="card">
        <p class="kicker">TU GESTO DE HOY · ${escapeHtml(gesture.category.toUpperCase())}</p>
        <p class="gesture-text">${escapeHtml(gesture.text)}</p>
        <p class="subtext">Menos de cinco minutos. Fuera de la pantalla.</p>
        ${renderFeeling()}
        <div class="actions">
          <button class="primary" data-action="done">Hecho</button>
          <button class="ghost" data-action="another">Otro gesto</button>
          <button class="soft" data-action="breathe">Respirar un momento</button>
        </div>
      </section>

      ${renderPauses()}
      ${renderClosedAppNotice()}
      ${renderJournal()}
      <footer class="footer">Sin likes, sin seguidores, sin prisa. Solo un gesto al día.</footer>
    </div>
    ${renderBreathing()}
  `;
}

function readAuthFields(): void {
  const email = root.querySelector<HTMLInputElement>('input[name="email"]');
  const password = root.querySelector<HTMLInputElement>('input[name="password"]');
  if (email) state.authEmail = email.value;
  if (password) state.authPassword = password.value;
}

function addPause(time: string, label: string): void {
  const now = new Date().toISOString();
  const pause: BreathingPause = {
    id: createId(),
    timeHhmm: time,
    label: label.trim(),
    enabled: true,
    createdAt: now,
    updatedAt: now,
  };
  state.pauses = sortPauses([...state.pauses, pause]);
  persist();
  void pushPause(pause);
}

async function handleAuth(mode: "signin" | "signup" | "magic"): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  readAuthFields();
  const email = state.authEmail.trim();
  if (!email) {
    state.authMessage = "Escribe tu correo para continuar.";
    render();
    return;
  }

  if (mode === "magic") {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    state.authMessage = error ? friendlyAuthError(error.message) : "Revisa tu correo: te enviamos un enlace para entrar.";
    render();
    return;
  }

  if (!state.authPassword) {
    state.authMessage = "Escribe tu contraseña, o usa el enlace mágico.";
    render();
    return;
  }

  const result =
    mode === "signup"
      ? await supabase.auth.signUp({ email, password: state.authPassword })
      : await supabase.auth.signInWithPassword({ email, password: state.authPassword });

  if (result.error) {
    state.authMessage = friendlyAuthError(result.error.message);
    render();
    return;
  }

  state.authMessage = mode === "signup" ? "Cuenta creada. Si te pide confirmar el correo, revisa tu bandeja." : "";
  await hydrateSession();
}

async function hydrateSession(): Promise<void> {
  try {
    const { user } = await getSessionUser();
    state.userId = user?.id ?? null;
    state.userEmail = user?.email ?? null;
    if (user) {
      state.authOpen = true;
      await syncNow();
      return;
    }
  } catch {
    state.userId = null;
    state.userEmail = null;
  }
  render();
}

function onClick(event: Event): void {
  const target = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  void unlockAudio();

  if (action === "done") {
    state.feeling = { gesture: currentGesture(), chips: [], note: "" };
    render();
    return;
  }
  if (action === "another") {
    state.gestureOffset += 1;
    saveOverride({ date: state.today, offset: state.gestureOffset });
    state.feeling = null;
    render();
    return;
  }
  if (action === "breathe") {
    startBreathing();
    return;
  }
  if (action === "close-breathe") {
    stopBreathing();
    render();
    return;
  }
  if (action === "toggle-sound") {
    state.soundEnabled = !state.soundEnabled;
    setSoundEnabled(state.soundEnabled);
    render();
    return;
  }
  if (action === "toggle-feeling") {
    if (!state.feeling) return;
    const chip = target.dataset.chip ?? "";
    state.feeling.chips = state.feeling.chips.includes(chip)
      ? state.feeling.chips.filter((item) => item !== chip)
      : [...state.feeling.chips, chip];
    const note = root.querySelector<HTMLTextAreaElement>("[data-field='feeling-note']");
    if (note) state.feeling.note = note.value;
    render();
    return;
  }
  if (action === "cancel-feeling") {
    state.feeling = null;
    render();
    return;
  }
  if (action === "save-feeling") {
    if (!state.feeling) return;
    const noteField = root.querySelector<HTMLTextAreaElement>("[data-field='feeling-note']");
    const note = noteField?.value.trim() ?? state.feeling.note.trim();
    const feeling = state.feeling.chips.join(" · ") || "Presente";
    const now = new Date().toISOString();
    const entry: JournalEntry = {
      id: createId(),
      entryDate: state.today,
      gestureId: state.feeling.gesture.id,
      category: state.feeling.gesture.category,
      gestureText: state.feeling.gesture.text,
      feeling,
      note,
      createdAt: now,
      updatedAt: now,
    };
    state.journal = sortJournal([entry, ...state.journal]);
    state.feeling = null;
    persist();
    void pushJournal(entry);
    render();
    return;
  }
  if (action === "preset") {
    addPause(target.dataset.time ?? "10:30", target.dataset.label ?? "Pausa");
    render();
    return;
  }
  if (action === "toggle-pause") {
    const id = target.dataset.id;
    const input = target as HTMLInputElement;
    state.pauses = state.pauses.map((pause) =>
      pause.id === id ? { ...pause, enabled: input.checked, updatedAt: new Date().toISOString() } : pause,
    );
    persist();
    const updated = state.pauses.find((pause) => pause.id === id);
    if (updated) void pushPause(updated);
    render();
    return;
  }
  if (action === "delete-pause") {
    const id = target.dataset.id ?? "";
    state.pauses = state.pauses.filter((pause) => pause.id !== id);
    persist();
    void removePauseRemote(id);
    render();
    return;
  }
  if (action === "test-sound") {
    void playSoftChime();
    return;
  }
  if (action === "enable-notifications") {
    if (!("Notification" in window)) return;
    void Notification.requestPermission().then(() => render());
    return;
  }
  if (action === "copy-schedule") {
    const summary = scheduleSummary();
    if (!summary) return;
    void navigator.clipboard.writeText(`Mis pausas de Pausa:\n${summary}`).then(() => {
      state.copied = true;
      render();
      window.setTimeout(() => {
        state.copied = false;
        render();
      }, 1800);
    });
    return;
  }
  if (action === "edit-entry") {
    const entry = state.journal.find((item) => item.id === target.dataset.id);
    if (!entry) return;
    state.editingId = entry.id;
    state.editFeeling = entry.feeling;
    state.editNote = entry.note;
    render();
    return;
  }
  if (action === "cancel-edit") {
    state.editingId = null;
    render();
    return;
  }
  if (action === "save-edit") {
    const feelingField = root.querySelector<HTMLInputElement>("[data-field='edit-feeling']");
    const noteField = root.querySelector<HTMLTextAreaElement>("[data-field='edit-note']");
    const id = target.dataset.id;
    state.journal = state.journal.map((entry) =>
      entry.id === id
        ? {
            ...entry,
            feeling: feelingField?.value.trim() || entry.feeling,
            note: noteField?.value.trim() ?? entry.note,
            updatedAt: new Date().toISOString(),
          }
        : entry,
    );
    const updated = state.journal.find((entry) => entry.id === id);
    state.editingId = null;
    persist();
    if (updated) void pushJournal(updated);
    render();
    return;
  }
  if (action === "ask-delete") {
    state.confirmDeleteId = target.dataset.id ?? null;
    render();
    return;
  }
  if (action === "cancel-delete") {
    state.confirmDeleteId = null;
    render();
    return;
  }
  if (action === "confirm-delete") {
    const id = target.dataset.id ?? "";
    state.journal = state.journal.filter((entry) => entry.id !== id);
    state.confirmDeleteId = null;
    persist();
    void removeJournalRemote(id);
    render();
    return;
  }
  if (action === "toggle-auth") {
    state.authOpen = !state.authOpen;
    render();
    return;
  }
  if (action === "sign-up") {
    void handleAuth("signup");
    return;
  }
  if (action === "magic-link") {
    void handleAuth("magic");
    return;
  }
  if (action === "sign-out") {
    const supabase = getSupabase();
    void supabase?.auth.signOut().then(() => {
      state.userEmail = null;
      state.userId = null;
      state.syncMessage = "";
      render();
    });
    return;
  }
  if (action === "sync-now") {
    void syncNow();
    return;
  }
  if (action === "dismiss-install") {
    state.showInstall = false;
    dismissInstall();
    render();
    return;
  }
  if (action === "install-app") {
    const promptEvent = state.installEvent;
    if (!promptEvent) return;
    void promptEvent.prompt().then(() => {
      state.installEvent = null;
      state.showInstall = false;
      render();
    });
    return;
  }
  if (action === "dismiss-alarm") {
    state.alarmBanner = null;
    render();
  }
}

function onSubmit(event: Event): void {
  const form = event.target as HTMLFormElement;
  if (form.dataset.form === "pause") {
    event.preventDefault();
    const time = form.querySelector<HTMLInputElement>('input[name="time"]')?.value ?? "";
    const label = form.querySelector<HTMLInputElement>('input[name="label"]')?.value ?? "";
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !label.trim()) return;
    addPause(time, label);
    state.pauseTime = "";
    state.pauseLabel = "";
    render();
  }
  if (form.dataset.form === "auth") {
    event.preventDefault();
    void handleAuth("signin");
  }
}

function onInput(event: Event): void {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement;
  if (target.name === "time") state.pauseTime = target.value;
  if (target.name === "label") state.pauseLabel = target.value;
  if (target.name === "email") state.authEmail = target.value;
  if (target.name === "password") state.authPassword = target.value;
  if (target.dataset.field === "feeling-note" && state.feeling) state.feeling.note = target.value;
  if (target.dataset.field === "edit-feeling") state.editFeeling = target.value;
  if (target.dataset.field === "edit-note") state.editNote = target.value;
}

export function mountApp(container: HTMLElement): void {
  root = container;
  const data = loadData();
  const today = localISODate();
  const override = loadOverride();
  state = {
    today,
    gestureOffset: override?.date === today ? override.offset : 0,
    journal: sortJournal(data.journal),
    pauses: sortPauses(data.pauses),
    pauseTime: "",
    pauseLabel: "",
    feeling: null,
    editingId: null,
    editFeeling: "",
    editNote: "",
    confirmDeleteId: null,
    breathingOpen: false,
    breathSeconds: 60,
    breathPhase: "inhale",
    soundEnabled: isSoundEnabled(),
    alarmBanner: null,
    authOpen: false,
    authEmail: "",
    authPassword: "",
    authMessage: "",
    userEmail: null,
    userId: null,
    syncMessage: "",
    installEvent: null,
    showInstall: !isStandalone() && !isInstallDismissed(),
    copied: false,
  };

  root.addEventListener("click", onClick);
  root.addEventListener("submit", onSubmit);
  root.addEventListener("input", onInput);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.installEvent = event as BeforeInstallPromptEvent;
    state.showInstall = !isStandalone() && !isInstallDismissed();
    render();
  });

  const supabase = getSupabase();
  supabase?.auth.onAuthStateChange(() => {
    void hydrateSession();
  });

  alarmTimer = window.setInterval(checkAlarms, 1000);
  midnightTimer = window.setInterval(() => {
    if (localISODate() !== state.today) refreshDay();
  }, 15000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkAlarms();
  });

  render();
  void hydrateSession();

  window.addEventListener("beforeunload", () => {
    if (alarmTimer !== null) window.clearInterval(alarmTimer);
    if (midnightTimer !== null) window.clearInterval(midnightTimer);
    if (breathTimer !== null) window.clearInterval(breathTimer);
  });
}
