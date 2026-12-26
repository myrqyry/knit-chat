import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { legibleGauge, parseConfig, type StitchPattern } from './config';
import { demoMessage } from './demo';
import {
  DYE_LOT_STEPS,
  EXPANDED_YARN_PALETTE,
  STITCH_REGISTRY,
  applyReliefShadows,
  drawStitchPrimitive,
  getSpriteCacheStats,
  hexToRgb,
  layoutCard,
  nearestYarnDye,
  quantizeColourworkRgb,
  quantizeDyeLot,
  renderKnit,
  resetSpriteCaches,
  snapCellColour,
  snapColourworkCell,
  toneRgb,
  type KnitCard,
  type Rgb,
} from './knitRender';
import { COLOURWAYS } from './yarn';

const httpsUrl = (path: string) => ['https:', '', 'emote.test', path].join('/');

const creamNavy = COLOURWAYS[0];
const bg = hexToRgb(creamNavy.bg);
const ink = hexToRgb(creamNavy.ink);
const accent = hexToRgb(creamNavy.accent);
const blend = (a: Rgb, b: Rgb, t: number): Rgb =>
  a.map((v, i) => Math.round(v + (b[i] - v) * t)) as Rgb;
const cell = (samples: Array<[Rgb, number]>): Rgb[] =>
  samples.flatMap(([colour, count]) => Array.from({ length: count }, () => colour));

/** Minimal fake Canvas2D environment for deterministic Node render tests. */
function installMockDocument(options?: { fillRgb?: Rgb }) {
  const createdCanvases: FakeCanvas[] = [];

  class FakeContext2D {
    fillStyle: unknown = '#000';
    strokeStyle: unknown = '#000';
    lineWidth = 1;
    lineCap = 'butt';
    lineJoin = 'miter';
    font = '';
    textBaseline = 'alphabetic';
    textAlign = 'left';
    letterSpacing = '0px';
    ops: string[] = [];
    drawImageCalls = 0;

    constructor(public shouldThrowGetImageData = false) {}

    scale() {}
    translate() {}
    setTransform() {}
    save() {}
    restore() {}
    clearRect() {}
    fillRect() {}
    beginPath() { this.ops.push('beginPath'); }
    closePath() { this.ops.push('closePath'); }
    moveTo() { this.ops.push('moveTo'); }
    lineTo() { this.ops.push('lineTo'); }
    quadraticCurveTo() { this.ops.push('quadraticCurveTo'); }
    bezierCurveTo() { this.ops.push('bezierCurveTo'); }
    arc() { this.ops.push('arc'); }
    ellipse() { this.ops.push('ellipse'); }
    roundRect() { this.ops.push('roundRect'); }
    fill() { this.ops.push('fill'); }
    stroke() { this.ops.push('stroke'); }
    fillText() {}
    measureText(text: string) { return { width: text.length * 8 }; }
    createLinearGradient() { return { addColorStop() {} }; }
    drawImage() { this.drawImageCalls++; }
    getImageData(_x: number, _y: number, w: number, h: number) {
      if (this.shouldThrowGetImageData) {
        throw new DOMException('The canvas has been tainted by cross-origin data.', 'SecurityError');
      }
      const data = new Uint8ClampedArray(w * h * 4);
      const fill = options?.fillRgb ?? bg;
      for (let i = 0; i < data.length; i += 4) {
        data[i] = fill[0];
        data[i + 1] = fill[1];
        data[i + 2] = fill[2];
        data[i + 3] = 255;
      }
      return { data, width: w, height: h };
    }
  }

  class FakeCanvas {
    width = 300;
    height = 150;
    private ctx: FakeContext2D | null = null;
    getContext() {
      if (!this.ctx) this.ctx = new FakeContext2D(false);
      return this.ctx;
    }
  }

  const prevDoc = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).document = {
    createElement(tag: string) {
      if (tag !== 'canvas') throw new Error(`Unexpected tag ${tag}`);
      const c = new FakeCanvas();
      createdCanvases.push(c);
      return c;
    },
  };

  return {
    FakeCanvas,
    FakeContext2D,
    createdCanvases,
    restore() {
      if (prevDoc === undefined) {
        delete (globalThis as Record<string, unknown>).document;
      } else {
        (globalThis as Record<string, unknown>).document = prevDoc;
      }
    },
  };
}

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
  it('clamps gauge to a legible whole-pixel share of font size', () => {
    expect(legibleGauge(20, 3)).toBe(3);
    expect(legibleGauge(24, 6)).toBe(4);
    expect(legibleGauge(13, 7)).toBe(2);
  });

  it('applies through URL parsing', () => {
    expect(parseConfig('?gauge=7&font=13').gauge).toBe(2);
    expect(parseConfig('?gauge=3&font=20').gauge).toBe(3);
  });
});

describe('E-01 leg() stitch curve geometry', () => {
  it('calls moveTo before every quadraticCurveTo in knit stitch legs', () => {
    const env = installMockDocument();
    try {
      const c = new env.FakeCanvas();
      const ctx = c.getContext();
      drawStitchPrimitive(ctx as unknown as CanvasRenderingContext2D, ink, 3.6, 3.3, 0, 'knit');

      let seenBegin = false;
      let seenMoveAfterBegin = false;
      let curves = 0;
      for (const op of ctx.ops) {
        if (op === 'beginPath') {
          seenBegin = true;
          seenMoveAfterBegin = false;
        } else if (op === 'moveTo') {
          seenMoveAfterBegin = true;
        } else if (op === 'quadraticCurveTo') {
          curves++;
          expect(seenBegin).toBe(true);
          expect(seenMoveAfterBegin).toBe(true);
        }
      }
      expect(curves).toBe(6); // 2 occlusion + 2 legs + 2 highlights
    } finally {
      env.restore();
    }
  });
});

describe('E-21 dye-lot sprite quantization', () => {
  beforeEach(() => resetSpriteCaches());
  afterEach(() => resetSpriteCaches());

  it('quantizes continuous tones into discrete DYE_LOT_STEPS', () => {
    for (const step of DYE_LOT_STEPS) {
      expect(quantizeDyeLot(step)).toBe(step);
    }
    expect(quantizeDyeLot(0.955)).toBe(0.97);
    expect(quantizeDyeLot(0.999)).toBe(1.0);
    expect(quantizeDyeLot(1.045)).toBe(1.03);
  });

  it('renders 12 mixed-colourway demo swatches with zero cache clears and bounded yarn sprites', () => {
    const env = installMockDocument();
    try {
      for (let i = 0; i < 12; i++) {
        const message = demoMessage(i);
        const card = layoutCard(message, 424, {
          fontSize: 19.5,
          gauge: 3.0,
          yarn: 'per-user',
          bands: true,
          timestamps: false,
        });
        const flat = document.createElement('canvas');
        flat.width = card.width * 2;
        flat.height = card.height * 2;
        const out = document.createElement('canvas');
        out.width = card.width;
        out.height = card.height + 26;
        renderKnit(
          out.getContext('2d')!,
          flat,
          card,
          1,
          false,
          0,
          { gauge: 3.0, needles: true, stitch: 'stockinette', emoteSnap: 'colourwork', dpr: 1 },
        );
      }
      const stats = getSpriteCacheStats();
      expect(stats.yarnClears).toBe(0);
      expect(stats.yarnEvictions).toBe(0);
      expect(stats.yarnSize).toBeLessThanOrEqual(450);
    } finally {
      env.restore();
    }
  });
});

describe('E-23 completed-row backing bitmap cache', () => {
  beforeEach(() => resetSpriteCaches());
  afterEach(() => resetSpriteCaches());

  it('bakes completed rows incrementally and blits them in one drawImage per frame', () => {
    const env = installMockDocument();
    try {
      const card = layoutCard(demoMessage(3), 360, {
        fontSize: 19.5,
        gauge: 3.0,
        yarn: 'cream-navy',
        bands: true,
        timestamps: false,
      });
      const flat = document.createElement('canvas');
      flat.width = card.width * 2;
      flat.height = card.height * 2;
      const out = document.createElement('canvas');
      out.width = card.width;
      out.height = card.height + 26;
      const outCtx = out.getContext('2d')! as unknown as { drawImageCalls: number };

      const cols = Math.ceil(card.width / 3.0);
      const rows = Math.ceil(card.height / (3.0 * (3.3 / 3.6)));
      const totalStitches = cols * rows;

      // Full knit-in frame at progress=1 should blit rowsCanvas in a single drawImage on target ctx.
      renderKnit(
        out.getContext('2d')!,
        flat,
        card,
        1,
        false,
        0,
        { gauge: 3.0, needles: false, dpr: 1 },
      );
      expect(outCtx.drawImageCalls).toBe(1);

      // Subsequent unravel frames reuse baked rowsCanvas: <= 1 blit + < cols partial stitches per frame.
      outCtx.drawImageCalls = 0;
      const unravelSteps = [0.85, 0.7, 0.55, 0.4, 0.25];
      for (const p of unravelSteps) {
        renderKnit(
          out.getContext('2d')!,
          flat,
          card,
          p,
          true,
          100,
          { gauge: 3.0, needles: false, dpr: 1 },
        );
      }
      const uncachedEstimate = unravelSteps.reduce((sum, p) => sum + Math.floor(totalStitches * p), 0);
      expect(outCtx.drawImageCalls).toBeLessThan(uncachedEstimate / 10);
    } finally {
      env.restore();
    }
  });
});

describe('E-33 tainted-canvas CORS fallback', () => {
  beforeEach(() => resetSpriteCaches());
  afterEach(() => resetSpriteCaches());

  it('falls back cleanly to skipEmotes alt-text repaint when getImageData throws SecurityError', () => {
    const env = installMockDocument();
    try {
      let skipEmotesSeen = false;
      const url = httpsUrl('tainted.png');
      const card: KnitCard = {
        width: 120,
        height: 40,
        colourway: creamNavy,
        patterned: false,
        emoteUrls: [url],
        emoteRects: [{ x: 15, y: 15, w: 20, h: 20, url }],
        activeEmoteRects: [],
        paintFlat(_ctx, _images, opts) {
          if (opts?.skipEmotes) skipEmotesSeen = true;
        },
      };
      const flat = new env.FakeCanvas();
      flat.width = 240;
      flat.height = 80;
      flat.getContext().shouldThrowGetImageData = true;

      const out = document.createElement('canvas');
      out.width = 120;
      out.height = 66;

      expect(() =>
        renderKnit(
          out.getContext('2d')!,
          flat as unknown as HTMLCanvasElement,
          card,
          1,
          false,
          0,
          { gauge: 3.0, needles: false },
        ),
      ).not.toThrow();
      expect(skipEmotesSeen).toBe(true);
    } finally {
      env.restore();
    }
  });
});

describe('E-41 pluggable stitch-texture registry', () => {
  beforeEach(() => resetSpriteCaches());
  afterEach(() => resetSpriteCaches());

  it('selects expected stitch primitives for stockinette, garter, seed, and rib', () => {
    expect(STITCH_REGISTRY.stockinette.selectKind(0, 3, 10, 10)).toBe('purl');
    expect(STITCH_REGISTRY.stockinette.selectKind(9, 3, 10, 10)).toBe('purl');
    expect(STITCH_REGISTRY.stockinette.selectKind(4, 3, 10, 10)).toBe('knit');

    expect(STITCH_REGISTRY.garter.selectKind(0, 0, 10, 10)).toBe('purl');
    expect(STITCH_REGISTRY.garter.selectKind(1, 0, 10, 10)).toBe('knit');
    expect(STITCH_REGISTRY.garter.selectKind(2, 5, 10, 10)).toBe('purl');

    expect(STITCH_REGISTRY.seed.selectKind(1, 1, 10, 10)).toBe('purl');
    expect(STITCH_REGISTRY.seed.selectKind(1, 2, 10, 10)).toBe('knit');

    expect(STITCH_REGISTRY.rib.selectKind(3, 0, 10, 10)).toBe('knit');
    expect(STITCH_REGISTRY.rib.selectKind(3, 1, 10, 10)).toBe('purl');
  });

  it('renders all 4 stitch patterns cleanly with zero yarn cache clears', () => {
    const env = installMockDocument();
    try {
      const card = layoutCard(demoMessage(0), 260, {
        fontSize: 19.5,
        gauge: 3.0,
        yarn: 'cream-navy',
        bands: true,
        timestamps: false,
      });
      const flat = document.createElement('canvas');
      flat.width = card.width * 2;
      flat.height = card.height * 2;
      const out = document.createElement('canvas');
      out.width = card.width;
      out.height = card.height + 26;

      for (const stitch of ['stockinette', 'garter', 'seed', 'rib'] as StitchPattern[]) {
        renderKnit(
          out.getContext('2d')!,
          flat,
          card,
          1,
          false,
          0,
          { gauge: 3.0, needles: false, stitch },
        );
      }
      const stats = getSpriteCacheStats();
      expect(stats.yarnClears).toBe(0);
      expect(stats.yarnEvictions).toBe(0);
    } finally {
      env.restore();
    }
  });
});

describe('E-43 emote-fidelity colourwork mode', () => {
  beforeEach(() => resetSpriteCaches());
  afterEach(() => resetSpriteCaches());

  it('quantizes colourwork RGB channels into 5-bit steps', () => {
    expect(quantizeColourworkRgb([214, 173, 141])).toEqual([216, 176, 144]);
    expect(quantizeColourworkRgb([0, 255, 127])).toEqual([0, 255, 128]);
  });

  it('preserves skin tones and muted shades on cream-navy where snapCellColour flattens to yarn', () => {
    const skinTone: Rgb = [215, 168, 138];
    const samples = cell([[bg, 8], [skinTone, 12]]);
    // Classic 3-yarn snapping pulls warm skin tones into cream/accent yarn:
    const yarnSnapped = snapCellColour(samples, creamNavy);
    expect([bg, ink, accent]).toContainEqual(yarnSnapped);

    // Ground-truth colourwork preserves the skin-tone hue (5-bit quantized):
    const cw = snapColourworkCell(samples, bg);
    expect(cw.isEmote).toBe(true);
    expect(cw.colour).toEqual(quantizeColourworkRgb(skinTone));
    expect([bg, ink, accent]).not.toContainEqual(cw.colour);

    // Pure background corner inside emote rect stays swatch bg:
    const corner = snapColourworkCell(cell([[bg, 20]]), bg);
    expect(corner.isEmote).toBe(false);
    expect(corner.colour).toEqual(bg);
  });

  it('isolates emote sprites from yarnSpriteCache when rendering active emote rects', () => {
    const skinTone: Rgb = [215, 168, 138];
    const env = installMockDocument({ fillRgb: skinTone });
    try {
      const url = httpsUrl('face.png');
      const card: KnitCard = {
        width: 60,
        height: 30,
        colourway: creamNavy,
        patterned: false,
        emoteUrls: [url],
        emoteRects: [{ x: 0, y: 0, w: 30, h: 30, url }],
        activeEmoteRects: [{ x: 0, y: 0, w: 30, h: 30, url }],
        paintFlat() {},
      };
      const flat = document.createElement('canvas');
      flat.width = 120;
      flat.height = 60;
      const out = document.createElement('canvas');
      out.width = 60;
      out.height = 56;

      renderKnit(
        out.getContext('2d')!,
        flat,
        card,
        1,
        false,
        0,
        { gauge: 3.0, needles: false, emoteSnap: 'colourwork' },
      );
      const stats = getSpriteCacheStats();
      expect(stats.emoteSize).toBeGreaterThan(0);
      expect(stats.yarnClears).toBe(0);
    } finally {
      env.restore();
    }
  });
});

describe('emoteScale layout sizing', () => {
  it('scales emote rects to whole integer pixels and expands card height', () => {
    const env = installMockDocument();
    try {
      const msg = {
        ...demoMessage(0),
        fragments: [
          { type: 'text' as const, text: 'hi ' },
          {
            type: 'emote' as const,
            text: 'Wave',
            emote: {
              id: 'wave',
              code: 'Wave',
              name: 'Wave',
              provider: 'twitch' as const,
              url: httpsUrl('wave.png'),
              animated: false,
              zeroWidth: false,
            },
            overlays: [],
            modifiers: [],
          },
        ],
      };
      const base = { fontSize: 20, gauge: 3, yarn: 'per-user' as const, bands: true, timestamps: false };
      const small = layoutCard(msg, 360, { ...base, emoteScale: 0.5 });
      const normal = layoutCard(msg, 360, { ...base, emoteScale: 1 });
      const large = layoutCard(msg, 360, { ...base, emoteScale: 2 });

      for (const card of [small, normal, large]) {
        expect(card.emoteRects).toHaveLength(1);
        const rect = card.emoteRects[0];
        expect(Number.isInteger(rect.x)).toBe(true);
        expect(Number.isInteger(rect.y)).toBe(true);
        expect(Number.isInteger(rect.w)).toBe(true);
        expect(Number.isInteger(rect.h)).toBe(true);
        expect(Number.isInteger(card.height)).toBe(true);
      }

      expect(small.emoteRects[0].w).toBeLessThan(normal.emoteRects[0].w);
      expect(large.emoteRects[0].w).toBeGreaterThan(normal.emoteRects[0].w);
      expect(large.emoteRects[0].w).toBe(Math.round(20 * 1.19 * 2));
      expect(large.height).toBeGreaterThan(normal.height);
    } finally {
      env.restore();
    }
  });
});

describe('expanded yarn colourwork quantization & directional toning', () => {
  it('matches close emote shades to the expanded curated yarn palette while preserving vivid outliers', () => {
    expect(EXPANDED_YARN_PALETTE.length).toBeGreaterThan(30);
    const terracotta = hexToRgb('#b8563c');
    const nearTerracotta: Rgb = [terracotta[0] + 5, terracotta[1] - 4, terracotta[2] + 3];
    expect(nearestYarnDye(nearTerracotta)).toEqual(terracotta);

    const cwMatched = snapColourworkCell(cell([[nearTerracotta, 20]]), bg, EXPANDED_YARN_PALETTE);
    expect(cwMatched.isEmote).toBe(true);
    expect(cwMatched.colour).toEqual(terracotta);

    // Vivid neon outlier stays 5-bit quantized instead of collapsing to a muted dye.
    const neonCyan: Rgb = [10, 250, 244];
    expect(nearestYarnDye(neonCyan)).toBeNull();
    const cwOutlier = snapColourworkCell(cell([[neonCyan, 20]]), bg, EXPANDED_YARN_PALETTE);
    expect(cwOutlier.isEmote).toBe(true);
    expect(cwOutlier.colour).toEqual(quantizeColourworkRgb(neonCyan));
  });

  it('applies cool-plum shadow tint and warm cream highlight lift via toneRgb', () => {
    const mid: Rgb = [160, 160, 160];
    const shadow = toneRgb(mid, -0.5);
    expect(shadow[2]).toBeGreaterThan(shadow[1]); // cooler blue than green (plum tint)
    expect(shadow[0]).toBeGreaterThan(shadow[1]); // warmer red than green (plum tint)
    const highlight = toneRgb(mid, 0.5);
    expect(highlight[0]).toBeGreaterThanOrEqual(highlight[1]);
    expect(highlight[1]).toBeGreaterThanOrEqual(highlight[2]);
  });
});

describe('stitch-grid font & layout alignment', () => {
  it('snaps card metrics and emote boxes to exact integer multiples of stitchW/stitchH', () => {
    const env = installMockDocument();
    try {
      const msg = {
        ...demoMessage(0),
        fragments: [
          { type: 'text' as const, text: 'gently knit ' },
          {
            type: 'emote' as const,
            text: 'Wave',
            emote: {
              id: 'wave',
              code: 'Wave',
              name: 'Wave',
              provider: 'twitch' as const,
              url: httpsUrl('wave.png'),
              animated: false,
              zeroWidth: false,
            },
            overlays: [],
            modifiers: [],
          },
          { type: 'text' as const, text: ' ok!' },
        ],
      };
      for (const gauge of [2, 3, 4]) {
        const card = layoutCard(msg, 420, {
          fontSize: 20,
          gauge,
          yarn: 'cream-navy',
          bands: true,
          timestamps: false,
        });
        const m = card.gridMetrics!;
        expect(m.usedStitchBody).toBe(true);
        expect(card.stitchBodyRuns?.length).toBeGreaterThan(0);
        expect(m.padX % m.stitchW).toBe(0);
        expect(m.bandH % m.stitchH).toBe(0);
        expect(m.nameH % m.stitchH).toBe(0);
        expect(m.lineH % m.stitchH).toBe(0);
        expect(m.bodyY0 % m.stitchH).toBe(0);
        expect(card.height % m.stitchH).toBe(0);

        const rect = card.emoteRects[0];
        expect(rect.x % m.stitchW).toBe(0);
        expect(rect.y % m.stitchH).toBe(0);
        expect(rect.w % m.stitchW).toBe(0);
        expect(rect.h % m.stitchH).toBe(0);
      }
    } finally {
      env.restore();
    }
  });

  it('falls back cleanly to grid-snapped raster text for Unicode and emoji', () => {
    const env = installMockDocument();
    try {
      const unicodeMsg = {
        ...demoMessage(0),
        fragments: [{ type: 'text' as const, text: 'café yarn 🧶' }],
      };
      const card = layoutCard(unicodeMsg, 360, {
        fontSize: 20,
        gauge: 3,
        yarn: 'cream-navy',
        bands: true,
        timestamps: false,
      });
      expect(card.gridMetrics!.usedStitchBody).toBe(false);
      expect(card.stitchBodyRuns).toBeUndefined();
      expect(card.gridMetrics!.bodyY0 % card.gridMetrics!.stitchH).toBe(0);
      expect(card.height % card.gridMetrics!.stitchH).toBe(0);
    } finally {
      env.restore();
    }
  });
});

describe('applyReliefShadows', () => {
  it('darkens bottom-right base cells, lifts exposed top-left fg stitch, and handles edge cells safely', () => {
    const cols = 4;
    const rows = 4;
    const bgRgb: Rgb = [220, 210, 190];
    const fgRgb: Rgb = [40, 60, 100];
    const cells: Rgb[] = Array.from({ length: cols * rows }, () => [...bgRgb] as Rgb);
    const isFg = new Uint8Array(cols * rows);
    // Single foreground stitch at (0,0) top-left corner and (3,3) bottom-right corner
    isFg[0] = 1;
    cells[0] = [...fgRgb];
    isFg[15] = 1;
    cells[15] = [...fgRgb];

    const touched = applyReliefShadows(cells, isFg, cols, rows, bgRgb);
    expect(touched).toBe(5); // 2 fg lifts + 3 shadows around (0,0): right, below, bottom-right

    // Raised fg edges lift slightly lighter
    expect(cells[0][0]).toBeGreaterThanOrEqual(fgRgb[0]);
    expect(cells[15][2]).toBeGreaterThan(fgRgb[2]);

    // Base cells below, right, and bottom-right of (0,0) darken subtly
    expect(cells[1]).toEqual(toneRgb(bgRgb, -0.09)); // right
    expect(cells[4]).toEqual(toneRgb(bgRgb, -0.14)); // below
    expect(cells[5]).toEqual(toneRgb(bgRgb, -0.14)); // bottom-right

    // Unrelated base cell stays completely untouched
    expect(cells[10]).toEqual(bgRgb);
  });
});
