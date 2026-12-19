/** Tells when the connection comes back. Native builds have no such signal yet. */
export function onOnline(_listener: () => void): () => void {
  return () => {};
}

/** The device says it has no connection (airplane mode, no signal). `true` does not promise a working connection. */
export function isOnline(): boolean {
  return true;
}
