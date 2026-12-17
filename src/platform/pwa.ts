/** Installed-app updates. Native builds have no service worker, so everything here is a no-op. */
export type UpdateCheck = "available" | "none" | "unsupported" | "error";

export function registerServiceWorker(): void {}
export function subscribeUpdate(
  _listener: (available: boolean) => void,
): () => void {
  return () => {};
}
export async function checkForUpdate(): Promise<UpdateCheck> {
  return "unsupported";
}
export function applyUpdate(): void {}
export async function getRunningVersion(): Promise<string | null> {
  return null;
}
