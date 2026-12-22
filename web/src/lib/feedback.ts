"use client";

/** Wheel detent feedback: a short vibration (where the browser allows it) and a soft gear click. */

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let lastTick = 0;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Called inside a tap so the click sound is unlocked on phones that wait for a gesture. */
export function primeFeedback() {
  audio();
}

function gearClick(ac: AudioContext) {
  const now = ac.currentTime;
  if (!noise) {
    const frames = Math.floor(ac.sampleRate * 0.03);
    noise = ac.createBuffer(1, frames, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2;
  }

  const out = ac.createGain();
  out.gain.value = 0.35;
  out.connect(ac.destination);

  // The gear "tick": a short, slightly noisy snap...
  const snap = ac.createBufferSource();
  snap.buffer = noise;
  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 2100 + Math.random() * 300;
  band.Q.value = 1.1;
  const snapGain = ac.createGain();
  snapGain.gain.setValueAtTime(0.0001, now);
  snapGain.gain.exponentialRampToValueAtTime(0.22, now + 0.002);
  snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
  snap.connect(band).connect(snapGain).connect(out);
  snap.start(now);
  snap.stop(now + 0.035);

  // ...with a small wooden body so it sounds like a wheel, not a beep.
  const body = ac.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(520, now);
  body.frequency.exponentialRampToValueAtTime(240, now + 0.03);
  const bodyGain = ac.createGain();
  bodyGain.gain.setValueAtTime(0.0001, now);
  bodyGain.gain.exponentialRampToValueAtTime(0.16, now + 0.003);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
  body.connect(bodyGain).connect(out);
  body.start(now);
  body.stop(now + 0.05);

  snap.onended = () => out.disconnect();
}

/** One detent passed: vibrate briefly and play one gear click. */
export function tickFeedback() {
  const now = typeof performance !== "undefined" ? performance.now() : 0;
  if (now - lastTick < 18) return;
  lastTick = now;
  try {
    navigator.vibrate?.(7);
  } catch {
    // Vibration is optional; some browsers block it.
  }
  const ac = audio();
  if (!ac || ac.state === "closed") return;
  gearClick(ac);
}
