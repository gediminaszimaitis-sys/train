/**
 * A tiny signal between screens: "this list changed on the server". The tab screens stay mounted, so a screen that
 * is not in front must still re-read when another one saved, archived, restored or imported something.
 */
export type Topic = 'routines' | 'settings' | 'history' | 'suggestions';

const listeners = new Set<(t: Topic) => void>();

export function notifyChanged(topic: Topic): void {
  for (const l of [...listeners]) l(topic);
}

export function onChanged(fn: (t: Topic) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
