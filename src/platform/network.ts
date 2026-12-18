/** Tells when the connection comes back. Native builds have no such signal yet. */
export function onOnline(_listener: () => void): () => void {
  return () => {};
}
