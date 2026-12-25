import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '@myrqyry/chatbus';
import { OVERFLOW_TAIL_BUFFER, enqueueMessage, type LiveMessage } from './useKnitChat';

const msg = (id: string): ChatMessage => ({
  id,
  platform: 'twitch',
  user: { platform: 'twitch', username: `user_${id}`, displayName: `user_${id}` },
  text: `hello ${id}`,
  fragments: [{ type: 'text', text: `hello ${id}` }],
  timestamp: 1000,
});

describe('enqueueMessage overflow guard (E-02)', () => {
  it('retires oldest active swatches when ttlSeconds > 0 exceeds maxMessages', () => {
    let entries: LiveMessage[] = [];
    const t0 = 10_000;
    for (let i = 0; i < 15; i++) {
      entries = enqueueMessage(entries, msg(`m${i}`), { maxMessages: 12, ttlSeconds: 45 }, t0 + i * 100);
    }
    const now = t0 + 14 * 100;
    const retired = entries.filter((e) => e.unravelAt > 0 && e.unravelAt <= now);
    const active = entries.filter((e) => e.unravelAt === 0 || e.unravelAt > now);
    expect(retired.map((e) => e.message.id)).toEqual(['m0', 'm1', 'm2']);
    expect(active).toHaveLength(12);
    expect(active[0].message.id).toBe('m3');
    expect(active[11].message.id).toBe('m14');
  });

  it('retires oldest active swatches when ttlSeconds === 0', () => {
    let entries: LiveMessage[] = [];
    for (let i = 0; i < 5; i++) {
      entries = enqueueMessage(entries, msg(`z${i}`), { maxMessages: 3, ttlSeconds: 0 }, 5000 + i * 10);
    }
    const now = 5040;
    const retired = entries.filter((e) => e.unravelAt > 0 && e.unravelAt <= now);
    const active = entries.filter((e) => e.unravelAt === 0 || e.unravelAt > now);
    expect(retired.map((e) => e.message.id)).toEqual(['z0', 'z1']);
    expect(active.map((e) => e.message.id)).toEqual(['z2', 'z3', 'z4']);
  });

  it('preserves mid-unravel timestamps and does not let unravelling entries steal active capacity', () => {
    const earlierUnravel = 1000;
    const initial: LiveMessage[] = [
      { message: msg('old-unravelling'), unravelAt: earlierUnravel },
      { message: msg('a1'), unravelAt: 50_000 },
      { message: msg('a2'), unravelAt: 50_000 },
    ];
    const next = enqueueMessage(initial, msg('a3'), { maxMessages: 3, ttlSeconds: 45 }, 2000);
    // old-unravelling stays at its original start time, and all 3 active entries remain active.
    expect(next[0].unravelAt).toBe(earlierUnravel);
    expect(next.slice(1).every((e) => e.unravelAt > 2000)).toBe(true);
  });

  it('enforces a hard cap during extreme bursts by dropping oldest unravelling tail entries', () => {
    let entries: LiveMessage[] = [];
    const maxMessages = 4;
    for (let i = 0; i < 30; i++) {
      entries = enqueueMessage(entries, msg(`b${i}`), { maxMessages, ttlSeconds: 45 }, 1000 + i);
    }
    expect(entries.length).toBeLessThanOrEqual(maxMessages + OVERFLOW_TAIL_BUFFER);
    expect(entries[entries.length - 1].message.id).toBe('b29');
  });
});
