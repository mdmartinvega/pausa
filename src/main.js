import "./styles.css";
import { currentHHMM, formatHeaderDate, formatJournalDate, gestureCountLabel, localISODate } from "./dates.js";
import { gestureForDate } from "./gestures.js";
import { isMuted, playBreathCue, playSoftChime, setMuted, unlockAudio } from "./audio.js";
import { isIOSSafari, isMobileInstallContext, isStandalone, registerServiceWorker } from "./pwa.js";
import { supabase, supabaseConfigured } from "./supabase-client.js";
import {
  deleteRemoteJournal,
  deleteRemotePause,
  getSessionUser,
  loadLocalJournal,
  loadLocalPauses,
  loadPrefs,
  persistJournal,
  persistPauses,
  refreshFromRemote,
  savePrefs,
  syncAfterLogin,
} from "./storage.js";

const FEELINGS = ["Calma", "Alegría", "Ternura", "Gratitud", "Alivio", "Cansancio", "Esperanza", "Orgullo"];
const PRESETS = [
  { time: "10:30", label: "Media mañana" },
  { time: "14:00", label: "Después de comer" },
  { time: "18:00", label: "Al terminar el día" },
  { time: "21:30", label: "Antes de dormir" },
];

const state = {
  prefs: loadPrefs(),
  journal: loadLocalJournal(),
  pauses: loadLocalPauses(),
  user: null,
  today: localISODate(),
  deferredPrompt: null,
  breath: null,
  editingId: null,
  confirmingId: null,
  notice: "",
};

setMuted(state.prefs.muted);

function uid() {
  return crypto.randomUUID();
}

function nowISO() {
  return new Date().toISOString();
}

function currentGesture() {
  const offset = state.prefs.gestureOffsetDate === state.today ? state.prefs.gestureOffset : 0;
  return gestureForDate(state.today, offset);
}

function activePauses() {
  return state.pauses.filter((pause) => pause.enabled);
}

function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showToast(message) {
  state.notice = message;
  render();
  window.setTimeout(() => {
    if (state.notice === message) {
      state.notice = "";
      render();
    }
  }, 3200);
}

function showToastAndScroll(message, selector) {
  state.notice = message;
  render();
  document.querySelector(selector)?.scrollIntoView({ behavior: "smooth", block: "start" });
  window.setTimeout(() => {
    if (state.notice === message) {
      state.notice = "";
      render();
    }
  }, 3200);
}

function persistPrefs() {
  savePrefs(state.prefs);
}

async function saveJournal() {
  try {
    state.journal = await persistJournal(state.journal, state.user);
  } catch (error) {
    showToast("Se guardó en este dispositivo. No se pudo sincronizar ahora.");
    console.warn(error);
  }
}

async function savePauses() {
  try {
    state.pauses = await persistPauses(state.pauses, state.user);
  } catch (error) {
    showToast("Se guardó en este dispositivo. No se pudo sincronizar ahora.");
    console.warn(error);
  }
}

function render() {
  const gesture = currentGesture();
  const count = state.journal.length;
  const emptyPauses = state.pauses.length === 0;
  const hasActive = activePauses().length > 0;
  const standalone = isStandalone();
  const overlayOpen = Boolean(state.breath || state.feelingOpen || state.authOpen);
  const showInstall =
    !standalone &&
    !state.prefs.installDismissed &&
    !overlayOpen &&
    isMobileInstallContext() &&
    (state.deferredPrompt || isIOSSafari());
  document.body.classList.toggle("has-install", showInstall);

  document.getElementById("app").innerHTML = `
    <header class="topbar">
      <div>
        <div class="brand">Pausa</div>
        <p class="date">${escapeHTML(formatHeaderDate())}</p>
        <p class="motto">Menos prisa. Más humanidad.</p>
      </div>
      ${
        supabaseConfigured
          ? `<button class="sync-link" data-action="open-auth">${
              state.user ? "Tu cuenta" : "Sincronizar con tu cuenta"
            }</button>`
          : ""
      }
    </header>

    <article class="card">
      <p class="kicker">TU GESTO DE HOY · ${escapeHTML(gesture.category.toUpperCase())}</p>
      <p class="gesture-text">«${escapeHTML(gesture.text)}»</p>
      <p class="subtext">Menos de cinco minutos. Fuera de la pantalla.</p>
      <div class="actions">
        <button class="btn btn-primary" data-action="done">Hecho</button>
        <button class="btn" data-action="another">Otro gesto</button>
        <button class="btn btn-sage" data-action="breathe">Respirar un momento</button>
      </div>
    </article>

    <section class="section">
      <h2>Pausas para respirar</h2>
      <p>Programa momentos del día para soltar el móvil y respirar un minuto, antes de que la saturación te lo pida a gritos. Cuando llegue la hora, Pausa te avisará con una alarma suave.</p>
      <div class="actions">
        <button class="btn btn-primary" data-action="breathe">Estoy saturado: respirar ahora</button>
        <button class="btn btn-ghost" data-action="toggle-mute">${isMuted() ? "Activar sonido" : "Silenciar sonido"}</button>
      </div>
      ${
        emptyPauses
          ? `<p>Todavía no tienes momentos programados. Elige uno de estos o crea el tuyo:</p>
             <div class="preset-row">
               ${PRESETS.map(
                 (preset) =>
                   `<button class="preset" data-action="preset" data-time="${preset.time}" data-label="${escapeHTML(preset.label)}">${preset.time} · ${escapeHTML(preset.label)}</button>`,
               ).join("")}
             </div>`
          : ""
      }
      <form class="form-row" data-form="pause">
        <label>Hora
          <input type="time" name="time" required />
        </label>
        <label>Nombre del momento
          <input type="text" name="label" maxlength="80" placeholder="P. ej. Al salir del trabajo" required />
        </label>
        <button class="btn btn-sage" type="submit">Programar</button>
      </form>
      <div class="stack" style="margin-top:12px">
        ${state.pauses
          .map(
            (pause) => `
          <div class="pause-item">
            <div class="pause-head">
              <div>
                <div class="pause-time">${escapeHTML(pause.time_hhmm)}</div>
                <div>${escapeHTML(pause.label)}</div>
              </div>
              <label class="switch">
                <input type="checkbox" data-action="toggle-pause" data-id="${pause.id}" ${pause.enabled ? "checked" : ""} />
                ${pause.enabled ? "Activo" : "Inactivo"}
              </label>
            </div>
            <div class="actions">
              <button class="btn btn-ghost" data-action="test-sound">Probar sonido suave</button>
              <button class="btn btn-ghost" data-action="delete-pause" data-id="${pause.id}">Borrar</button>
            </div>
          </div>`,
          )
          .join("")}
      </div>
    </section>

    <section class="section">
      <h2>¿Y si no tienes Pausa abierta?</h2>
      <p>La alarma suave suena dentro de la app. Si quieres un aviso aunque no la tengas delante, puedes activar las notificaciones del navegador o copiar tus horarios y programarlos en tu chat.</p>
      ${
        hasActive
          ? `<div class="actions">
               <button class="btn" data-action="enable-notifications">Activar notificaciones del navegador</button>
               <button class="btn btn-ghost" data-action="copy-schedule">Copiar resumen de horarios</button>
             </div>`
          : `<p>Activa al menos un momento para poder recibir avisos en el chat.</p>`
      }
    </section>

    <section class="section" id="diario">
      <div class="row-between">
        <h2>Tu diario</h2>
        <span class="muted">${gestureCountLabel(count)}</span>
      </div>
      ${
        count === 0
          ? `<p>Cuando completes un gesto, aquí quedará lo que sentiste.</p>`
          : state.journal
              .map((entry) => {
                if (state.editingId === entry.id) {
                  return `
                    <form class="journal-item" data-form="edit-journal" data-id="${entry.id}">
                      <div class="journal-meta">${escapeHTML(formatJournalDate(entry.entry_date))} · ${escapeHTML(entry.category)}</div>
                      <p>${escapeHTML(entry.gesture_text)}</p>
                      <label>Me sentí
                        <input name="feeling" value="${escapeHTML(entry.feeling)}" required />
                      </label>
                      <label>Nota
                        <textarea name="note" rows="3">${escapeHTML(entry.note || "")}</textarea>
                      </label>
                      <div class="actions">
                        <button class="btn btn-primary" type="submit">Guardar</button>
                        <button class="btn btn-ghost" type="button" data-action="cancel-edit">Cancelar</button>
                      </div>
                    </form>`;
                }
                return `
                  <article class="journal-item">
                    <div class="journal-meta">${escapeHTML(formatJournalDate(entry.entry_date))} · ${escapeHTML(entry.category)}</div>
                    <p>${escapeHTML(entry.gesture_text)}</p>
                    <p class="feeling">Me sentí: ${escapeHTML(entry.feeling)}${entry.note ? ` · ${escapeHTML(entry.note)}` : ""}</p>
                    ${
                      state.confirmingId === entry.id
                        ? `<div class="confirm">
                             <span>¿Borrar esta entrada del diario?</span>
                             <button class="btn btn-primary" data-action="confirm-delete" data-id="${entry.id}">Borrar</button>
                             <button class="btn btn-ghost" data-action="cancel-delete">Conservar</button>
                           </div>`
                        : `<div class="actions">
                             <button class="btn btn-ghost" data-action="edit-journal" data-id="${entry.id}">Editar</button>
                             <button class="btn btn-ghost" data-action="ask-delete" data-id="${entry.id}">Borrar</button>
                           </div>`
                    }
                  </article>`;
              })
              .join("")
      }
    </section>

    <p class="footer">Sin likes, sin seguidores, sin prisa. Solo un gesto al día.</p>
  `;

  renderOverlays(showInstall);
}

function renderOverlays(showInstall) {
  document.querySelectorAll(".overlay, .banner, .toast, .install").forEach((node) => node.remove());

  if (state.breath) {
    const overlay = document.createElement("div");
    overlay.className = "overlay";
    overlay.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="breath-title">
        <div class="row-between">
          <h2 id="breath-title">Un minuto para volver</h2>
          <button class="text-btn" data-action="close-breathe">Cerrar</button>
        </div>
        <div class="breath-stage">
          <div class="breath-circle ${state.breath.phaseClass}" aria-hidden="true"></div>
          <div class="breath-phase">${escapeHTML(state.breath.phaseLabel)}</div>
          <div class="timer">${state.breath.remaining}s</div>
          <button class="btn btn-ghost" data-action="toggle-mute">${isMuted() ? "Activar sonido" : "Silenciar sonido"}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
  }

  if (state.feelingOpen) {
    const overlay = document.createElement("div");
    overlay.className = "overlay";
    overlay.innerHTML = `
      <form class="sheet" data-form="feeling">
        <h2>¿Cómo te sentiste?</h2>
        <p class="muted">Elige una sensación o escribe la tuya. Se guardará en Tu diario.</p>
        <div class="chip-row">
          ${FEELINGS.map((feeling) => `<button type="button" class="chip" data-action="pick-feeling" data-feeling="${feeling}">${feeling}</button>`).join("")}
        </div>
        <label style="margin-top:12px">Sensación
          <input name="feeling" required maxlength="80" placeholder="Me sentí..." />
        </label>
        <label style="margin-top:10px">Una nota, si quieres
          <textarea name="note" rows="3" maxlength="400" placeholder="Opcional"></textarea>
        </label>
        <div class="actions">
          <button class="btn btn-primary" type="submit">Guardar en Tu diario</button>
          <button class="btn btn-ghost" type="button" data-action="close-feeling">Ahora no</button>
        </div>
      </form>`;
    document.body.appendChild(overlay);
  }

  if (state.authOpen && supabaseConfigured) {
    const overlay = document.createElement("div");
    overlay.className = "overlay";
    overlay.innerHTML = state.user
      ? `<div class="sheet">
           <h2>Tu cuenta</h2>
           <p>Sincronizado como ${escapeHTML(state.user.email || "tu cuenta")}.</p>
           <div class="actions">
             <button class="btn" data-action="refresh-sync">Actualizar desde la nube</button>
             <button class="btn btn-ghost" data-action="sign-out">Cerrar sesión</button>
             <button class="btn btn-ghost" data-action="close-auth">Seguir en Pausa</button>
           </div>
         </div>`
      : `<form class="sheet" data-form="auth">
           <h2>Sincronizar con tu cuenta</h2>
           <p class="muted">Opcional. Sin cuenta, Pausa guarda tu diario y tus pausas en este dispositivo.</p>
           <label>Correo
             <input type="email" name="email" required autocomplete="email" />
           </label>
           <label style="margin-top:10px">Contraseña
             <input type="password" name="password" minlength="6" autocomplete="current-password" />
           </label>
           <div class="actions">
             <button class="btn btn-primary" type="submit" data-mode="signin">Entrar</button>
             <button class="btn" type="submit" data-mode="signup">Crear cuenta</button>
             <button class="btn btn-ghost" type="button" data-action="magic-link">Enviar enlace mágico</button>
             <button class="btn btn-ghost" type="button" data-action="close-auth">Ahora no</button>
           </div>
           <p class="muted" id="auth-status"></p>
         </form>`;
    document.body.appendChild(overlay);
  }

  if (state.alarm) {
    const banner = document.createElement("div");
    banner.className = "banner";
    banner.innerHTML = `
      <p><strong>${escapeHTML(state.alarm.label)}</strong> · es hora de soltar el móvil y respirar un minuto.</p>
      <div class="actions">
        <button class="btn btn-primary" data-action="breathe">Respirar ahora</button>
        <button class="btn btn-ghost" data-action="dismiss-alarm">Más tarde</button>
      </div>`;
    document.body.appendChild(banner);
  }

  if (state.notice) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.innerHTML = `<p>${escapeHTML(state.notice)}</p>`;
    document.body.appendChild(toast);
  }

  if (showInstall) {
    const install = document.createElement("div");
    install.className = "install card";
    install.innerHTML = state.deferredPrompt
      ? `<p>Instala Pausa en tu móvil para tenerla a mano, como una app.</p>
         <div class="actions">
           <button class="btn btn-primary" data-action="install">Instalar Pausa</button>
           <button class="btn btn-ghost" data-action="dismiss-install">Ahora no</button>
         </div>`
      : `<p>Para instalar Pausa en el iPhone: 1. Toca Compartir. 2. Elige Añadir a pantalla de inicio.</p>
         <div class="actions">
           <button class="btn btn-ghost" data-action="dismiss-install">Entendido</button>
         </div>`;
    document.body.appendChild(install);
  }
}

function startBreathing() {
  stopBreathing();
  unlockAudio();
  const phases = [
    { key: "inhale", label: "Inhala", className: "inhale", seconds: 4 },
    { key: "hold", label: "Mantén", className: "hold", seconds: 4 },
    { key: "exhale", label: "Exhala", className: "exhale", seconds: 4 },
  ];
  state.breath = {
    remaining: 60,
    phaseIndex: 0,
    phaseElapsed: 0,
    phaseLabel: phases[0].label,
    phaseClass: phases[0].className,
    phases,
  };
  playBreathCue("inhale");
  state.breath.timer = window.setInterval(() => {
    if (!state.breath) return;
    state.breath.remaining -= 1;
    state.breath.phaseElapsed += 1;
    const phase = state.breath.phases[state.breath.phaseIndex];
    if (state.breath.phaseElapsed >= phase.seconds) {
      state.breath.phaseIndex = (state.breath.phaseIndex + 1) % state.breath.phases.length;
      state.breath.phaseElapsed = 0;
      const next = state.breath.phases[state.breath.phaseIndex];
      state.breath.phaseLabel = next.label;
      state.breath.phaseClass = next.className;
      playBreathCue(next.key);
    }
    if (state.breath.remaining <= 0) {
      stopBreathing();
      showToast("Ya está. Un minuto basta.");
      return;
    }
    render();
  }, 1000);
  render();
}

function stopBreathing() {
  if (state.breath?.timer) window.clearInterval(state.breath.timer);
  state.breath = null;
}

async function addPause(time, label) {
  const stamp = nowISO();
  state.pauses.push({
    id: uid(),
    time_hhmm: time,
    label: label.trim(),
    enabled: true,
    created_at: stamp,
    updated_at: stamp,
  });
  await savePauses();
  render();
}

async function fireAlarm(pause) {
  state.alarm = pause;
  await playSoftChime();
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration?.showNotification) {
        await registration.showNotification("Pausa", {
          body: `${pause.label}: respira un minuto.`,
          icon: "/icons/icon-192.png",
          badge: "/icons/favicon-48.png",
        });
      } else {
        new Notification("Pausa", { body: `${pause.label}: respira un minuto.` });
      }
    } catch {
      /* el aviso en la app sigue visible */
    }
  }
  render();
}

function checkAlarms() {
  const today = localISODate();
  if (today !== state.today) {
    state.today = today;
    render();
  }
  const hhmm = currentHHMM();
  const fired = state.prefs.firedAlarms || {};
  for (const pause of state.pauses) {
    if (!pause.enabled || pause.time_hhmm !== hhmm) continue;
    const key = `${today}:${pause.id}:${hhmm}`;
    if (fired[key]) continue;
    fired[key] = true;
    state.prefs.firedAlarms = fired;
    persistPrefs();
    fireAlarm(pause);
  }
}

function friendlyAuthError(error) {
  const message = error?.message || "";
  if (/failed to fetch|network|fetch/i.test(message)) {
    return "No se pudo conectar ahora. Pausa sigue funcionando en este dispositivo.";
  }
  if (/invalid login|invalid credentials/i.test(message)) {
    return "El correo o la contraseña no coinciden.";
  }
  if (/already registered|already been registered/i.test(message)) {
    return "Ese correo ya tiene una cuenta. Prueba a entrar.";
  }
  return "No se pudo completar el acceso. Inténtalo de nuevo en un momento.";
}

async function handleAuthSubmit(form, mode) {
  const email = form.email.value.trim();
  const password = form.password.value;
  const status = document.getElementById("auth-status");
  if (!password) {
    if (status) status.textContent = "Escribe una contraseña o usa el enlace mágico.";
    return;
  }
  try {
    if (mode === "signup") {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      if (status) status.textContent = "Revisa tu correo si hace falta confirmar la cuenta.";
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (error) {
    if (status) status.textContent = friendlyAuthError(error);
  }
}

async function onSignedIn(user) {
  state.user = user;
  try {
    const synced = await syncAfterLogin(user.id);
    state.journal = synced.journal;
    state.pauses = synced.pauses;
    showToast(synced.migratedLocal ? "Tus datos de este dispositivo ya están en tu cuenta." : "Tu diario y tus pausas están sincronizados.");
  } catch (error) {
    console.warn(error);
    showToast("Entraste, pero no se pudo sincronizar. Sigue valiendo el modo local.");
  }
  state.authOpen = false;
  render();
}

function bindEvents() {
  document.body.addEventListener("click", async (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    await unlockAudio();

    if (action === "done") {
      state.feelingOpen = true;
      render();
    } else if (action === "another") {
      const offset = state.prefs.gestureOffsetDate === state.today ? state.prefs.gestureOffset + 1 : 1;
      state.prefs.gestureOffsetDate = state.today;
      state.prefs.gestureOffset = offset;
      persistPrefs();
      render();
    } else if (action === "breathe") {
      state.alarm = null;
      startBreathing();
    } else if (action === "close-breathe") {
      stopBreathing();
      render();
    } else if (action === "toggle-mute") {
      state.prefs.muted = !state.prefs.muted;
      setMuted(state.prefs.muted);
      persistPrefs();
      render();
    } else if (action === "preset") {
      await addPause(target.dataset.time, target.dataset.label);
    } else if (action === "test-sound") {
      await playSoftChime();
      showToast(isMuted() ? "El sonido está silenciado." : "Así suena la alarma suave.");
    } else if (action === "delete-pause") {
      const id = target.dataset.id;
      state.pauses = state.pauses.filter((pause) => pause.id !== id);
      await savePauses();
      try {
        await deleteRemotePause(id, state.user);
      } catch (error) {
        console.warn(error);
      }
      render();
    } else if (action === "enable-notifications") {
      if (!("Notification" in window)) {
        showToast("Este navegador no admite notificaciones.");
        return;
      }
      const permission = await Notification.requestPermission();
      showToast(permission === "granted" ? "Avisos del navegador activados." : "No se activaron las notificaciones.");
    } else if (action === "copy-schedule") {
      const lines = ["Pausa — momentos para respirar", ...activePauses().map((pause) => `${pause.time_hhmm} · ${pause.label}`)];
      try {
        await navigator.clipboard.writeText(lines.join("\n"));
        showToast("Horarios copiados.");
      } catch {
        showToast(lines.join(" · "));
      }
    } else if (action === "edit-journal") {
      state.editingId = target.dataset.id;
      render();
    } else if (action === "cancel-edit") {
      state.editingId = null;
      render();
    } else if (action === "ask-delete") {
      state.confirmingId = target.dataset.id;
      render();
    } else if (action === "cancel-delete") {
      state.confirmingId = null;
      render();
    } else if (action === "confirm-delete") {
      const id = target.dataset.id;
      state.journal = state.journal.filter((entry) => entry.id !== id);
      state.confirmingId = null;
      await saveJournal();
      try {
        await deleteRemoteJournal(id, state.user);
      } catch (error) {
        console.warn(error);
      }
      render();
    } else if (action === "close-feeling") {
      state.feelingOpen = false;
      render();
    } else if (action === "pick-feeling") {
      const input = document.querySelector('form[data-form="feeling"] input[name="feeling"]');
      if (input) input.value = target.dataset.feeling;
      document.querySelectorAll(".chip").forEach((chip) => chip.classList.toggle("is-on", chip === target));
    } else if (action === "open-auth") {
      state.authOpen = true;
      render();
    } else if (action === "close-auth") {
      state.authOpen = false;
      render();
    } else if (action === "magic-link") {
      const form = target.closest("form");
      const email = form.email.value.trim();
      const status = document.getElementById("auth-status");
      if (!email) {
        if (status) status.textContent = "Escribe tu correo para enviarte el enlace.";
        return;
      }
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: window.location.origin, shouldCreateUser: true },
      });
      if (status) {
        status.textContent = error
          ? friendlyAuthError(error)
          : "Revisa tu correo: te enviamos un enlace para entrar.";
      }
    } else if (action === "sign-out") {
      await supabase.auth.signOut();
      state.user = null;
      state.authOpen = false;
      showToast("Sesión cerrada. Tus datos siguen en este dispositivo.");
    } else if (action === "refresh-sync") {
      try {
        const remote = await refreshFromRemote(state.user);
        state.journal = remote.journal;
        state.pauses = remote.pauses;
        showToast("Datos actualizados.");
      } catch (error) {
        showToast("No se pudo actualizar desde la nube.");
        console.warn(error);
      }
    } else if (action === "dismiss-alarm") {
      state.alarm = null;
      render();
    } else if (action === "dismiss-install") {
      state.prefs.installDismissed = true;
      persistPrefs();
      render();
    } else if (action === "install" && state.deferredPrompt) {
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      render();
    }
  });

  document.body.addEventListener("change", async (event) => {
    const input = event.target;
    if (input.matches('[data-action="toggle-pause"]')) {
      const pause = state.pauses.find((item) => item.id === input.dataset.id);
      if (!pause) return;
      pause.enabled = input.checked;
      pause.updated_at = nowISO();
      await savePauses();
      render();
    }
  });

  document.body.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();

    if (form.dataset.form === "pause") {
      const time = form.time.value;
      const label = form.label.value.trim();
      if (!time || !label) return;
      await addPause(time, label);
    }

    if (form.dataset.form === "feeling") {
      const gesture = currentGesture();
      const stamp = nowISO();
      state.journal.unshift({
        id: uid(),
        entry_date: state.today,
        gesture_id: gesture.id,
        category: gesture.category,
        gesture_text: gesture.text,
        feeling: form.feeling.value.trim(),
        note: form.note.value.trim(),
        created_at: stamp,
        updated_at: stamp,
      });
      state.feelingOpen = false;
      await saveJournal();
      showToastAndScroll("Guardado en Tu diario.", "#diario");
    }

    if (form.dataset.form === "edit-journal") {
      const entry = state.journal.find((item) => item.id === form.dataset.id);
      if (!entry) return;
      entry.feeling = form.feeling.value.trim();
      entry.note = form.note.value.trim();
      entry.updated_at = nowISO();
      state.editingId = null;
      await saveJournal();
      render();
    }

    if (form.dataset.form === "auth") {
      const mode = event.submitter?.dataset.mode || "signin";
      await handleAuthSubmit(form, mode);
    }
  });
}

async function boot() {
  registerServiceWorker();
  bindEvents();
  render();

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredPrompt = event;
    render();
  });

  window.setInterval(checkAlarms, 10000);
  checkAlarms();

  if (supabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      await onSignedIn(data.session.user);
    } else {
      const user = await getSessionUser();
      if (user) await onSignedIn(user);
    }
    supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_IN" && session?.user && state.user?.id !== session.user.id) {
        await onSignedIn(session.user);
      }
      if (event === "SIGNED_OUT") {
        state.user = null;
        render();
      }
    });
  }
}

boot();
