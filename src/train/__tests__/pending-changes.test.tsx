import { render, screen } from '@testing-library/react-native';

import { emptyQueue, enqueue, routineChain, type QueueDoc } from '../domain/change-queue';
import type { SavePayload } from '../domain/routines';
import { PendingChanges } from '../components/pending-changes';
import { trainLt as lt } from '../i18n/lt';

jest.mock('@/components/icon', () => jest.requireActual('@/train/test-support/icon-probe').iconModule);

const R = '00000000-0000-4000-8000-0000000000a1';
const doc = (): QueueDoc =>
  enqueue(emptyQueue(), {
    kind: 'routine', chain: routineChain(R), target: R, serverRevision: 1, createdAt: '2026-12-22T08:00:00.000Z', newId: () => '00000000-0000-4000-8000-000000000001',
    make: (b, c): SavePayload => ({ change_id: c, base_revision: b, routine: { id: R, name: 'A', position: 0 }, exercises: [] }),
  }).queue;

let mockState: { doc: QueueDoc; durable: boolean; sending: boolean; flush: () => Promise<void> };
jest.mock('../data/change-queue', () => ({ useChangeQueue: () => mockState }));

const describe_ = () => ({ title: 'A', mine: '', theirs: null, conflictTitle: '', conflictBody: '', mineLabel: '', theirsLabel: '', keepMine: '', keepTheirs: '' });

describe('waiting changes', () => {
  test('a phone that keeps nothing says the changes vanish when the app is closed', async () => {
    mockState = { doc: doc(), durable: false, sending: false, flush: async () => undefined };
    await render(<PendingChanges scope="routines" describe={describe_} />);
    expect(screen.getByText(lt.queue.waitingTitle(1))).toBeTruthy();
    expect(screen.getByText(lt.queue.notDurable)).toBeTruthy();
    expect(screen.getByTestId('icon:ispejimas')).toBeTruthy();
  });
  test('a durable store shows no such warning', async () => {
    mockState = { doc: doc(), durable: true, sending: false, flush: async () => undefined };
    await render(<PendingChanges scope="routines" describe={describe_} />);
    expect(screen.queryByText(lt.queue.notDurable)).toBeNull();
  });
});
