import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, overlayUrl, parseConfig } from './config';
import { colourwayFor, isPatternedBand } from './yarn';

describe('parseConfig', () => {
  it('parses channel overlays and clamps numbers', () => {
    const config = parseConfig('?platform=kick&channel=%23SomeOne&max=999&ttl=-5');
    expect(config.platform).toBe('kick');
    expect(config.channel).toBe('someone');
    expect(config.maxMessages).toBe(40);
    expect(config.ttlSeconds).toBe(0);
  });
  it('demo mode needs no channel', () => {
    expect(parseConfig('?demo=1').demo).toBe(true);
  });
  it('defaults match the original overlay', () => {
    const config = parseConfig('?demo=1');
    expect(config.gauge).toBe(3.0);
    expect(config.fontSize).toBe(19.5);
    expect(config.knitMs).toBe(900);
    expect(config.unravelMs).toBe(1100);
    expect(config.yarn).toBe('per-user');
    expect(config.backdrop).toBe('transparent');
    expect(config.needles).toBe(true);
    expect(config.bands).toBe(true);
    expect(config.align).toBe('bottom');
    expect(config.motion).toBe('auto');
  });
  it('parses and clamps pattern-book settings', () => {
    const config = parseConfig(
      '?demo=1&gauge=99&font=2&knit=10&unravel=99999&yarn=red-cream&bg=navy' +
      '&needles=0&bands=0&time=1&align=top&motion=full');
    expect(config.gauge).toBe(2.47); // legibility clamp: 13px font caps gauge
    expect(config.fontSize).toBe(13);
    expect(config.knitMs).toBe(150);
    expect(config.unravelMs).toBe(4000);
    expect(config.yarn).toBe('red-cream');
    expect(config.backdrop).toBe('navy');
    expect(config.needles).toBe(false);
    expect(config.bands).toBe(false);
    expect(config.timestamps).toBe(true);
    expect(config.align).toBe('top');
    expect(config.motion).toBe('full');
  });
  it('rejects unknown enum values', () => {
    const config = parseConfig('?demo=1&yarn=plaid&bg=glitter&align=sideways&motion=spin');
    expect(config.yarn).toBe('per-user');
    expect(config.backdrop).toBe('transparent');
    expect(config.align).toBe('bottom');
    expect(config.motion).toBe('auto');
  });
});

describe('overlayUrl', () => {
  it('serializes only non-default settings', () => {
    const url = overlayUrl({ ...DEFAULT_CONFIG, channel: 'someone' }, 'http://localhost:3100');
    expect(url).toBe('http://localhost:3100/?platform=twitch&channel=someone');
  });
  it('round-trips a full pattern', () => {
    const config = {
      ...DEFAULT_CONFIG,
      platform: 'kick' as const,
      channel: 'cozy',
      maxMessages: 6,
      ttlSeconds: 0,
      width: 560,
      fontSize: 22,
      gauge: 4.1,
      knitMs: 1600,
      unravelMs: 700,
      yarn: 'green-cream' as const,
      backdrop: 'cream' as const,
      needles: false,
      bands: false,
      timestamps: true,
      align: 'top' as const,
      motion: 'reduce' as const,
    };
    const url = overlayUrl(config, 'http://localhost:3100');
    expect(parseConfig(new URL(url).search)).toEqual(config);
  });
});

describe('yarn', () => {
  it('assigns a stable colourway per user', () => {
    expect(colourwayFor('myrqyry')).toBe(colourwayFor('myrqyry'));
  });
  it('a named yarn knits everyone from the same ball', () => {
    expect(colourwayFor('anyone', 'red-cream').name).toBe('red-cream');
    expect(colourwayFor('someone_else', 'red-cream').name).toBe('red-cream');
  });
  it('patterned bands are for mods and subs', () => {
    expect(isPatternedBand(['moderator'])).toBe(true);
    expect(isPatternedBand(['subscriber'])).toBe(true);
    expect(isPatternedBand(undefined)).toBe(false);
  });
});
