/** Native builds have one window: the lock is always ours. */
export type Hold = { release: () => void };

export async function acquireExclusive(_name: string, _opts?: { steal?: boolean }): Promise<Hold | null> {
  return { release: () => undefined };
}

/** Called when another window takes the lock away from this one. */
export function onExclusiveLost(_name: string, _fn: () => void): () => void {
  return () => undefined;
}
