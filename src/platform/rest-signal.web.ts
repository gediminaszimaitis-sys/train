type Ctor = typeof AudioContext;
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    if (ctx) return ctx;
    const C: Ctor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    return ctx;
  } catch {
    return null;
  }
}

/** Called from a touch (ticking a set): the browser only lets sound start after one. A failure is swallowed: the set is recorded anyway. */
export function prepareSound(): void {
  try {
    void audio()?.resume().catch(() => undefined);
  } catch {
    // no sound is not a reason to stop recording
  }
}

/** A short double beep at once. Silent when the device cannot play it. */
export function playBeep(): void {
  try {
    const c = audio();
    if (!c) return;
    void c.resume().then(() => {
      for (const delay of [0, 0.5]) {
        const t = c.currentTime + delay;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
        osc.connect(gain).connect(c.destination);
        osc.start(t);
        osc.stop(t + 0.45);
      }
    }).catch(() => undefined);
  } catch {
    // ignored: a broken sound never blocks anything
  }
}

export function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // preferences that cannot be kept simply stay at their default next time
  }
}
