export function warnBeforeUnload(active: boolean): () => void {
  if (!active || typeof window === 'undefined') return () => undefined;
  const handler = (e: BeforeUnloadEvent) => {
    e.preventDefault();
    e.returnValue = '';
  };
  window.addEventListener('beforeunload', handler);
  return () => window.removeEventListener('beforeunload', handler);
}
