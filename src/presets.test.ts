import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, overlayUrl, parseConfig } from './config';
import {
  BUILTIN_PATTERNS, applyPattern, deletePattern, exportPatternJson,
  importPatternJson, makeUserPattern, parseStoredPatterns, renamePattern,
  sanitizeStyle, serializePatterns, styleFromConfig, styleMatches,
} from './presets';

describe('builtin patterns', () => {
  it('has characterful patterns with in-range styles', () => {
    expect(BUILTIN_PATTERNS.map((p) => p.name)).toEqual([
      'Cozy Default', 'Chunky Scarf', 'Fine Lace',
      'Fair Isle Night', 'Speed Knit', 'Slow Sunday',
    ]);
    for (const pattern of BUILTIN_PATTERNS) {
      expect(sanitizeStyle(pattern.style)).toEqual(pattern.style);
    }
  });
  it('cozy default is the default style', () => {
    expect(BUILTIN_PATTERNS[0].style).toEqual(styleFromConfig(DEFAULT_CONFIG));
  });
});

describe('applyPattern', () => {
  it('restyles without touching the connection', () => {
    const config = {
      ...DEFAULT_CONFIG, platform: 'kick' as const, channel: 'cozy', panel: true,
    };
    const chunky = BUILTIN_PATTERNS.find((p) => p.id === 'chunky-scarf')!;
    const applied = applyPattern(config, chunky.style);
    expect(applied.platform).toBe('kick');
    expect(applied.channel).toBe('cozy');
    expect(applied.panel).toBe(true);
    expect(applied.gauge).toBe(4);
    expect(styleMatches(applied, chunky.style)).toBe(true);
    // A tweak after applying reads as modified.
    expect(styleMatches({ ...applied, gauge: 3 }, chunky.style)).toBe(false);
    // And the OBS URL carries the pattern, channel intact.
    const url = overlayUrl(applied, 'http://localhost:3100');
    expect(parseConfig(new URL(url).search)).toEqual({ ...applied, panel: false });
  });
});

describe('user patterns', () => {
  it('round-trips through versioned storage', () => {
    const mine = makeUserPattern('  Stream night  ',
      { ...DEFAULT_CONFIG, gauge: 3, backdrop: 'navy' }, 1234);
    expect(mine.name).toBe('Stream night');
    const restored = parseStoredPatterns(serializePatterns([mine]));
    expect(restored).toEqual([mine]);
  });
  it('rejects corrupt or foreign storage', () => {
    expect(parseStoredPatterns(null)).toEqual([]);
    expect(parseStoredPatterns('not json')).toEqual([]);
    expect(parseStoredPatterns('{"version":2,"patterns":[]}')).toEqual([]);
    expect(parseStoredPatterns('{"version":1,"patterns":[{"id":1}]}')).toEqual([]);
  });
  it('sanitizes stored styles', () => {
    const raw = JSON.stringify({
      version: 1,
      patterns: [{
        id: 'x', name: 'Wild', createdAt: 1,
        style: { gauge: 99, yarn: 'plaid', stitch: 'crochet', emoteSnap: 'invalid', channel: 'sneaky' },
      }],
    });
    const [pattern] = parseStoredPatterns(raw);
    expect(pattern.style.gauge).toBe(3); // sanitized, then legibility-clamped to whole px
    expect(pattern.style.yarn).toBe('per-user');
    expect(pattern.style.stitch).toBe('stockinette');
    expect(pattern.style.emoteSnap).toBe('colourwork');
    expect(pattern.style).not.toHaveProperty('channel');
  });
  it('renames and deletes', () => {
    const a = makeUserPattern('A', DEFAULT_CONFIG, 1);
    const b = makeUserPattern('B', DEFAULT_CONFIG, 2);
    expect(renamePattern([a, b], a.id, ' A2 ')[0].name).toBe('A2');
    expect(renamePattern([a], a.id, '   ')).toEqual([a]);
    expect(deletePattern([a, b], a.id)).toEqual([b]);
  });
});

describe('export/import', () => {
  it('round-trips a pattern as JSON', () => {
    const night = BUILTIN_PATTERNS.find((p) => p.id === 'fair-isle-night')!;
    const json = exportPatternJson(night.name, night.style);
    expect(json).not.toContain('channel');
    expect(importPatternJson(json)).toEqual({ name: night.name, style: night.style });
  });
  it('rejects non-patterns', () => {
    expect(() => importPatternJson('nope')).toThrow(/not valid JSON/);
    expect(() => importPatternJson('{"kind":"other"}')).toThrow(/not a KnitChat pattern/);
    expect(() => importPatternJson(
      '{"kind":"knit-chat-pattern","version":9,"style":{}}',
    )).toThrow(/Unsupported pattern version/);
  });
});
