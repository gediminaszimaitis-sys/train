/**
 * "The workouts on the phone changed": inside this window at once, and in every other window of the app through a
 * BroadcastChannel (where the browser has one), so each window shows what is really stored.
 */
const listeners = new Set<() => void>();
type Channel = { postMessage: (m: unknown) => void; onmessage: ((e: unknown) => void) | null; unref?: () => void };
let channel: Channel | null | undefined;

function chan(): Channel | null {
  if (channel !== undefined) return channel;
  const C = (globalThis as { BroadcastChannel?: new (name: string) => Channel }).BroadcastChannel;
  channel = C ? new C('train-workouts') : null;
  if (channel) {
    channel.onmessage = () => listeners.forEach((l) => l());
    channel.unref?.(); // node (tests): an open channel must not keep the process alive; browsers have no such method
  }
  return channel;
}

export function notifyWorkouts(): void {
  listeners.forEach((l) => l());
  try {
    chan()?.postMessage('changed');
  } catch {
    // a closed channel: the other windows will see the change when they next look
  }
}

export function onWorkouts(fn: () => void): () => void {
  chan();
  listeners.add(fn);
  return () => listeners.delete(fn);
}
