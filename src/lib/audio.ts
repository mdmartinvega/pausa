let context: AudioContext | null = null;

function getContext(): AudioContext {
  if (!context) {
    const Ctor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) {
      throw new Error("Web Audio API no disponible");
    }
    context = new Ctor();
  }
  return context;
}

export async function unlockAudio(): Promise<void> {
  try {
    const ctx = getContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
  } catch {
    // El navegador puede bloquear el audio hasta un gesto del usuario.
  }
}

function tone(ctx: AudioContext, frequency: number, start: number, duration: number, gainValue: number): void {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

export async function playSoftChime(): Promise<void> {
  try {
    await unlockAudio();
    const ctx = getContext();
    const now = ctx.currentTime;
    tone(ctx, 523.25, now, 0.7, 0.05);
    tone(ctx, 659.25, now + 0.18, 0.85, 0.04);
    tone(ctx, 783.99, now + 0.38, 1.05, 0.03);
  } catch {
    // Silencio si el audio no está disponible.
  }
}

export async function playBreathCue(kind: "inhale" | "hold" | "exhale"): Promise<void> {
  try {
    await unlockAudio();
    const ctx = getContext();
    const now = ctx.currentTime;
    if (kind === "inhale") tone(ctx, 392, now, 0.55, 0.035);
    if (kind === "hold") tone(ctx, 440, now, 0.28, 0.02);
    if (kind === "exhale") tone(ctx, 329.63, now, 0.7, 0.03);
  } catch {
    // Silencio si el audio no está disponible.
  }
}
