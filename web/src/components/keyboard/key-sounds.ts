const STORAGE_KEY = "pos.keyboard.sound";

export type KeySoundKind = "char" | "delete" | "caps" | "return";

type SoundProfile = {
  clickHz: number;
  clickGain: number;
  clickQ: number;
  clickDecay: number;
  bodyHz: number;
  bodyGain: number;
  bodyDecay: number;
};

const PROFILES: Record<KeySoundKind, SoundProfile> = {
  char: { clickHz: 2350, clickGain: 0.055, clickQ: 0.9, clickDecay: 0.045, bodyHz: 175, bodyGain: 0.032, bodyDecay: 0.065 },
  caps: { clickHz: 1450, clickGain: 0.05, clickQ: 1.0, clickDecay: 0.05, bodyHz: 135, bodyGain: 0.038, bodyDecay: 0.08 },
  delete: { clickHz: 1700, clickGain: 0.055, clickQ: 0.85, clickDecay: 0.045, bodyHz: 115, bodyGain: 0.042, bodyDecay: 0.09 },
  return: { clickHz: 1900, clickGain: 0.07, clickQ: 0.8, clickDecay: 0.055, bodyHz: 100, bodyGain: 0.052, bodyDecay: 0.11 },
};

let audioContext: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

/** Reads the saved preference; key sounds are on by default. */
export function loadSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Storage may be unavailable (private windows, file protocol); sound still works for this visit.
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioContext) {
    const Ctor = window.AudioContext
      ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioContext = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioContext.state === "suspended") void audioContext.resume().catch(() => undefined);
  return audioContext;
}

function getNoise(context: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === context.sampleRate) return noiseBuffer;
  const length = Math.max(1, Math.floor(context.sampleRate * 0.08));
  noiseBuffer = context.createBuffer(1, length, context.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    // A touch of decay makes the burst read as a key click instead of a hiss.
    data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 0.35;
  }
  return noiseBuffer;
}

/**
 * Plays a short, dry mechanical-key sound synthesized with the Web Audio API.
 * Call from a click/tap handler so the browser allows audio to start.
 */
export function playKeySound(kind: KeySoundKind = "char", enabled = true): void {
  if (!enabled) return;
  const context = getAudioContext();
  if (!context) return;

  const profile = PROFILES[kind];
  const start = context.currentTime + 0.001;
  const variation = 0.95 + Math.random() * 0.1;

  const source = context.createBufferSource();
  source.buffer = getNoise(context);
  const band = context.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = profile.clickHz * variation;
  band.Q.value = profile.clickQ;
  const click = context.createGain();
  click.gain.setValueAtTime(0.0001, start);
  click.gain.exponentialRampToValueAtTime(profile.clickGain, start + 0.005);
  click.gain.exponentialRampToValueAtTime(0.0001, start + profile.clickDecay);
  source.connect(band).connect(click).connect(context.destination);
  source.start(start);
  source.stop(start + profile.clickDecay + 0.02);

  const body = context.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(profile.bodyHz * 1.7 * variation, start);
  body.frequency.exponentialRampToValueAtTime(profile.bodyHz * variation, start + 0.028);
  const thock = context.createGain();
  thock.gain.setValueAtTime(0.0001, start);
  thock.gain.exponentialRampToValueAtTime(profile.bodyGain, start + 0.008);
  thock.gain.exponentialRampToValueAtTime(0.0001, start + profile.bodyDecay);
  body.connect(thock).connect(context.destination);
  body.start(start);
  body.stop(start + profile.bodyDecay + 0.02);
}
