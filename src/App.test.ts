import { describe, expect, it } from 'vitest';
import { initialPanelOpen } from './App';

describe('initialPanelOpen', () => {
  it('opens the panel on the bare setup URL', () => {
    expect(initialPanelOpen('')).toBe(true);
    expect(initialPanelOpen('?platform=kick')).toBe(true);
  });

  it('keeps the panel hidden for direct OBS overlay URLs', () => {
    expect(initialPanelOpen('?channel=myrqyry')).toBe(false);
    expect(initialPanelOpen('?demo=1')).toBe(false);
    expect(initialPanelOpen('?platform=kick&channel=myrqyry')).toBe(false);
  });

  it('opens the panel when explicitly requested via panel=1', () => {
    expect(initialPanelOpen('?channel=myrqyry&panel=1')).toBe(true);
    expect(initialPanelOpen('?demo=1&panel=1')).toBe(true);
  });
});
