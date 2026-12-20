/** Copies text. Native builds have no clipboard module yet: they say so, and the caller offers the text on screen. */
export async function copyText(_text: string): Promise<boolean> {
  return false;
}
