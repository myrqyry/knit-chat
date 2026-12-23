import { describe, expect, it } from 'vitest';
import { legibleGauge, parseConfig } from './config';
import { hexToRgb, snapCellColour, type Rgb } from './knitRender';
import { COLOURWAYS } from './yarn';

const creamNavy = COLOURWAYS[0];
const bg = hexToRgb(creamNavy.bg);
const ink = hexToRgb(creamNavy.ink);
const accent = hexToRgb(creamNavy.accent);
const blend = (a: Rgb, b: Rgb, t: number): Rgb =>
  a.map((v, i) => Math.round(v + (b[i] - v) * t)) as Rgb;
const cell = (samples: Array<[Rgb, number]>): Rgb[] =>
  samples.flatMap(([colour, count]) => Array.from({ length: count }, () => colour));

describe('snapCellColour', () => {
  it('knits pure bg when the cell is all background', () => {
    expect(snapCellColour(cell([[bg, 20]]), creamNavy)).toEqual(bg);
  });

  it('lets ink claim a cell on modest coverage (letter dilation)', () => {
    expect(snapCellColour(cell([[bg, 12], [ink, 8]]), creamNavy)).toEqual(ink);
    expect(snapCellColour(cell([[bg, 15], [ink, 5]]), creamNavy)).toEqual(bg);
  });

  it('ignores a single anti-aliased edge sample', () => {
    expect(snapCellColour(cell([[bg, 19], [blend(bg, ink, 0.5), 1]]), creamNavy)).toEqual(bg);
  });

  it('snaps blended edge colours to a pure yarn, never mud', () => {
    const result = snapCellColour(cell([[blend(bg, ink, 0.6), 12], [bg, 8]]), creamNavy);
    expect([bg, ink, accent]).toContainEqual(result);
    expect(result).toEqual(ink);
  });

  it('accent wins its cells; ink wins ties', () => {
    expect(snapCellColour(cell([[bg, 12], [accent, 8]]), creamNavy)).toEqual(accent);
    expect(snapCellColour(cell([[bg, 4], [ink, 8], [accent, 8]]), creamNavy)).toEqual(ink);
  });

  it('keeps emote colours that are far from every yarn', () => {
    const emoteGreen: Rgb = [40, 220, 90];
    const result = snapCellColour(cell([[bg, 10], [emoteGreen, 10]]), creamNavy);
    expect(result).toEqual(emoteGreen);
  });
});

describe('legibleGauge guardrail', () => {
  it('clamps gauge to a legible share of font size', () => {
    expect(legibleGauge(19.5, 3.0)).toBe(3.0);
    expect(legibleGauge(24, 5.6)).toBe(4.56);
    expect(legibleGauge(13, 7)).toBe(2.47);
  });

  it('applies through URL parsing', () => {
    expect(parseConfig('?gauge=7&font=13').gauge).toBe(2.47);
    expect(parseConfig('?gauge=3&font=19.5').gauge).toBe(3);
  });
});
