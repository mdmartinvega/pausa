import { track } from "./lib/analytics";
import { GESTURE_CONTEXTS, contextLabel, type GestureContextId } from "./data/contexts";
import { FEELING_CHIPS, GESTURES, type Gesture } from "./data/gestures";
import { playBreathCue, playSoftChime, unlockAudio } from "./lib/audio";
import {
  authRedirectTo,
  clearAuthCallbackFromUrl,
  friendlyAuthError,
  friendlyOtpError,
  isValidEmail,
  isValidOtpToken,
  normalizeOtpToken,
  readAuthCallback,
  type AuthMode,
  type AuthNoticeKind,
} from "./lib/auth";
import { formatHeaderDate, formatJournalDate, localHHMM, localISODate } from "./lib/dates";
import { SHOW_ACCOUNT_UI } from "./lib/flags";
import {
  clearLegacyGestureOverride,
  gestureDisplayContext,
  loadOrCreateDailyGesture,
  replaceDailyGesture,
} from "./lib/dailyGesture";
import {
  interestsPrefKey,
  loadInterestPrefs,
  mergeInterestPrefs,
  saveInterestPrefs,
  type InterestPrefs,
} from "./lib/interests";
import { createId } from "./lib/ids";
import {
  copyInstallShareUrl,
  detectInAppBrowser,
  hideInAppHelpThisVisit,
  installHelpContext,
  isIosDevice as isIosHelpDevice,
  isStandaloneDisplay,
  markAppInstalledTracked,
  renderInstallHelp,
  revealInstallGuide,
  shouldShowInstallHelp,
  shouldTrackAppInstalled,
  dismissInstallGuide,
} from "./lib/install-help";
import {
  hasMigrated,
  isSoundEnabled,
  loadData,
  loadFiredAlarms,
  markMigrated,
  saveData,
  saveFiredAlarms,
  setSoundEnabled,
  sortJournal,
  sortPauses,
} from "./lib/storage";
import {
  accountEmail,
  ensureSessionUser,
  getSupabase,
  isSupabaseConfigured,
  journalFromRow,
  journalToRow,
  pauseFromRow,
  pauseToRow,
  preferencesFromRow,
  preferencesToRow,
  type JournalRow,
  type PauseRow,
  type PreferenceRow,
} from "./lib/supabase";
import {
  disablePush,
  enablePush,
  friendlyPushError,
  requestPushPermissionFromGesture,
  resyncPushSubscription,
  resolvePushUiState,
  showTestPushNotification,
  type PushUiState,
} from "./lib/push";
import type { BreathingPause, JournalEntry } from "./lib/types";
import { captureArrivalFromLocation, recordVisitArrival } from "./lib/attribution";
import { erasePersonalData } from "./lib/eraseData";
import { PRIVACY_PATH, routeFromPath, titleForRoute } from "./lib/legal";
import { renderLegalNoticePage, renderPrivacyPage, renderSiteFooter } from "./legal-pages";
import { preloadShareCard, requestShare, type ShareCardPayload } from "./share-card";

type BreathPhase = "inhale" | "hold" | "exhale";

interface FeelingDraft {
  gesture: Gesture;
  chips: string[];
  note: string;
}

interface AppState {
  today: string;
  gestureId: string;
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
  authMode: AuthMode;
  authEmail: string;
  authPassword: string;
  authOtp: string;
  authOtpSent: boolean;
  authMessage: string;
  authNoticeKind: AuthNoticeKind;
  authBusy: boolean;
  userEmail: string | null;
  userId: string | null;
  sessionNotice: string | null;
  syncMessage: string;
  installEvent: BeforeInstallPromptEvent | null;
  showInstall: boolean;
  installGuideForced: boolean;
  copied: boolean;
  copiedInstallLink: boolean;
  installLinkFallback: boolean;
  installHelpTracked: boolean;
  pushState: PushUiState;
  pushMessage: string;
  pushBusy: boolean;
  interests: InterestPrefs;
  interestsOpen: boolean;
  interestDraft: GestureContextId[];
  confirmErase: boolean;
  eraseBusy: boolean;
  eraseMessage: string;
  eraseNoticeKind: AuthNoticeKind;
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
let authFocusTarget: "otp" | "email" | null = null;
let hydratingSession = false;

function currentGesture(): Gesture {
  return GESTURES.find((gesture) => gesture.id === state.gestureId) ?? GESTURES[0];
}

function preferredContexts(): GestureContextId[] {
  return state.interests.decided ? state.interests.contexts : [];
}

function currentPrefsKey(): string {
  return interestsPrefKey(state.interests);
}

function currentGestureContextLabel(gesture = currentGesture()): string {
  const contextId = gestureDisplayContext(gesture, preferredContexts());
  return contextId ? contextLabel(contextId) : "";
}

function applyDailyGesture(): void {
  const gesture = loadOrCreateDailyGesture(state.userId, state.today, preferredContexts(), currentPrefsKey());
  if (state.gestureId !== gesture.id) {
    state.feeling = null;
  }
  state.gestureId = gesture.id;
}

function persistInterests(prefs: InterestPrefs): void {
  state.interests = prefs;
  saveInterestPrefs(prefs);
  void pushPreferences(prefs);
}

async function pushPreferences(prefs: InterestPrefs): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !state.userId || !prefs.decided) return;
  const { error } = await supabase.from("gesture_preferences").upsert(preferencesToRow(prefs, state.userId));
  if (error) {
    console.error("No se pudieron sincronizar los intereses.", error);
  }
}

function persist(): void {
  saveData({ journal: state.journal, pauses: state.pauses });
}

function journalCountLabel(count: number): string {
  if (count === 0) return "0 gestos";
  if (count === 1) return "1 gesto";
  return `${count} gestos`;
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
    const [journalResult, pauseResult, preferenceResult] = await Promise.all([
      supabase.from("journal_entries").select("*").eq("user_id", userId),
      supabase.from("breathing_pauses").select("*").eq("user_id", userId),
      supabase.from("gesture_preferences").select("*").eq("user_id", userId).maybeSingle(),
    ]);
    if (journalResult.error || pauseResult.error) {
      throw journalResult.error ?? pauseResult.error;
    }
    journalRows = (journalResult.data ?? []) as JournalRow[];
    pauseRows = (pauseResult.data ?? []) as PauseRow[];
    if (!preferenceResult.error && preferenceResult.data) {
      const remotePrefs = preferencesFromRow(preferenceResult.data as PreferenceRow);
      const merged = mergeInterestPrefs(state.interests, remotePrefs);
      const contextsChanged =
        merged.contexts.length !== state.interests.contexts.length ||
        merged.contexts.some((id, index) => id !== state.interests.contexts[index]);
      if (
        merged.updatedAt !== state.interests.updatedAt ||
        merged.decided !== state.interests.decided ||
        contextsChanged
      ) {
        state.interests = merged;
        saveInterestPrefs(merged);
        if (!state.interestsOpen) state.interestDraft = [...merged.contexts];
        if (merged.decided) state.interestsOpen = false;
        applyDailyGesture();
      }
    }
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
  if (state.interests.decided) {
    await supabase.from("gesture_preferences").upsert(preferencesToRow(state.interests, userId));
  }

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
  track("respirar_ahora");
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
  if (state.pushState !== "active" && "Notification" in window && Notification.permission === "granted") {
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
  applyDailyGesture();
  render();
}

function refreshInstallVisibility(): void {
  state.showInstall = shouldShowInstallHelp({
    hasInstallPrompt: Boolean(state.installEvent),
    force: state.installGuideForced,
  });
}

function renderInstall(): string {
  if (!state.showInstall) return "";
  return renderInstallHelp({
    hasInstallPrompt: Boolean(state.installEvent),
    copiedLink: state.copiedInstallLink,
    copyFailed: state.installLinkFallback,
  });
}

function trackInstallHelpView(): void {
  if (!state.showInstall || state.installHelpTracked) return;
  if (!renderInstall()) return;
  state.installHelpTracked = true;
  track("ayuda_instalacion_vista", { contexto: installHelpContext() });
}

function trackAppInstalled(): void {
  if (!shouldTrackAppInstalled()) return;
  markAppInstalledTracked();
  track("app_instalada");
}

function authModeCopy(mode: AuthMode): { intro: string; submit: string; busy: string } {
  if (mode === "signup") {
    return {
      intro: "Crea tu cuenta con correo y contraseña. Te enviaremos un mensaje para confirmarla.",
      submit: "Crear cuenta",
      busy: "Creando cuenta…",
    };
  }
  if (mode === "otp") {
    if (state.authOtpSent) {
      return {
        intro: "Escribe o pega el código que te llegó al correo, sin salir de Pausa.",
        submit: "Entrar con código",
        busy: "Comprobando código…",
      };
    }
    return {
      intro: "Sin contraseña. Te enviaremos un código numérico al correo para entrar desde esta misma app.",
      submit: "Enviar código",
      busy: "Enviando código…",
    };
  }
  return {
    intro: "Entra con tu correo y contraseña. Si aún no tienes cuenta, créala o pide un código al correo.",
    submit: "Entrar",
    busy: "Entrando…",
  };
}

function renderAuthFeedback(): string {
  if (!state.authMessage) return "";
  return `<p class="auth-feedback ${state.authNoticeKind}" role="status">${escapeHtml(state.authMessage)}</p>`;
}

function renderAuth(): string {
  if (!SHOW_ACCOUNT_UI) return "";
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
        <p class="auth-copy">Sesión iniciada. El diario y las pausas se sincronizan entre dispositivos.</p>
        ${state.syncMessage ? `<p class="auth-feedback info" role="status">${escapeHtml(state.syncMessage)}</p>` : ""}
        ${renderAuthFeedback()}
        <div class="auth-actions">
          <button class="soft" data-action="sync-now">Sincronizar ahora</button>
          <button class="ghost" data-action="sign-out">Cerrar sesión</button>
        </div>
      </div>
    `;
  }

  const copy = authModeCopy(state.authMode);
  const otpStep = state.authMode === "otp" && state.authOtpSent;
  const passwordField =
    state.authMode === "otp"
      ? ""
      : `<label>Contraseña
        <input type="password" name="password" autocomplete="${state.authMode === "signup" ? "new-password" : "current-password"}" value="${escapeHtml(state.authPassword)}" ${state.authBusy ? "disabled" : ""} />
      </label>`;
  const emailField = otpStep
    ? `<p class="auth-email-locked">Código enviado a <strong>${escapeHtml(state.authEmail.trim())}</strong></p>`
    : `<label>Correo
        <input type="email" name="email" autocomplete="email" inputmode="email" value="${escapeHtml(state.authEmail)}" ${state.authBusy ? "disabled" : ""} />
      </label>`;
  const otpField = otpStep
    ? `<label>Código del correo
        <input
          class="auth-otp"
          type="text"
          name="otp"
          inputmode="numeric"
          autocomplete="one-time-code"
          autocapitalize="off"
          spellcheck="false"
          maxlength="12"
          aria-describedby="auth-otp-hint"
          value="${escapeHtml(state.authOtp)}"
          ${state.authBusy ? "disabled" : ""}
        />
      </label>
      <p class="auth-otp-hint" id="auth-otp-hint">Pega o escribe el código de 6 a 8 números.</p>
      <div class="auth-links">
        <button class="auth-link" type="button" data-action="resend-otp" ${state.authBusy ? "disabled" : ""}>Reenviar código</button>
        <button class="auth-link" type="button" data-action="change-otp-email" ${state.authBusy ? "disabled" : ""}>Cambiar correo</button>
      </div>`
    : "";

  return `
    ${toggle}
    <form class="auth-panel" data-form="auth" novalidate>
      <p class="auth-status">Opcional. Sin cuenta, Pausa funciona igual en este dispositivo.</p>
      <div class="auth-tabs" role="tablist" aria-label="Cómo acceder">
        <button class="auth-tab ${state.authMode === "signin" ? "active" : ""}" type="button" role="tab" aria-selected="${state.authMode === "signin"}" data-action="auth-mode" data-mode="signin" ${state.authBusy ? "disabled" : ""}>Entrar</button>
        <button class="auth-tab ${state.authMode === "signup" ? "active" : ""}" type="button" role="tab" aria-selected="${state.authMode === "signup"}" data-action="auth-mode" data-mode="signup" ${state.authBusy ? "disabled" : ""}>Crear cuenta</button>
        <button class="auth-tab ${state.authMode === "otp" ? "active" : ""}" type="button" role="tab" aria-selected="${state.authMode === "otp"}" data-action="auth-mode" data-mode="otp" ${state.authBusy ? "disabled" : ""}>Código al correo</button>
      </div>
      <p class="auth-copy">${escapeHtml(copy.intro)}</p>
      ${emailField}
      ${passwordField}
      ${otpField}
      <button class="primary auth-submit" type="submit" ${state.authBusy ? "disabled" : ""}>${state.authBusy ? copy.busy : copy.submit}</button>
      ${renderAuthFeedback()}
    </form>
  `;
}

function renderInterestChips(selected: GestureContextId[]): string {
  return GESTURE_CONTEXTS.map((context) => {
    const active = selected.includes(context.id);
    return `<button type="button" class="chip interest-chip ${active ? "active" : ""}" data-action="toggle-interest" data-context="${context.id}" aria-pressed="${active}"><span aria-hidden="true">${context.emoji}</span> ${escapeHtml(context.label)}</button>`;
  }).join("");
}

function renderInterestsPanel(mode: "onboarding" | "edit"): string {
  const selected = state.interestDraft;
  const skipLabel = mode === "onboarding" ? "Saltar" : "Cancelar";
  const skipAction = mode === "onboarding" ? "skip-interests" : "cancel-interests";
  return `
    <div class="interests-panel">
      <p class="kicker">TUS PAUSAS</p>
      <h2>¿Dónde te apetece tener tus pausas?</h2>
      <p class="section-copy">Elige los momentos de tu día a día. Así tus gestos se acercan más a lo que vives.</p>
      <div class="chips interest-chips" role="group" aria-label="Ámbitos de tus gestos">
        ${renderInterestChips(selected)}
      </div>
    </div>
    <div class="interests-actions">
      <button class="ghost interests-reset" type="button" data-action="clear-interests">Todos los gestos (sin personalizar)</button>
      <button class="primary" data-action="save-interests">Guardar</button>
      <button class="ghost" data-action="${skipAction}">${skipLabel}</button>
    </div>
  `;
}

function renderInterestsOverlay(): string {
  if (!state.interestsOpen) return "";
  const mode = state.interests.decided ? "edit" : "onboarding";
  return `
    <div class="overlay interests-overlay" role="dialog" aria-modal="true" aria-labelledby="interests-title">
      <div class="interests-card">
        ${renderInterestsPanel(mode).replace("<h2>", '<h2 id="interests-title">')}
      </div>
    </div>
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
            `<button type="button" class="chip ${state.feeling?.chips.includes(chip) ? "active" : ""}" data-action="toggle-feeling" data-chip="${chip}" aria-pressed="${Boolean(state.feeling?.chips.includes(chip))}">${chip}</button>`,
        ).join("")}
      </div>
      <label>Si quieres, añade unas palabras
        <textarea data-field="feeling-note" placeholder="Hoy me sentí...">${escapeHtml(state.feeling.note)}</textarea>
      </label>
      <div class="actions">
        <button class="primary" data-action="save-feeling">Guardar en Tu diario</button>
        <button class="ghost" data-action="share-feeling">Compartir mi pausa</button>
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

function pushStatusCopy(pushState: PushUiState): string {
  if (pushState === "missing-config") {
    return "Los avisos con la app cerrada estarán disponibles cuando se configure la clave pública de notificaciones.";
  }
  if (pushState === "unsupported") {
    return "Este navegador no puede recibir avisos con la app cerrada. En iPhone, instala Pausa en la pantalla de inicio.";
  }
  if (pushState === "needs-install") {
    return "En iPhone, primero añade Pausa a la pantalla de inicio. Luego ábrela desde ese icono para activar los avisos.";
  }
  if (pushState === "needs-session") {
    return (
      state.sessionNotice ||
      "Todavía no se pueden activar los avisos con la app cerrada. Pausa sigue funcionando en este dispositivo."
    );
  }
  if (pushState === "blocked") {
    return "Los avisos están bloqueados en este navegador. Actívalos en los ajustes del sitio o del sistema.";
  }
  if (pushState === "active") {
    return "Avisos con la app cerrada activados. Te avisaremos a la hora de cada pausa, aunque Pausa no esté abierta.";
  }
  return "Puedes activar avisos con la app cerrada. Funcionan en Android y, en iPhone, cuando Pausa está en la pantalla de inicio.";
}

function renderClosedAppNotice(): string {
  const hasActive = activePauses().length > 0;
  const permission = "Notification" in window ? Notification.permission : "unsupported";
  const pushActive = state.pushState === "active";
  const canTogglePush = state.pushState === "inactive" || state.pushState === "active";
  return `
    <section class="card section">
      <h2>¿Y si no tienes Pausa abierta?</h2>
      <p class="section-copy">Si Pausa está abierta, la alarma suave suena dentro de la app. Para que el aviso llegue también con la app cerrada, activa los avisos push. En iPhone hace falta tener Pausa en la pantalla de inicio.</p>
      <p class="push-status">${escapeHtml(pushStatusCopy(state.pushState))}</p>
      ${
        isIosHelpDevice() && !isStandaloneDisplay()
          ? `<button class="text-link install-guide-link" data-action="show-install-guide">Cómo instalar Pausa</button>`
          : ""
      }
      ${
        state.pushMessage
          ? `<p class="auth-feedback ${state.pushState === "active" && !state.pushMessage.startsWith("No se") ? "success" : "error"}" role="status">${escapeHtml(state.pushMessage)}</p>`
          : ""
      }
      <div class="row">
        ${
          canTogglePush
            ? `<button class="soft" data-action="toggle-push" ${state.pushBusy ? "disabled" : ""}>${
                state.pushBusy ? "Guardando aviso…" : pushActive ? "Desactivar avisos con la app cerrada" : "Activar avisos con la app cerrada (Push)"
              }</button>`
            : ""
        }
        ${
          pushActive
            ? `<button class="ghost" data-action="test-push" ${state.pushBusy ? "disabled" : ""}>Probar aviso push</button>`
            : ""
        }
        ${
          hasActive
            ? `<button class="ghost" data-action="enable-notifications">${
                permission === "granted" ? "Notificaciones del navegador activadas" : "Activar notificaciones del navegador"
              }</button>
              <button class="ghost" data-action="copy-schedule">${state.copied ? "Horarios copiados" : "Copiar resumen de horarios"}</button>`
            : ""
        }
      </div>
      ${
        hasActive
          ? scheduleSummary()
            ? `<p class="muted">${escapeHtml(scheduleSummary()).replaceAll("\n", "<br />")}</p>`
            : ""
          : `<p class="empty">Activa al menos un momento para programar una pausa. Los avisos push usarán esos horarios.</p>`
      }
      <p class="legal-hint">Si activas los avisos, guardamos la suscripción técnica de este dispositivo. <a href="${PRIVACY_PATH}" data-route>Más sobre privacidad</a></p>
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
                        <p class="journal-meta">${escapeHtml(journalMeta(entry))}</p>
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
                      <p class="journal-meta">${escapeHtml(journalMeta(entry))}</p>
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
                              <button class="ghost" data-action="share-entry" data-id="${entry.id}">Compartir</button>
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

function journalMeta(entry: JournalEntry): string {
  const parts = [formatJournalDate(entry.entryDate), entry.category];
  if (entry.context) parts.push(entry.context);
  return parts.join(" · ");
}

function gestureKicker(gesture: Gesture): string {
  const context = currentGestureContextLabel(gesture);
  const base = `TU GESTO DE HOY · ${gesture.category.toUpperCase()}`;
  return context ? `${base} · ${context}` : base;
}

function currentRoute() {
  return routeFromPath(window.location.pathname);
}

function renderLegal(route: "privacy" | "legal"): void {
  document.title = titleForRoute(route);
  root.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <a class="brand brand-link" href="/" data-route>Pausa</a>
        <p class="motto">Menos prisa. Más humanidad.</p>
      </header>
      ${
        route === "privacy"
          ? renderPrivacyPage({
              confirmErase: state.confirmErase,
              eraseBusy: state.eraseBusy,
              eraseMessage: state.eraseMessage,
              eraseNoticeKind: state.eraseNoticeKind,
            })
          : renderLegalNoticePage()
      }
      ${renderSiteFooter()}
    </div>
  `;
}

function navigateTo(path: string): void {
  const next = path === "/" ? "/" : path.replace(/\/+$/, "") || "/";
  if (window.location.pathname !== next) {
    window.history.pushState({}, "", next);
  }
  window.scrollTo(0, 0);
  render();
}

function render(): void {
  const route = currentRoute();
  if (route === "privacy" || route === "legal") {
    renderLegal(route);
    return;
  }

  document.title = titleForRoute("home");
  const gesture = currentGesture();
  root.innerHTML = `
    <div class="shell">
      ${renderInstall()}
      ${state.alarmBanner ? `<div class="banner" role="status"><p>${escapeHtml(state.alarmBanner)}</p><button class="primary" data-action="breathe">Respirar ahora</button> <button class="ghost" data-action="dismiss-alarm">Cerrar</button></div>` : ""}
      <header class="topbar">
        <div class="brand">Pausa</div>
        <h1 class="date">${escapeHtml(formatHeaderDate())}</h1>
        <p class="motto">Menos prisa. Más humanidad.</p>
        ${SHOW_ACCOUNT_UI ? `<div class="auth-slot">${renderAuth()}</div>` : ""}
      </header>

      <section class="card">
        <p class="kicker">${escapeHtml(gestureKicker(gesture))}</p>
        <p class="gesture-text">${escapeHtml(gesture.text)}</p>
        <p class="subtext">Menos de cinco minutos. Fuera de la pantalla.</p>
        <button class="text-link" data-action="open-interests">Personalizar mis gestos</button>
        ${
          state.feeling
            ? renderFeeling()
            : `<div class="actions">
          <button class="primary" data-action="done">Hecho</button>
          <button class="ghost" data-action="another">Otro gesto</button>
          <button class="soft" data-action="breathe">Respirar un momento</button>
          <button class="ghost" data-action="share-pause">Compartir mi pausa</button>
        </div>`
        }
      </section>

      ${renderPauses()}
      ${renderClosedAppNotice()}
      ${renderJournal()}
      ${renderSiteFooter()}
    </div>
    ${renderBreathing()}
    ${renderInterestsOverlay()}
  `;
  restoreAuthFocus();
  preloadShareCard(todaySharePayload());
  trackInstallHelpView();
}

function todaySharePayload(): ShareCardPayload {
  const gesture = state.feeling?.gesture ?? currentGesture();
  const feeling = state.feeling?.chips.length ? state.feeling.chips.join(" · ") : undefined;
  return {
    dateIso: state.today,
    gestureText: gesture.text,
    category: gesture.category,
    context: currentGestureContextLabel(gesture) || undefined,
    feeling,
    isToday: true,
  };
}

function journalSharePayload(entry: JournalEntry): ShareCardPayload {
  return {
    dateIso: entry.entryDate,
    gestureText: entry.gestureText,
    category: entry.category,
    context: entry.context.trim() || undefined,
    feeling: entry.feeling.trim() || undefined,
    isToday: entry.entryDate === state.today,
  };
}

function restoreAuthFocus(): void {
  const target = authFocusTarget;
  authFocusTarget = null;
  if (!target || !state.authOpen || state.userEmail || state.authBusy) return;
  if (target === "otp") {
    if (state.authMode !== "otp" || !state.authOtpSent) return;
    const otp = root.querySelector<HTMLInputElement>('input[name="otp"]');
    if (!otp) return;
    otp.focus();
    const end = otp.value.length;
    otp.setSelectionRange(end, end);
    return;
  }
  root.querySelector<HTMLInputElement>('input[name="email"]')?.focus();
}

function readAuthFields(): void {
  const email = root.querySelector<HTMLInputElement>('input[name="email"]');
  const password = root.querySelector<HTMLInputElement>('input[name="password"]');
  const otp = root.querySelector<HTMLInputElement>('input[name="otp"]');
  if (email) state.authEmail = email.value;
  if (password) state.authPassword = password.value;
  if (otp) state.authOtp = otp.value;
}

function resetOtpStep(): void {
  state.authOtp = "";
  state.authOtpSent = false;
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

function setAuthNotice(message: string, kind: AuthNoticeKind): void {
  state.authMessage = message;
  state.authNoticeKind = kind;
}

async function sendEmailOtp(email: string, resent: boolean): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) {
    setAuthNotice("La sincronización no está disponible ahora. Tus datos siguen en este dispositivo.", "error");
    render();
    return;
  }

  state.authBusy = true;
  setAuthNotice(resent ? "Reenviando el código…" : "Enviando el código…", "info");
  render();

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    if (error) {
      setAuthNotice(friendlyOtpError(error), "error");
      return;
    }
    state.authEmail = email;
    state.authOtpSent = true;
    if (!resent) state.authOtp = "";
    authFocusTarget = "otp";
    setAuthNotice(
      resent
        ? `Te reenviamos un código a ${email}. Escríbelo aquí, sin salir de Pausa. Si no lo ves, revisa también spam.`
        : `Te enviamos un código a ${email}. Escríbelo aquí, sin salir de Pausa. Si no lo ves, revisa también spam.`,
      "success",
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed to fetch";
    setAuthNotice(friendlyOtpError(message), "error");
  } finally {
    state.authBusy = false;
    render();
  }
}

async function verifyEmailOtp(): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) {
    setAuthNotice("La sincronización no está disponible ahora. Tus datos siguen en este dispositivo.", "error");
    render();
    return;
  }

  readAuthFields();
  const email = state.authEmail.trim();
  const token = normalizeOtpToken(state.authOtp);
  state.authOtp = token;

  if (!email || !isValidEmail(email)) {
    setAuthNotice("Ese correo no es válido. Cámbialo e inténtalo de nuevo.", "error");
    render();
    return;
  }
  if (!token) {
    setAuthNotice("Escribe el código que te llegó al correo.", "error");
    authFocusTarget = "otp";
    render();
    return;
  }
  if (!isValidOtpToken(token)) {
    setAuthNotice("El código tiene entre 6 y 8 números. Revísalo e inténtalo de nuevo.", "error");
    authFocusTarget = "otp";
    render();
    return;
  }

  state.authBusy = true;
  setAuthNotice("Comprobando el código…", "info");
  render();

  try {
    const { error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: "email",
    });
    if (error) {
      setAuthNotice(friendlyOtpError(error), "error");
      authFocusTarget = "otp";
      return;
    }
    resetOtpStep();
    setAuthNotice("Has entrado. El diario y las pausas se sincronizan con tu cuenta.", "success");
    await hydrateSession();
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed to fetch";
    setAuthNotice(friendlyOtpError(message), "error");
  } finally {
    state.authBusy = false;
    render();
  }
}

async function handleAuth(): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) {
    setAuthNotice("La sincronización no está disponible ahora. Tus datos siguen en este dispositivo.", "error");
    render();
    return;
  }
  if (state.authBusy) return;

  readAuthFields();
  const email = state.authEmail.trim();
  const mode = state.authMode;

  if (mode === "otp" && state.authOtpSent) {
    await verifyEmailOtp();
    return;
  }

  if (!email) {
    setAuthNotice("Escribe tu correo para continuar.", "error");
    render();
    return;
  }
  if (!isValidEmail(email)) {
    setAuthNotice("Ese correo no es válido. Revísalo e inténtalo de nuevo.", "error");
    render();
    return;
  }

  if (mode === "otp") {
    await sendEmailOtp(email, false);
    return;
  }

  if (!state.authPassword) {
    setAuthNotice(
      mode === "signup" ? "Elige una contraseña de al menos 6 caracteres." : "Escribe tu contraseña, o pide un código al correo.",
      "error",
    );
    render();
    return;
  }
  if (mode === "signup" && state.authPassword.length < 6) {
    setAuthNotice("La contraseña debe tener al menos 6 caracteres.", "error");
    render();
    return;
  }

  state.authBusy = true;
  setAuthNotice(mode === "signup" ? "Creando tu cuenta…" : "Entrando…", "info");
  render();

  try {
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password: state.authPassword,
        options: { emailRedirectTo: authRedirectTo() },
      });
      if (error) {
        setAuthNotice(friendlyAuthError(error), "error");
        return;
      }
      if (data.session) {
        setAuthNotice("Cuenta creada. Ya has entrado.", "success");
        await hydrateSession();
        return;
      }
      setAuthNotice(
        `Cuenta creada. Revisa ${email} y confirma el enlace para entrar. Si no lo ves, mira también en spam.`,
        "success",
      );
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password: state.authPassword });
    if (error) {
      setAuthNotice(friendlyAuthError(error), "error");
      return;
    }
    setAuthNotice("Has entrado. El diario y las pausas se sincronizan con tu cuenta.", "success");
    await hydrateSession();
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed to fetch";
    setAuthNotice(friendlyAuthError(message), "error");
  } finally {
    state.authBusy = false;
    render();
  }
}

async function completeAuthCallback(): Promise<void> {
  const supabase = getSupabase();
  const callback = readAuthCallback();
  if (!callback.pending && !callback.error) return;

  if (SHOW_ACCOUNT_UI) state.authOpen = true;
  if (callback.error) {
    setAuthNotice(friendlyAuthError(callback.error), "error");
    clearAuthCallbackFromUrl();
    render();
    return;
  }

  setAuthNotice("Completando el acceso desde tu correo…", "info");
  render();

  try {
    if (supabase && callback.tokenHash && callback.otpType) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: callback.tokenHash,
        type: callback.otpType as "signup" | "invite" | "magiclink" | "recovery" | "email_change" | "email",
      });
      if (error) {
        setAuthNotice(friendlyAuthError(error), "error");
        clearAuthCallbackFromUrl();
        render();
        return;
      }
    }

    await hydrateSession();
    if (state.userId) {
      setAuthNotice("Has entrado desde el correo. El diario y las pausas ya se sincronizan.", "success");
    } else {
      setAuthNotice(
        "No se pudo completar el acceso desde el enlace. Ábrelo en este mismo navegador o pide uno nuevo.",
        "error",
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed to fetch";
    setAuthNotice(friendlyAuthError(message), "error");
  } finally {
    clearAuthCallbackFromUrl();
    render();
  }
}

async function refreshPushState(): Promise<void> {
  state.pushState = await resolvePushUiState(state.userId);
}

async function hydrateSession(): Promise<void> {
  if (hydratingSession) return;
  hydratingSession = true;
  try {
    const { user, anonymousError } = await ensureSessionUser();
    state.userId = user?.id ?? null;
    state.userEmail = accountEmail(user);
    state.sessionNotice = anonymousError;
    applyDailyGesture();
    await refreshPushState();
    if (anonymousError && !state.pushMessage) {
      state.pushMessage = anonymousError;
    }
    if (user) {
      if (SHOW_ACCOUNT_UI && state.userEmail) state.authOpen = true;
      await syncNow();
      const resyncError = await resyncPushSubscription(user.id);
      if (resyncError) {
        state.pushMessage = resyncError;
      }
      await refreshPushState();
      render();
      return;
    }
  } catch (error) {
    console.error("No se pudo preparar la sesión de Pausa.", error);
    state.userId = null;
    state.userEmail = null;
    state.sessionNotice =
      "Todavía no se pueden activar los avisos con la app cerrada. Pausa sigue funcionando en este dispositivo.";
    state.pushMessage = state.sessionNotice;
    applyDailyGesture();
    await refreshPushState();
  } finally {
    hydratingSession = false;
  }
  render();
}

async function handleTogglePush(): Promise<void> {
  if (state.pushBusy) {
    state.pushMessage = "Espera un momento: todavía se está guardando el aviso.";
    render();
    return;
  }

  const enabling = state.pushState !== "active";
  if (!enabling) {
    if (!state.userId) {
      state.pushMessage =
        state.sessionNotice ||
        "Todavía no se pueden activar los avisos con la app cerrada. Pausa sigue funcionando en este dispositivo.";
      render();
      return;
    }
    state.pushBusy = true;
    state.pushMessage = "";
    render();
    try {
      const nextState = await disablePush(state.userId);
      state.pushState = nextState;
      state.pushMessage = "Avisos con la app cerrada desactivados.";
    } catch (error) {
      console.error("No se pudieron desactivar los avisos push.", error);
      state.pushMessage = friendlyPushError(error);
    } finally {
      state.pushBusy = false;
      render();
    }
    return;
  }

  if (state.pushState === "needs-install" || state.pushState === "unsupported" || state.pushState === "missing-config") {
    state.pushMessage = pushStatusCopy(state.pushState);
    render();
    return;
  }
  if (state.pushState === "blocked") {
    state.pushMessage = pushStatusCopy("blocked");
    render();
    return;
  }
  if (!state.userId) {
    state.pushMessage =
      state.sessionNotice ||
      "Todavía no se pueden activar los avisos con la app cerrada. Pausa sigue funcionando en este dispositivo.";
    render();
    return;
  }

  // iOS ignora el permiso si hay cualquier espera antes de esta llamada.
  const permissionPromise = requestPushPermissionFromGesture();
  const userId = state.userId;
  state.pushBusy = true;
  state.pushMessage = "";
  render();

  try {
    const permission = await permissionPromise;
    const nextState = await enablePush(userId, permission);
    state.pushState = nextState;
    if (nextState === "active") {
      state.pushMessage = "Listo. Aunque cierres Pausa, te avisaremos a la hora de cada pausa.";
    } else if (nextState === "blocked") {
      state.pushMessage = "Permiso denegado. Los avisos están bloqueados en este dispositivo.";
    } else {
      state.pushMessage = pushStatusCopy(nextState);
    }
  } catch (error) {
    console.error("No se pudieron activar los avisos push.", error);
    state.pushMessage = friendlyPushError(error);
    await refreshPushState();
  } finally {
    state.pushBusy = false;
    render();
  }
}

async function handleEraseData(): Promise<void> {
  if (state.eraseBusy) return;
  state.eraseBusy = true;
  state.eraseMessage = "";
  render();
  const result = await erasePersonalData(state.userId);
  state.eraseBusy = false;
  state.eraseMessage = result.message;
  state.eraseNoticeKind = result.ok ? "success" : "error";
  if (!result.ok) {
    render();
    return;
  }
  state.confirmErase = false;
  render();
  window.setTimeout(() => {
    window.location.assign("/");
  }, 1100);
}

function onClick(event: Event): void {
  const routeLink = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[data-route]");
  if (routeLink) {
    const href = routeLink.getAttribute("href");
    if (href && href.startsWith("/")) {
      event.preventDefault();
      navigateTo(href);
      return;
    }
  }

  const target = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "toggle-push") {
    void handleTogglePush();
    return;
  }
  if (action === "ask-erase-data") {
    state.confirmErase = true;
    state.eraseMessage = "";
    render();
    return;
  }
  if (action === "cancel-erase-data") {
    state.confirmErase = false;
    state.eraseMessage = "";
    render();
    return;
  }
  if (action === "confirm-erase-data") {
    void handleEraseData();
    return;
  }
  void unlockAudio();

  if (action === "done") {
    track("gesto_hecho", { categoria: currentGesture().category });
    state.feeling = { gesture: currentGesture(), chips: [], note: "" };
    render();
    return;
  }
  if (action === "share-pause" || action === "share-feeling") {
    void requestShare(todaySharePayload(), target);
    return;
  }
  if (action === "share-entry") {
    const entry = state.journal.find((item) => item.id === target.dataset.id);
    if (!entry) return;
    void requestShare(journalSharePayload(entry), target);
    return;
  }
  if (action === "another") {
    track("otro_gesto");
    const next = replaceDailyGesture(
      state.userId,
      state.today,
      currentGesture().id,
      preferredContexts(),
      currentPrefsKey(),
    );
    state.gestureId = next.id;
    state.feeling = null;
    render();
    return;
  }
  if (action === "open-interests") {
    state.interestDraft = [...state.interests.contexts];
    state.interestsOpen = true;
    render();
    return;
  }
  if (action === "toggle-interest") {
    const contextId = target.dataset.context ?? "";
    if (!GESTURE_CONTEXTS.some((context) => context.id === contextId)) return;
    const id = contextId as GestureContextId;
    state.interestDraft = state.interestDraft.includes(id)
      ? state.interestDraft.filter((item) => item !== id)
      : [...state.interestDraft, id];
    render();
    return;
  }
  if (action === "save-interests") {
    const now = new Date().toISOString();
    const prefs: InterestPrefs = {
      decided: true,
      contexts: [...state.interestDraft],
      updatedAt: now,
    };
    persistInterests(prefs);
    state.interestsOpen = false;
    state.interestDraft = [...prefs.contexts];
    applyDailyGesture();
    track("intereses_guardados", { n: prefs.contexts.length, contextos: prefs.contexts.join(",") });
    render();
    return;
  }
  if (action === "clear-interests") {
    const prefs: InterestPrefs = {
      decided: true,
      contexts: [],
      updatedAt: new Date().toISOString(),
    };
    persistInterests(prefs);
    state.interestsOpen = false;
    state.interestDraft = [];
    applyDailyGesture();
    track("intereses_guardados", { n: 0, contextos: "" });
    render();
    return;
  }
  if (action === "skip-interests") {
    persistInterests({ decided: true, contexts: [], updatedAt: new Date().toISOString() });
    state.interestsOpen = false;
    state.interestDraft = [];
    applyDailyGesture();
    render();
    return;
  }
  if (action === "cancel-interests") {
    state.interestsOpen = false;
    state.interestDraft = [...state.interests.contexts];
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
      context: currentGestureContextLabel(state.feeling.gesture),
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
    if (!("Notification" in window)) {
      state.pushMessage = "Este navegador no puede pedir permiso de notificaciones.";
      render();
      return;
    }
    void Notification.requestPermission()
      .then((permission) => {
        if (permission === "denied") {
          state.pushMessage = "Permiso denegado. Las notificaciones del navegador están bloqueadas.";
        } else if (permission !== "granted") {
          state.pushMessage = "No se concedió el permiso de notificaciones.";
        }
        render();
      })
      .catch((error: unknown) => {
        console.error("No se pudo pedir el permiso de notificaciones.", error);
        state.pushMessage = friendlyPushError(error);
        render();
      });
    return;
  }
  if (action === "test-push") {
    if (state.pushBusy) return;
    state.pushBusy = true;
    render();
    void showTestPushNotification()
      .then(() => {
        state.pushMessage = "Te enviamos un aviso de prueba. Tócalo para abrir la respiración de un minuto.";
      })
      .catch(() => {
        state.pushMessage = "No se pudo mostrar el aviso de prueba. Revisa los permisos de notificaciones.";
      })
      .finally(() => {
        state.pushBusy = false;
        render();
      });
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
    if (!SHOW_ACCOUNT_UI) return;
    state.authOpen = !state.authOpen;
    render();
    return;
  }
  if (action === "auth-mode") {
    if (!SHOW_ACCOUNT_UI) return;
    const mode = target.dataset.mode;
    if (mode !== "signin" && mode !== "signup" && mode !== "otp") return;
    readAuthFields();
    state.authMode = mode;
    state.authMessage = "";
    if (mode !== "otp") resetOtpStep();
    render();
    return;
  }
  if (action === "resend-otp") {
    if (state.authBusy || state.authMode !== "otp" || !state.authOtpSent) return;
    readAuthFields();
    const email = state.authEmail.trim();
    if (!email || !isValidEmail(email)) {
      setAuthNotice("Ese correo no es válido. Cámbialo e inténtalo de nuevo.", "error");
      render();
      return;
    }
    void sendEmailOtp(email, true);
    return;
  }
  if (action === "change-otp-email") {
    if (state.authBusy) return;
    resetOtpStep();
    state.authMessage = "";
    authFocusTarget = "email";
    render();
    return;
  }
  if (action === "sign-out") {
    if (!SHOW_ACCOUNT_UI) return;
    const supabase = getSupabase();
    void supabase?.auth.signOut().then(() => {
      state.userEmail = null;
      state.userId = null;
      state.sessionNotice = null;
      state.syncMessage = "";
      resetOtpStep();
      applyDailyGesture();
      void hydrateSession();
    });
    return;
  }
  if (action === "sync-now") {
    void syncNow();
    return;
  }
  if (action === "dismiss-install") {
    state.showInstall = false;
    state.installGuideForced = false;
    if (detectInAppBrowser()) hideInAppHelpThisVisit();
    else dismissInstallGuide();
    if (!state.interests.decided) state.interestsOpen = true;
    render();
    return;
  }
  if (action === "install-app") {
    const promptEvent = state.installEvent;
    if (!promptEvent) return;
    void promptEvent.prompt().then(() => {
      state.installEvent = null;
      state.showInstall = false;
      state.installGuideForced = false;
      render();
    });
    return;
  }
  if (action === "copy-install-link") {
    void copyInstallShareUrl().then((copied) => {
      track("copiar_enlace");
      state.copiedInstallLink = copied;
      state.installLinkFallback = !copied;
      render();
      window.setTimeout(() => {
        state.copiedInstallLink = false;
        render();
      }, 1800);
    });
    return;
  }
  if (action === "show-install-guide") {
    revealInstallGuide();
    state.installGuideForced = true;
    refreshInstallVisibility();
    render();
    root.querySelector("#guia-instalacion")?.scrollIntoView({ behavior: "smooth", block: "start" });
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
    if (!SHOW_ACCOUNT_UI) return;
    void handleAuth();
  }
}

function onInput(event: Event): void {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement;
  if (target.name === "time") state.pauseTime = target.value;
  if (target.name === "label") state.pauseLabel = target.value;
  if (target.name === "email") state.authEmail = target.value;
  if (target.name === "password") state.authPassword = target.value;
  if (target.name === "otp" && target instanceof HTMLInputElement) {
    const digits = target.value.replace(/\D+/g, "").slice(0, 8);
    if (target.value !== digits) {
      target.value = digits;
      target.setSelectionRange(digits.length, digits.length);
    }
    state.authOtp = digits;
  }
  if (target.dataset.field === "feeling-note" && state.feeling) state.feeling.note = target.value;
  if (target.dataset.field === "edit-feeling") state.editFeeling = target.value;
  if (target.dataset.field === "edit-note") state.editNote = target.value;
}

export function mountApp(container: HTMLElement): void {
  root = container;
  captureArrivalFromLocation();
  clearLegacyGestureOverride();
  const data = loadData();
  const today = localISODate();
  const interests = loadInterestPrefs();
  const dailyGesture = loadOrCreateDailyGesture(
    null,
    today,
    interests.decided ? interests.contexts : [],
    interestsPrefKey(interests),
  );
  state = {
    today,
    gestureId: dailyGesture.id,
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
    authMode: "signin",
    authEmail: "",
    authPassword: "",
    authOtp: "",
    authOtpSent: false,
    authMessage: "",
    authNoticeKind: "info",
    authBusy: false,
    userEmail: null,
    userId: null,
    sessionNotice: null,
    syncMessage: "",
    installEvent: null,
    showInstall: shouldShowInstallHelp({ hasInstallPrompt: false }),
    installGuideForced: false,
    copied: false,
    copiedInstallLink: false,
    installLinkFallback: false,
    installHelpTracked: false,
    pushState: "missing-config",
    pushMessage: "",
    pushBusy: false,
    interests,
    interestsOpen: !interests.decided && !detectInAppBrowser(),
    interestDraft: [...interests.contexts],
    confirmErase: false,
    eraseBusy: false,
    eraseMessage: "",
    eraseNoticeKind: "info",
  };

  const callback = readAuthCallback();
  if (SHOW_ACCOUNT_UI && (callback.pending || callback.error)) {
    state.authOpen = true;
  }

  root.addEventListener("click", onClick);
  root.addEventListener("submit", onSubmit);
  root.addEventListener("input", onInput);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.installEvent = event as BeforeInstallPromptEvent;
    refreshInstallVisibility();
    render();
  });

  window.addEventListener("appinstalled", () => {
    trackAppInstalled();
    state.installEvent = null;
    state.showInstall = false;
    state.installGuideForced = false;
    render();
  });

  if (isStandaloneDisplay()) trackAppInstalled();

  const supabase = getSupabase();
  supabase?.auth.onAuthStateChange((event) => {
    if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") return;
    if (hydratingSession) return;
    void hydrateSession();
  });

  alarmTimer = window.setInterval(checkAlarms, 1000);
  midnightTimer = window.setInterval(() => {
    if (localISODate() !== state.today) refreshDay();
  }, 15000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkAlarms();
  });

  const openBreathingFromLink = (): void => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("respirar") !== "1") return;
    params.delete("respirar");
    const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
    window.history.replaceState({}, document.title, next || "/");
    startBreathing();
  };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === "pausa-respirar") startBreathing();
    });
  }

  render();
  recordVisitArrival();
  void completeAuthCallback().then(() => {
    if (!readAuthCallback().pending) void hydrateSession();
  });
  void refreshPushState().then(() => render());
  openBreathingFromLink();

  window.addEventListener("popstate", () => {
    render();
  });

  window.addEventListener("beforeunload", () => {
    if (alarmTimer !== null) window.clearInterval(alarmTimer);
    if (midnightTimer !== null) window.clearInterval(midnightTimer);
    if (breathTimer !== null) window.clearInterval(breathTimer);
  });
}
