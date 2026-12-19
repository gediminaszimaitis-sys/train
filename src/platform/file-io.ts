/** Picking a text file and saving one. Native builds report "unsupported" until a native version exists. */
export type PickedFile = { name: string; text: string };
export type PickResult = { status: 'picked'; file: PickedFile } | { status: 'cancelled' } | { status: 'unsupported' } | { status: 'error' };
export type SaveMethod = 'share' | 'download';
export type SaveResult = { status: 'done'; method: SaveMethod } | { status: 'cancelled' } | { status: 'unsupported' } | { status: 'error'; detail: string };

export async function pickTextFile(_accept: string): Promise<PickResult> {
  return { status: 'unsupported' };
}
/** Whether the phone can hand a file to its share sheet. */
export function canShareFile(_name: string, _mime: string): boolean {
  return false;
}
/** Must be called straight from a tap: phones refuse sharing and downloads started later. */
export async function saveTextFile(_name: string, _text: string, _mime: string, _method: SaveMethod): Promise<SaveResult> {
  return { status: 'unsupported' };
}
