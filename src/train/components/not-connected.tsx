import { TrainScreenState as ScreenState } from '@/train/components/train-screen-state';
import { trainLt as lt } from '../i18n/lt';

/** This build has no database address: there is nothing to show or record. (The old made-up sketch screens are gone.) */
export function NotConnected() {
  return <ScreenState kind="empty" icon="klaida" title={lt.notConnected.title} hint={lt.notConnected.hint} />;
}
