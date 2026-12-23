import { describe, expect, it } from 'vitest';
import { parseConfig } from './config';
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
});

describe('yarn', () => {
  it('assigns a stable colourway per user', () => {
    expect(colourwayFor('myrqyry')).toBe(colourwayFor('myrqyry'));
  });
  it('patterned bands are for mods and subs', () => {
    expect(isPatternedBand(['moderator'])).toBe(true);
    expect(isPatternedBand(['subscriber'])).toBe(true);
    expect(isPatternedBand(undefined)).toBe(false);
  });
});
