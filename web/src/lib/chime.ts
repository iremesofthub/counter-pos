/** Two short rising notes. */
export function chime(audio: AudioContext) {
  [660, 880].forEach((frequency, i) => {
    const start = audio.currentTime + i * 0.18;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.2, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.4);
  });
}

/** A repeating call-bell ring: two notes that loop until a waiter answers.
 * Designed to be called on an interval while a table call is still "new". */
export function ring(audio: AudioContext) {
  const now = audio.currentTime;
  [1046, 784].forEach((frequency, i) => {
    const start = now + i * 0.2;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.18, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.55);
  });
}
