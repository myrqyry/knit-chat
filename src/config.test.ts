import { describe, expect, it } from 'vitest';
import {
  CONFIG_SCHEMA, DEFAULT_CONFIG, clampConfig, fieldBounds, overlayUrl, parseConfig,
} from './config';
import { COLOURWAYS, colourwayFor, isPatternedBand } from './yarn';

describe('parseConfig', () => {
  it('parses channel overlays and clamps numbers', () => {
    const config = parseConfig('?platform=kick&channel=%23SomeOne&max=999&ttl=-5');
    expect(config.platform).toBe('kick');
    expect(config.channel).toBe('someone');
    expect(config.maxMessages).toBe(40);
    expect(config.ttlSeconds).toBe(0);
  });
  it('parses demo consistently with strict booleans', () => {
    expect(parseConfig('?demo=1').demo).toBe(true);
    expect(parseConfig('?demo=0').demo).toBe(false);
    expect(parseConfig('?demo=false').demo).toBe(false);
    expect(parseConfig('?demo=false', { ...DEFAULT_CONFIG, demo: true }).demo).toBe(false);
  });
  it('defaults match the original overlay', () => {
    const config = parseConfig('?demo=1');
    expect(config.gauge).toBe(3);
    expect(config.fontSize).toBe(20);
    expect(config.knitMs).toBe(900);
    expect(config.unravelMs).toBe(1100);
    expect(config.yarn).toBe('per-user');
    expect(config.stitch).toBe('stockinette');
    expect(config.emoteSnap).toBe('colourwork');
    expect(config.emoteScale).toBe(1);
    expect(config.backdrop).toBe('transparent');
    expect(config.needles).toBe(true);
    expect(config.bands).toBe(true);
    expect(config.align).toBe('bottom');
    expect(config.motion).toBe('auto');
  });
  it('parses and clamps pattern-book settings including stitch and emoteSnap', () => {
    const config = parseConfig(
      '?demo=1&gauge=99&font=2&knit=10&unravel=99999&yarn=red-cream&stitch=garter' +
      '&emoteSnap=yarn&bg=navy&needles=0&bands=0&time=1&align=top&motion=full');
    expect(config.gauge).toBe(2); // legibility clamp: 13px font caps gauge to whole px
    expect(config.fontSize).toBe(13);
    expect(config.knitMs).toBe(150);
    expect(config.unravelMs).toBe(4000);
    expect(config.yarn).toBe('red-cream');
    expect(config.stitch).toBe('garter');
    expect(config.emoteSnap).toBe('yarn');
    expect(config.backdrop).toBe('navy');
    expect(config.needles).toBe(false);
    expect(config.bands).toBe(false);
    expect(config.timestamps).toBe(true);
    expect(config.align).toBe('top');
    expect(config.motion).toBe('full');
  });
  it('rejects unknown enum values', () => {
    const config = parseConfig(
      '?demo=1&yarn=plaid&stitch=crochet&emoteSnap=neon&bg=glitter&align=sideways&motion=spin',
    );
    expect(config.yarn).toBe('per-user');
    expect(config.stitch).toBe('stockinette');
    expect(config.emoteSnap).toBe('colourwork');
    expect(config.emoteScale).toBe(1);
    expect(config.backdrop).toBe('transparent');
    expect(config.align).toBe('bottom');
    expect(config.motion).toBe('auto');
  });
});

describe('CONFIG_SCHEMA, clampConfig & fieldBounds', () => {
  it('re-clamps gauge live when fontSize shrinks', () => {
    const chunky = clampConfig({ fontSize: 26, gauge: 4 });
    expect(chunky.gauge).toBe(4);
    const shrunk = clampConfig({ fontSize: 13 }, chunky);
    expect(shrunk.fontSize).toBe(13);
    expect(shrunk.gauge).toBe(2);
  });

  it('exposes exact schema bounds for SettingsPanel sliders', () => {
    expect(fieldBounds('gauge')).toEqual({
      min: CONFIG_SCHEMA.gauge.min,
      max: CONFIG_SCHEMA.gauge.max,
      step: CONFIG_SCHEMA.gauge.step,
    });
    expect(fieldBounds('fontSize')).toEqual({ min: 13, max: 30, step: 1 });
    expect(fieldBounds('emoteScale')).toEqual({ min: 0.5, max: 3, step: 0.25 });
    expect(fieldBounds('maxMessages')).toEqual({ min: 1, max: 40, step: 1 });
  });

  it('clamps emoteScale to schema bounds', () => {
    expect(parseConfig('?emoteScale=0.1').emoteScale).toBe(0.5);
    expect(parseConfig('?emoteScale=9').emoteScale).toBe(3);
    expect(parseConfig('?emoteScale=1.5').emoteScale).toBe(1.5);
    expect(clampConfig({ emoteScale: 2.25 }).emoteScale).toBe(2.25);
  });
});

describe('overlayUrl', () => {
  it('serializes only non-default settings (omitting default stitch & emoteSnap)', () => {
    const url = overlayUrl({ ...DEFAULT_CONFIG, channel: 'someone' }, 'http://localhost:3100');
    expect(url).toBe('http://localhost:3100/?platform=twitch&channel=someone');
  });
  it('round-trips a full pattern including stitch and emoteSnap', () => {
    const config = {
      ...DEFAULT_CONFIG,
      platform: 'kick' as const,
      channel: 'cozy',
      maxMessages: 6,
      ttlSeconds: 0,
      width: 560,
      fontSize: 22,
      gauge: 4,
      knitMs: 1600,
      unravelMs: 700,
      yarn: 'green-cream' as const,
      stitch: 'seed' as const,
      emoteSnap: 'yarn' as const,
      emoteScale: 1.5,
      backdrop: 'cream' as const,
      needles: false,
      bands: false,
      timestamps: true,
      align: 'top' as const,
      motion: 'reduce' as const,
    };
    const url = overlayUrl(config, 'http://localhost:3100');
    expect(url).toContain('stitch=seed');
    expect(url).toContain('emoteSnap=yarn');
    expect(url).toContain('emoteScale=1.5');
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
  it('expanded palette preserves original 4 colourways and parses new dye IDs', () => {
    expect(COLOURWAYS.length).toBeGreaterThanOrEqual(24);
    expect(new Set(COLOURWAYS.map((c) => c.name)).size).toBe(COLOURWAYS.length);
    expect(COLOURWAYS.slice(0, 4)).toEqual([
      { name: 'cream-navy', bg: '#efe4cc', ink: '#1f3157', accent: '#c63f2c' },
      { name: 'navy-cream', bg: '#1f3157', ink: '#f1e7d0', accent: '#e9a63a' },
      { name: 'red-cream', bg: '#b93a2a', ink: '#f4ead6', accent: '#1d2b4d' },
      { name: 'green-cream', bg: '#2c5a47', ink: '#f1e7d0', accent: '#e7ae45' },
    ]);
    expect(parseConfig('?yarn=terracotta-cream').yarn).toBe('terracotta-cream');
    expect(parseConfig('?yarn=indigo-gold').yarn).toBe('indigo-gold');
    expect(colourwayFor('anyone', 'teal-cream').name).toBe('teal-cream');
  });
});
