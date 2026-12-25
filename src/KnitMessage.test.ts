import { describe, expect, it } from 'vitest';
import { createSwatchController } from './KnitMessage';

function createScheduler() {
  let nextId = 1;
  const rafs = new Map<number, FrameRequestCallback>();
  const timers = new Map<number, { cb: () => void; delay: number }>();

  return {
    rafs,
    timers,
    raf: (cb: FrameRequestCallback) => {
      const id = nextId++;
      rafs.set(id, cb);
      return id;
    },
    cancelRaf: (id: number) => {
      rafs.delete(id);
    },
    setTimer: (cb: () => void, delay: number) => {
      const id = nextId++;
      timers.set(id, { cb, delay });
      return id;
    },
    clearTimer: (id: number) => {
      timers.delete(id);
    },
    flushRaf(ts: number) {
      const batch = [...rafs.entries()];
      rafs.clear();
      for (const [, cb] of batch) cb(ts);
    },
    flushTimers() {
      const batch = [...timers.entries()];
      timers.clear();
      for (const [, { cb }] of batch) cb();
    },
  };
}

describe('createSwatchController (E-22 & E-31)', () => {
  it('stops rAF once settled and sleeps on a single timer until unravelAt', () => {
    const sched = createScheduler();
    let epoch = 10_000;
    const renders: Array<{ progress: number; unravelling: boolean }> = [];
    let goneCount = 0;

    const controller = createSwatchController({
      bornAt: 0,
      reducedMotion: false,
      getUnravelAt: () => 55_000,
      getKnitMs: () => 1000,
      getUnravelMs: () => 1000,
      render: (progress, unravelling) => renders.push({ progress, unravelling }),
      onGone: () => goneCount++,
      now: () => epoch,
      perfNow: () => epoch,
      raf: sched.raf,
      cancelRaf: sched.cancelRaf,
      setTimer: sched.setTimer,
      clearTimer: sched.clearTimer,
    });

    controller.start();
    expect(sched.rafs.size).toBe(1);

    // Mid knit-in keeps rAF running.
    sched.flushRaf(500);
    expect(renders.at(-1)).toEqual({ progress: 0.5, unravelling: false });
    expect(sched.rafs.size).toBe(1);
    expect(sched.timers.size).toBe(0);

    // Reaches progress === 1: halts rAF and schedules one timer for 45s.
    sched.flushRaf(1000);
    expect(renders.at(-1)).toEqual({ progress: 1, unravelling: false });
    expect(sched.rafs.size).toBe(0);
    expect(sched.timers.size).toBe(1);
    expect([...sched.timers.values()][0].delay).toBe(45_000);

    // Idle interval performs zero additional renders.
    const countWhileSettled = renders.length;
    sched.flushRaf(20_000);
    expect(renders.length).toBe(countWhileSettled);

    // Timer fires at unravelAt: wakes rAF and unravels to completion.
    epoch = 55_200;
    sched.flushTimers();
    expect(sched.rafs.size).toBe(1);
    sched.flushRaf(46_200);
    expect(renders.at(-1)).toEqual({ progress: 0.8, unravelling: true });

    epoch = 56_100;
    sched.flushRaf(47_100);
    expect(goneCount).toBe(1);
    expect(sched.rafs.size).toBe(0);
    expect(sched.timers.size).toBe(0);
  });

  it('wakes a settled swatch immediately on unravelAt update without recreating the controller', () => {
    const sched = createScheduler();
    let epoch = 10_000;
    let unravelAt = 0; // infinite TTL initially
    const renders: Array<{ progress: number; unravelling: boolean }> = [];
    let goneCount = 0;

    const controller = createSwatchController({
      bornAt: 0,
      reducedMotion: false,
      getUnravelAt: () => unravelAt,
      getKnitMs: () => 500,
      getUnravelMs: () => 500,
      render: (progress, unravelling) => renders.push({ progress, unravelling }),
      onGone: () => goneCount++,
      now: () => epoch,
      perfNow: () => epoch,
      raf: sched.raf,
      cancelRaf: sched.cancelRaf,
      setTimer: sched.setTimer,
      clearTimer: sched.clearTimer,
    });

    controller.start();
    sched.flushRaf(500);
    // Settled with no timer (TTL=0).
    expect(sched.rafs.size).toBe(0);
    expect(sched.timers.size).toBe(0);

    // Moderation/overflow sets unravelAt = now and calls wake().
    unravelAt = epoch;
    epoch += 250;
    controller.wake();
    expect(sched.rafs.size).toBe(1);
    sched.flushRaf(1000);
    expect(renders.at(-1)).toEqual({ progress: 0.5, unravelling: true });

    epoch += 300;
    sched.flushRaf(1300);
    expect(goneCount).toBe(1);
  });

  it('repaints static reducedMotion swatches when late emotes arrive', () => {
    const sched = createScheduler();
    let epoch = 1000;
    let renderCalls = 0;
    let goneCount = 0;

    const controller = createSwatchController({
      bornAt: 0,
      reducedMotion: true,
      getUnravelAt: () => 5000,
      getKnitMs: () => 900,
      getUnravelMs: () => 1100,
      render: () => renderCalls++,
      onGone: () => goneCount++,
      now: () => epoch,
      perfNow: () => epoch,
      raf: sched.raf,
      cancelRaf: sched.cancelRaf,
      setTimer: sched.setTimer,
      clearTimer: sched.clearTimer,
    });

    controller.start();
    expect(renderCalls).toBe(1);
    expect(sched.rafs.size).toBe(0);
    expect(sched.timers.size).toBe(1);

    // Late emote triggers repaintNow while idle.
    controller.repaintNow();
    expect(renderCalls).toBe(2);

    // Expiry removes swatch.
    epoch = 5000;
    sched.flushTimers();
    expect(goneCount).toBe(1);
  });
});
