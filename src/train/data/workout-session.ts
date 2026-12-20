import { newId } from '../domain/ids';
import type { StoredWorkout } from '../domain/workout-record';
import { cancelWorkout, finishWorkout, type Moved, type WorkoutRepo } from './workout-store';

/**
 * saved: what is on screen is on the phone. saving: a write is on its way. slow: it has taken longer than 1.5 s.
 * failed: the phone's storage said no (it is tried again by itself). taken: another window changed this workout.
 */
export type SessionStatus = 'saved' | 'saving' | 'slow' | 'failed' | 'taken';

export const SLOW_MS = 1500;
const RETRY_MS = [300, 1000, 2500, 5000];

/**
 * One window's way of changing the workout in progress. Every change is applied to `intended` at once (so nothing the owner
 * typed is lost from the screen) and written to the phone's storage in order, newest state last. `stored` is what the
 * storage has confirmed: a set is shown as done ONLY when `stored` says so. If a write is late (even after the 1.5 s
 * limit) and then succeeds, `stored` catches up by itself and the screen and the storage agree again.
 */
export class WorkoutSession {
  stored: StoredWorkout;
  intended: StoredWorkout;
  status: SessionStatus = 'saved';
  private seq = 0;
  private writtenSeq = 0;
  private waiters: { seq: number; resolve: (stored: boolean) => void }[] = [];
  private listeners = new Set<() => void>();
  private running = false;
  private closed = false;
  private mine = new Set<string>();
  private wake: (() => void) | null = null;

  constructor(private repo: WorkoutRepo, record: StoredWorkout, private slowMs: number = SLOW_MS, private retryMs: number[] = RETRY_MS) {
    this.stored = record;
    this.intended = record;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((f) => f());
  }
  private setStatus(s: SessionStatus) {
    if (this.status !== s) {
      this.status = s;
      this.emit();
    }
  }

  /** Changes with every apply and every confirmed write, so a screen that reads the session always sees the latest state. */
  get revision(): number {
    return this.seq * 1_000_000 + this.writtenSeq;
  }

  /** Waits until every change made so far is on the phone. `false`: not possible (the window lost the workout, or the storage does not answer). */
  flush(timeoutMs = 6000): Promise<boolean> {
    if (this.status === 'taken') return Promise.resolve(false);
    if (!this.unconfirmed) return Promise.resolve(true);
    const seq = this.seq;
    const done = new Promise<boolean>((resolve) => this.waiters.push({ seq, resolve }));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    return Promise.race([done, timeout]).finally(() => clearTimeout(timer));
  }

  /** Finishes the workout AFTER every change made before is on the phone (a tick and an immediate "Finish" keep the tick). */
  async finish(endedAt: Date): Promise<Moved> {
    if (!(await this.flush())) return { ok: false, reason: 'unsaved' };
    const r = await finishWorkout(this.repo, this.stored, endedAt);
    if (r.ok) this.adopt(r.record);
    return r;
  }

  async cancel(now: Date): Promise<Moved> {
    if (!(await this.flush())) return { ok: false, reason: 'unsaved' };
    const r = await cancelWorkout(this.repo, this.stored, now);
    if (r.ok) this.adopt(r.record);
    return r;
  }

  private adopt(record: StoredWorkout) {
    this.stored = record;
    this.intended = record;
    this.closed = true; // this workout is over: nothing is written to it from here
    this.emit();
  }

  /** Some change is not on the phone yet. */
  get unconfirmed(): boolean {
    return this.writtenSeq < this.seq;
  }

  /** Changes the workout. Resolves `true` when a write that holds the change has been confirmed, `false` if the window lost the workout. */
  apply(change: (w: StoredWorkout) => StoredWorkout): Promise<boolean> {
    if (this.status === 'taken' || this.closed) return Promise.resolve(false);
    this.intended = change(this.intended);
    const seq = ++this.seq;
    const done = new Promise<boolean>((resolve) => this.waiters.push({ seq, resolve }));
    this.emit();
    void this.pump();
    return done;
  }

  /** Try again now (after "failed"). */
  retry(): void {
    this.wake?.();
    void this.pump();
  }

  /** Another window changed the workout and this one chose to take it over: read it again and go on from it. */
  async reload(): Promise<void> {
    const cur = await this.repo.get(this.stored.id);
    if (!cur) return;
    this.stored = cur;
    this.intended = cur;
    this.writtenSeq = this.seq;
    this.settle(this.seq, false);
    this.status = 'saved';
    this.emit();
  }

  close(): void {
    this.closed = true;
    this.wake?.();
  }

  private settle(upTo: number, value: boolean) {
    const rest: typeof this.waiters = [];
    for (const w of this.waiters) {
      if (w.seq <= upTo) w.resolve(value);
      else rest.push(w);
    }
    this.waiters = rest;
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    let attempt = 0;
    try {
      while (!this.closed && this.writtenSeq < this.seq && this.status !== 'taken') {
        const snap = this.intended;
        const snapSeq = this.seq;
        const writeId = newId();
        this.mine.add(writeId);
        this.setStatus('saving');
        const slow = setTimeout(() => this.status === 'saving' && this.setStatus('slow'), this.slowMs);
        try {
          const r = await this.repo.write(snap, this.stored.version, writeId);
          clearTimeout(slow);
          if (r.ok) {
            this.stored = r.record;
            this.writtenSeq = snapSeq;
            attempt = 0;
            this.settle(snapSeq, true);
            this.setStatus(this.writtenSeq < this.seq ? 'saving' : 'saved');
            this.emit();
          } else if (r.current && this.mine.has(r.current.writeId)) {
            // an earlier try of ours that looked like a failure had in fact landed: go on from it
            this.stored = r.current;
            this.emit();
          } else {
            this.setStatus('taken');
            this.settle(this.seq, false);
          }
        } catch {
          clearTimeout(slow);
          this.setStatus('failed');
          const wait = this.retryMs[Math.min(attempt++, this.retryMs.length - 1)];
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, wait);
            this.wake = () => {
              clearTimeout(t);
              resolve();
            };
          });
          this.wake = null;
        }
      }
    } finally {
      this.running = false;
    }
  }
}
