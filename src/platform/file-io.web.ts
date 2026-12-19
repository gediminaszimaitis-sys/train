import type { PickResult, SaveMethod, SaveResult } from './file-io';

export type { PickedFile, PickResult, SaveMethod, SaveResult } from './file-io';

/** Opens the phone's file chooser. A chooser closed with no file reports "cancelled" (where the browser tells us). */
export function pickTextFile(accept: string): Promise<PickResult> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.setAttribute('aria-label', 'file');
    input.style.position = 'fixed';
    input.style.left = '-1000px';
    let settled = false;
    const done = (r: PickResult) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(r);
    };
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      if (!f) return done({ status: 'cancelled' });
      f.text().then(
        (text) => done({ status: 'picked', file: { name: f.name, text } }),
        () => done({ status: 'error' }),
      );
    });
    input.addEventListener('cancel', () => done({ status: 'cancelled' }));
    document.body.appendChild(input);
    input.click();
  });
}

function asFile(name: string, text: string, mime: string): File {
  return new File([text], name, { type: mime });
}

export function canShareFile(name: string, mime: string): boolean {
  try {
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    return typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [asFile(name, '{}', mime)] });
  } catch {
    return false;
  }
}

export async function saveTextFile(name: string, text: string, mime: string, method: SaveMethod): Promise<SaveResult> {
  try {
    if (method === 'share') {
      if (!canShareFile(name, mime)) return { status: 'unsupported' };
      await navigator.share({ files: [asFile(name, text, mime)], title: name });
      return { status: 'done', method };
    }
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { status: 'done', method };
  } catch (e) {
    const n = (e as { name?: string }).name;
    if (n === 'AbortError') return { status: 'cancelled' };
    return { status: 'error', detail: n ?? 'unknown' };
  }
}
