import { describe, expect, it } from 'vitest';
import { boustrophedonCoord, toneRgb } from './knitRender';
import {
  STITCH_BODY_FONT_5X9,
  STITCH_BODY_HEIGHT,
  STITCH_FONT_WIDTH,
  isStitchBodyFontSupported,
  isStitchFontSupported,
  measureStitchTextCols,
  stampStitchBodyText,
  stampStitchText,
} from './stitchFont';

describe('5x7 stitch font', () => {
  it('supports ASCII uppercase letters, digits, and basic punctuation', () => {
    expect(isStitchFontSupported("myrqyry_99-test.:!? '")).toBe(true);
    expect(isStitchFontSupported('')).toBe(false);
    expect(isStitchFontSupported('café')).toBe(false);
    expect(isStitchFontSupported('user🧶')).toBe(false);
  });

  it('measures text width in stitch columns including 1-col inter-glyph gaps', () => {
    expect(measureStitchTextCols('')).toBe(0);
    expect(measureStitchTextCols('A')).toBe(5);
    expect(measureStitchTextCols('AB')).toBe(11);
    expect(measureStitchTextCols('ABC')).toBe(17);
  });

  it('stamps cells within bounds and rejects out-of-bounds or unsupported text', () => {
    const stamped: Array<[number, number]> = [];
    const ok = stampStitchText('A', 2, 1, 10, 10, (r, c) => stamped.push([r, c]));
    expect(ok).toBe(true);
    expect(stamped.length).toBeGreaterThan(0);
    expect(stamped.every(([r, c]) => r >= 1 && r < 8 && c >= 2 && c < 7)).toBe(true);

    // Rejects when fewer than 7 rows are available
    const tooShort: Array<[number, number]> = [];
    expect(stampStitchText('A', 0, 0, 10, 6, (r, c) => tooShort.push([r, c]))).toBe(false);
    expect(tooShort).toHaveLength(0);

    // Rejects Unicode fallback
    expect(stampStitchText('🧶', 0, 0, 20, 10, () => {})).toBe(false);
  });
});

describe('5x9 stitch body font', () => {
  it('supports printable ASCII uppercase, lowercase, digits, and punctuation while rejecting Unicode/emoji', () => {
    expect(isStitchBodyFontSupported("Hello, world! 0123456789 (test) [ok] $5 #1 @hi; 'q'")).toBe(true);
    expect(isStitchBodyFontSupported('')).toBe(false);
    expect(isStitchBodyFontSupported('café')).toBe(false);
    expect(isStitchBodyFontSupported('knit 🧶')).toBe(false);
    expect(isStitchBodyFontSupported('こんにちは')).toBe(false);
  });

  it('defines every glyph as an exact 9x5 matrix and stamps descenders into rows 7..8', () => {
    for (const [, rows] of Object.entries(STITCH_BODY_FONT_5X9)) {
      expect(rows).toHaveLength(STITCH_BODY_HEIGHT);
      for (const row of rows) {
        expect(row).toHaveLength(STITCH_FONT_WIDTH);
      }
    }
    for (const ch of ['g', 'j', 'p', 'q', 'y']) {
      const cells: Array<[number, number]> = [];
      expect(stampStitchBodyText(ch, 1, 2, 10, 12, (r, c) => cells.push([r, c]))).toBe(true);
      expect(cells.some(([r]) => r >= 9)).toBe(true); // rows 2+7=9, 2+8=10
    }
    // Rejects when fewer than 9 rows fit
    expect(stampStitchBodyText('g', 0, 0, 10, 8, () => {})).toBe(false);
  });
});

describe('boustrophedonCoord', () => {
  it('alternates column direction across consecutive rows', () => {
    // Even row (0): right-to-left
    expect(boustrophedonCoord(0, 4)).toEqual({ row: 0, col: 3 });
    expect(boustrophedonCoord(3, 4)).toEqual({ row: 0, col: 0 });
    // Odd row (1): left-to-right
    expect(boustrophedonCoord(4, 4)).toEqual({ row: 1, col: 0 });
    expect(boustrophedonCoord(7, 4)).toEqual({ row: 1, col: 3 });
    // Even row (2): right-to-left again
    expect(boustrophedonCoord(8, 4)).toEqual({ row: 2, col: 3 });
  });
});

describe('toneRgb', () => {
  it('hue-shifts shadows toward cool-warm tint instead of uniform grey', () => {
    const base: [number, number, number] = [200, 200, 200];
    const shadow = toneRgb(base, -0.5);
    // SHADOW_TINT = [0.42, 0.3, 0.38] -> red > blue > green in shadow
    expect(shadow[0]).toBeGreaterThan(shadow[2]);
    expect(shadow[2]).toBeGreaterThan(shadow[1]);
  });

  it('lifts highlights toward white and clamps within [0, 255]', () => {
    const highlight = toneRgb([100, 120, 140], 0.5);
    expect(highlight[0]).toBeGreaterThan(100);
    expect(highlight[1]).toBeGreaterThan(120);
    expect(highlight[2]).toBeGreaterThan(140);
    expect(highlight.every((v) => v >= 0 && v <= 255)).toBe(true);
  });
});
