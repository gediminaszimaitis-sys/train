import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { SketchProvider, useSketch } from '@/train/data/sketch-store';
import { DEFAULT_WEIGHT_STEP_KG } from '@/train/domain/weight-step';

const wrapper = ({ children }: { children: ReactNode }) => <SketchProvider>{children}</SketchProvider>;

describe('weight step per exercise', () => {
  it('starts at 1.25 kg for every exercise', async () => {
    const { result } = await renderHook(() => useSketch(), { wrapper });
    expect(Object.values(result.current.state.stepByExercise).every((v) => v === DEFAULT_WEIGHT_STEP_KG)).toBe(true);
  });

  it('a change applies only to that exercise', async () => {
    const { result } = await renderHook(() => useSketch(), { wrapper });
    await act(async () => result.current.setStep('chest-press-machine', 2.5));
    expect(result.current.state.stepByExercise['chest-press-machine']).toBe(2.5);
    expect(result.current.state.stepByExercise['shoulder-press-db']).toBe(1.25);
  });

  it('refuses a step that is not in the list', async () => {
    const { result } = await renderHook(() => useSketch(), { wrapper });
    await act(async () => result.current.setStep('chest-press-machine', 3));
    expect(result.current.state.stepByExercise['chest-press-machine']).toBe(1.25);
  });
});

describe('the − / + bar', () => {
  const setup = async () => {
    const hook = await renderHook(() => useSketch(), { wrapper });
    await act(async () => hook.result.current.start('push'));
    const ex = () => hook.result.current.state.draft!.exercises;
    return { ...hook, ex };
  };

  it('only one bar is open in the whole workout', async () => {
    const { result, ex } = await setup();
    const [a, b] = ex();
    await act(async () => result.current.openBar({ key: a.key, setId: a.sets[0].id, field: 'weight' }));
    await act(async () => result.current.openBar({ key: b.key, setId: b.sets[1].id, field: 'reps' }));
    expect(result.current.state.bar).toEqual({ key: b.key, setId: b.sets[1].id, field: 'reps' });
  });

  it('stays open while the buttons are used and closes when the set is ticked', async () => {
    const { result, ex } = await setup();
    const a = ex()[0];
    const bar = { key: a.key, setId: a.sets[0].id, field: 'weight' as const };
    await act(async () => result.current.openBar(bar));
    await act(async () => result.current.updateSet(a.key, a.sets[0].id, { weight: 61.25 }));
    expect(result.current.state.bar).toEqual(bar);
    await act(async () => result.current.toggleSet(a.key, a.sets[0].id));
    expect(result.current.state.bar).toBeNull();
  });
});
