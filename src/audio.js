let context = null;
let muted = false;

function getContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!context) context = new AudioCtx();
  return context;
}

export function setMuted(value) {
  muted = Boolean(value);
}

export function isMuted() {
  return muted;
}

export async function unlockAudio() {
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      /* el navegador puede bloquear el audio hasta un gesto */
    }
  }
}

function tone(ctx, { frequency, start, duration, gain = 0.045, type = "sine" }) {
  const oscillator = ctx.createOscillator();
  const amp = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.04);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(amp);
  amp.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

export async function playSoftChime() {
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  await unlockAudio();
  const now = ctx.currentTime;
  tone(ctx, { frequency: 523.25, start: now, duration: 0.7, gain: 0.04 });
  tone(ctx, { frequency: 659.25, start: now + 0.18, duration: 0.85, gain: 0.032 });
  tone(ctx, { frequency: 783.99, start: now + 0.38, duration: 1.05, gain: 0.026 });
}

export async function playBreathCue(phase) {
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;
  await unlockAudio();
  const now = ctx.currentTime;
  if (phase === "inhale") {
    tone(ctx, { frequency: 392, start: now, duration: 0.45, gain: 0.03 });
  } else if (phase === "hold") {
    tone(ctx, { frequency: 440, start: now, duration: 0.28, gain: 0.022 });
  } else {
    tone(ctx, { frequency: 329.63, start: now, duration: 0.55, gain: 0.028 });
  }
}
