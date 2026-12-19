/** While `active`, closing or reloading the page asks first (web only; a phone app has no such thing). Returns what undoes it. */
export function warnBeforeUnload(_active: boolean): () => void {
  return () => undefined;
}
