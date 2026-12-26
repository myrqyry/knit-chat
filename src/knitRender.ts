import type { ChatMessage } from '@myrqyry/chatbus';
import type { EmoteSnapMode, StitchPattern, YarnMode } from './config';
import {
  STITCH_BODY_HEIGHT,
  STITCH_FONT_GAP,
  STITCH_FONT_HEIGHT,
  STITCH_FONT_WIDTH,
  isStitchBodyFontSupported,
  isStitchFontSupported,
  measureStitchBodyCols,
  measureStitchTextCols,
  stampStitchBodyText,
  stampStitchText,
} from './stitchFont';
import { YARN_DYE_HEXES, colourwayFor, isPatternedBand, type Colourway } from './yarn';

// === Stitch geometry ===
// The demo knits 10x8px stitches; chat text needs a finer gauge to stay
// legible at stream scale. Gauge (stitch width) is a setting; height
// keeps the demo's squat stocking-stitch ratio.
export const DEFAULT_GAUGE = 3;
const STITCH_RATIO = 3.3 / 3.6;
function stitchHeightFor(stitchW: number): number {
  return Math.max(1, Math.round(stitchW * STITCH_RATIO));
}
const PAD = 15;
// Sans with open apertures survives stitch sampling far better than a
// serif: serifs and thin strokes vanish between stitches.
const FONT_STACK = '"Segoe UI", Verdana, Geneva, "DejaVu Sans", sans-serif';

export interface CardOptions {
  fontSize: number;
  gauge: number;
  yarn: YarnMode;
  bands: boolean;
  timestamps: boolean;
  emoteScale?: number;
}

export interface EmoteRect {
  x: number;
  y: number;
  w: number;
  h: number;
  url: string;
}

export interface PaintFlatOptions {
  skipEmotes?: boolean;
}

interface Token {
  kind: 'text' | 'emote';
  text: string;
  url?: string;
  width: number;
}

export interface StitchUsernameMeta {
  text: string;
  startCol: number;
  startRow: number;
  availableRows: number;
  accent: Rgb;
}

export interface StitchBodyRun {
  text: string;
  startCol: number;
  startRow: number;
}

export interface CardGridMetrics {
  stitchW: number;
  stitchH: number;
  padX: number;
  bandH: number;
  nameH: number;
  lineH: number;
  bodyY0: number;
  usedStitchBody: boolean;
}

export interface KnitCard {
  width: number;
  height: number;
  colourway: Colourway;
  patterned: boolean;
  /** Paint the flat card (text/emotes/bands) that stitches sample from. */
  paintFlat: (
    ctx: CanvasRenderingContext2D,
    images: Map<string, HTMLImageElement>,
    options?: PaintFlatOptions,
  ) => void;
  emoteUrls: string[];
  /** Bounding boxes of every emote token in card CSS coordinates. */
  emoteRects: EmoteRect[];
  /** Subset of emoteRects whose image was actually drawn in the latest paintFlat. */
  activeEmoteRects: EmoteRect[];
  /** Grid-native 5x7 stitch username metadata when supported & room fits. */
  stitchUsername?: StitchUsernameMeta;
  /** Grid-native 5x9 stitch body text runs stamped 1:1 into cellGrid. */
  stitchBodyRuns?: StitchBodyRun[];
  /** Exact stitch-aligned layout metrics for testing & overlay positioning. */
  gridMetrics?: CardGridMetrics;
}

function tokenize(
  message: ChatMessage,
  measure: (text: string) => number,
  emoteAdvanceW: number,
  innerWidth: number,
): Token[] {
  const tokens: Token[] = [];
  for (const fragment of message.fragments) {
    if (fragment.type === 'emote') {
      tokens.push({ kind: 'emote', text: fragment.text, url: fragment.emote.url, width: emoteAdvanceW });
    } else {
      for (const word of fragment.text.split(/(\s+)/)) {
        if (!word) continue;
        // Break unbroken words (URLs, keysmash) so they wrap instead of
        // running off the swatch.
        let rest = word;
        while (measure(rest) > innerWidth && rest.length > 1) {
          let cut = rest.length - 1;
          while (cut > 1 && measure(rest.slice(0, cut)) > innerWidth) cut--;
          tokens.push({ kind: 'text', text: rest.slice(0, cut), width: measure(rest.slice(0, cut)) });
          rest = rest.slice(cut);
        }
        tokens.push({ kind: 'text', text: rest, width: measure(rest) });
      }
    }
  }
  return tokens;
}

export function layoutCard(message: ChatMessage, width: number, options: CardOptions): KnitCard {
  const colourway = colourwayFor(message.user.username, options.yarn);
  const patterned = options.bands && isPatternedBand(message.user.roles);
  const stitchW = Math.max(1, Math.round(options.gauge));
  const stitchH = stitchHeightFor(stitchW);
  const bodyFont = `700 ${Math.round(options.fontSize)}px ${FONT_STACK}`;
  const nameFont = `800 ${Math.round(options.fontSize) + 1}px ${FONT_STACK}`;

  // Snap every horizontal & vertical band, padding, line height, and emote
  // box to exact integer multiples of stitchW / stitchH so glyphs and emotes
  // never straddle half-stitch boundaries.
  const padCols = Math.max(1, Math.round(PAD / stitchW));
  const padX = padCols * stitchW;
  const totalCols = Math.ceil(width / stitchW);
  const innerCols = Math.max(STITCH_FONT_WIDTH, totalCols - padCols * 2);
  const inner = Math.max(20, innerCols * stitchW);

  const emoteScale = options.emoteScale ?? 1;
  const rawEmoteSize = Math.max(8, Math.round(options.fontSize * 1.19 * emoteScale));
  const emoteWCols = Math.max(4, Math.round(rawEmoteSize / stitchW));
  const emoteHRows = Math.max(4, Math.round(rawEmoteSize / stitchH));
  const emoteW = emoteWCols * stitchW;
  const emoteH = emoteHRows * stitchH;
  const emoteGapCols = 1;
  const emoteAdvanceW = (emoteWCols + emoteGapCols) * stitchW;
  const hasEmotes = message.fragments.some((fragment) => fragment.type === 'emote');

  const cellStep = STITCH_FONT_WIDTH + STITCH_FONT_GAP;
  const allTextSupported = message.fragments.every(
    (fragment) => fragment.type !== 'text' || fragment.text.length === 0 || isStitchBodyFontSupported(fragment.text),
  );
  const useStitchBody = allTextSupported && innerCols >= STITCH_FONT_WIDTH + 1;

  const scratch = document.createElement('canvas').getContext('2d')!;
  scratch.font = bodyFont;
  setLetterSpacing(scratch, '1px');
  const measureToken = (text: string) =>
    useStitchBody
      ? text.length * cellStep * stitchW
      : scratch.measureText(text).width;

  const tokens = tokenize(message, measureToken, emoteAdvanceW, inner);
  const lines: Token[][] = [[]];
  let lineWidth = 0;
  for (const token of tokens) {
    if (lineWidth + token.width > inner && lines[lines.length - 1].length) {
      lines.push([]);
      lineWidth = 0;
      if (token.kind === 'text' && !token.text.trim()) continue;
    }
    lines[lines.length - 1].push(token);
    lineWidth += token.width;
  }

  const bandRows = patterned ? Math.max(3, Math.round(12 / stitchH)) : Math.max(2, Math.round(6 / stitchH));
  const bandH = bandRows * stitchH;
  const nameRows = Math.max(STITCH_FONT_HEIGHT + 2, Math.ceil((options.fontSize * 1.36) / stitchH));
  const nameH = nameRows * stitchH;

  const bodyTextRows = useStitchBody
    ? STITCH_BODY_HEIGHT
    : Math.max(STITCH_FONT_HEIGHT, Math.round(options.fontSize / stitchH));
  const baseLineRows = Math.max(bodyTextRows + 2, Math.ceil((options.fontSize * 1.44) / stitchH));
  const lineRows = hasEmotes ? Math.max(baseLineRows, emoteHRows + 1) : baseLineRows;
  const lineH = lineRows * stitchH;
  const bodyStartRow = bandRows + nameRows + 1;
  const bodyY0 = bodyStartRow * stitchH;
  const bottomPadRows = Math.max(2, Math.round(PAD / stitchH));
  const height = (bodyStartRow + lines.length * lineRows + bottomPadRows) * stitchH;

  const name = message.user.displayName || message.user.username;
  const upperName = name.toUpperCase();
  const time = options.timestamps
    ? new Date(message.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : '';
  const nameStartRow = Math.max(bandRows + 1, bandRows + Math.floor((nameRows - STITCH_FONT_HEIGHT) / 2));
  const availableRows = Math.max(0, bandRows + nameRows - Math.max(1, Math.ceil((bandH + 2) / stitchH)));
  const timeCols = time ? Math.ceil((time.length * options.fontSize * 0.65) / stitchW) + 2 : 0;
  const maxNameCols = Math.max(0, totalCols - padCols * 2 - timeCols);
  const canUseStitchFont =
    isStitchFontSupported(upperName) &&
    availableRows >= STITCH_FONT_HEIGHT &&
    measureStitchTextCols(upperName) <= maxNameCols;
  const stitchUsername: StitchUsernameMeta | undefined = canUseStitchFont
    ? {
        text: upperName,
        startCol: padCols,
        startRow: nameStartRow,
        availableRows,
        accent: hexToRgb(colourway.accent),
      }
    : undefined;

  const emoteRects: EmoteRect[] = [];
  const stitchBodyRuns: StitchBodyRun[] = [];
  const textRowOffset = Math.floor((lineRows - bodyTextRows) / 2);
  const emoteRowOffset = Math.floor((lineRows - emoteHRows) / 2);

  lines.forEach((line, index) => {
    const lineStartRow = bodyStartRow + index * lineRows;
    let col = padCols;
    let x = padX;
    for (const token of line) {
      if (token.kind === 'emote' && token.url) {
        const ey = (lineStartRow + emoteRowOffset) * stitchH;
        const ex = useStitchBody ? col * stitchW : Math.round(x / stitchW) * stitchW;
        emoteRects.push({ x: ex, y: ey, w: emoteW, h: emoteH, url: token.url });
        col += emoteWCols + emoteGapCols;
        x += emoteAdvanceW;
      } else if (useStitchBody) {
        const trimmedCols = measureStitchBodyCols(token.text);
        if (token.text.trim().length > 0 && col + trimmedCols <= totalCols) {
          stitchBodyRuns.push({
            text: token.text,
            startCol: col,
            startRow: lineStartRow + textRowOffset,
          });
        }
        col += token.text.length * cellStep;
        x += token.text.length * cellStep * stitchW;
      } else {
        x += token.width;
        col = Math.round(x / stitchW);
      }
    }
  });
  const activeEmoteRects: EmoteRect[] = [];

  const paintFlat = (
    ctx: CanvasRenderingContext2D,
    images: Map<string, HTMLImageElement>,
    paintOptions?: PaintFlatOptions,
  ) => {
    const skipEmotes = paintOptions?.skipEmotes === true;
    activeEmoteRects.length = 0;

    ctx.fillStyle = colourway.bg;
    ctx.fillRect(0, 0, width, height);
    // Fair-isle bands: alternating accent/ink diamonds, one per stitch pair.
    // Plain bands (non-patterned) knit solid accent.
    for (const y0 of [0, height - bandH]) {
      for (let x = 0; x < width; x += stitchW * 2) {
        ctx.fillStyle = patterned && (x / (stitchW * 2)) % 2 !== 0
          ? colourway.ink
          : colourway.accent;
        ctx.beginPath();
        ctx.moveTo(x + stitchW, y0 + 1);
        ctx.lineTo(x + stitchW * 2, y0 + bandH / 2);
        ctx.lineTo(x + stitchW, y0 + bandH - 1);
        ctx.lineTo(x, y0 + bandH / 2);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Username: grid-native 5x7 stitch font when ASCII & >=7 rows fit;
    // otherwise heavier, letterspaced, accent yarn raster fallback snapped to grid.
    ctx.textBaseline = 'top';
    if (!stitchUsername) {
      ctx.fillStyle = colourway.accent;
      ctx.font = nameFont;
      setLetterSpacing(ctx, '1px');
      ctx.fillText(upperName, padX, nameStartRow * stitchH);
    }
    if (time) {
      ctx.fillStyle = colourway.ink;
      ctx.font = `700 ${Math.max(11, Math.round(options.fontSize) - 4)}px ${FONT_STACK}`;
      setLetterSpacing(ctx, '0px');
      ctx.textAlign = 'right';
      ctx.fillText(time, (totalCols - padCols) * stitchW, nameStartRow * stitchH);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = colourway.ink;
    ctx.font = bodyFont;
    setLetterSpacing(ctx, '1px');
    lines.forEach((line, index) => {
      const lineStartRow = bodyStartRow + index * lineRows;
      const textY = (lineStartRow + textRowOffset) * stitchH;
      const emoteY = (lineStartRow + emoteRowOffset) * stitchH;
      let col = padCols;
      let x = padX;
      for (const token of line) {
        if (token.kind === 'emote' && token.url) {
          const ex = useStitchBody ? col * stitchW : Math.round(x / stitchW) * stitchW;
          const image = skipEmotes ? undefined : images.get(token.url);
          if (image?.complete && image.naturalWidth) {
            ctx.drawImage(image, ex, emoteY, emoteW, emoteH);
            activeEmoteRects.push({ x: ex, y: emoteY, w: emoteW, h: emoteH, url: token.url });
          } else {
            ctx.fillText(token.text, ex, textY);
          }
          col += emoteWCols + emoteGapCols;
          x += emoteAdvanceW;
        } else if (useStitchBody) {
          // Grid-native ASCII body runs are stamped directly 1:1 into cellGrid
          // so we skip raster fillText here to avoid soft double-edges.
          col += token.text.length * cellStep;
          x += token.text.length * cellStep * stitchW;
        } else {
          ctx.fillText(token.text, x, textY);
          x += token.width;
          col = Math.round(x / stitchW);
        }
      }
    });
    setLetterSpacing(ctx, '0px');
  };

  return {
    width,
    height,
    colourway,
    patterned,
    paintFlat,
    emoteUrls: tokens.flatMap((token) => (token.url ? [token.url] : [])),
    emoteRects,
    activeEmoteRects,
    stitchUsername,
    stitchBodyRuns: useStitchBody ? stitchBodyRuns : undefined,
    gridMetrics: {
      stitchW,
      stitchH,
      padX,
      bandH,
      nameH,
      lineH,
      bodyY0,
      usedStitchBody: useStitchBody,
    },
  };
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, value: string) {
  // Chromium (and OBS CEF) support canvas letterSpacing; older engines
  // just ignore the unknown property.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = value;
}

// === Colour: palette snapping & colourwork fidelity ===
// A stitch is one yarn. Averaging the flat card (the old 2x2 sample)
// blends ink into bg at every letter edge, so text knits up muddy.
// Instead each cell votes: sample a grid, classify every sample to the
// nearest colourway yarn, and knit the cell in a single pure yarn.
// Non-bg yarn only needs a small coverage share to win the cell, which
// dilates letterforms by up to a stitch instead of eroding them.
// In 'colourwork' mode, cells inside drawn emote bounding boxes bypass
// blend-line rejection and preserve perceptual chroma with 5-bit quantization.

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function shade([r, g, b]: Rgb, factor: number): Rgb {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return [clamp(r), clamp(g), clamp(b)];
}

/** Hue-shifted yarn shading: shadows tint toward cool-warm plum ([0.42, 0.3, 0.38])
 * instead of flat grey; highlights lift gently toward warm cream light. */
const SHADOW_TINT: readonly [number, number, number] = [0.42, 0.3, 0.38];
const HIGHLIGHT_TINT: readonly [number, number, number] = [255, 250, 240];

export function toneRgb([r, g, b]: Rgb, amount: number): Rgb {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  if (amount < 0) {
    const t = Math.min(1, -amount);
    return [
      clamp(r + (r * SHADOW_TINT[0] - r) * t),
      clamp(g + (g * SHADOW_TINT[1] - g) * t),
      clamp(b + (b * SHADOW_TINT[2] - b) * t),
    ];
  }
  const t = Math.min(1, amount);
  return [
    clamp(r + (HIGHLIGHT_TINT[0] - r) * t * 0.85),
    clamp(g + (HIGHLIGHT_TINT[1] - g) * t * 0.85),
    clamp(b + (HIGHLIGHT_TINT[2] - b) * t * 0.85),
  ];
}

const css = ([r, g, b]: Rgb, alpha = 1) => `rgba(${r},${g},${b},${alpha})`;

/** Weighted RGB distance — green differences matter most to the eye. */
function colourDistance(a: Rgb, b: Rgb): number {
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db);
}

/** Samples farther than this from every yarn AND from every blend line
 * between two yarns are not yarn at all (emote art). Anti-aliased text
 * edges are blends, so they vote for their nearest yarn instead. */
const FAR_FROM_YARN = 90;
const BLEND_TOLERANCE = 55;

function blendDistance(sample: Rgb, a: Rgb, b: Rgb): number {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const lengthSq = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1;
  const t = Math.max(0, Math.min(1,
    ((sample[0] - a[0]) * ab[0] + (sample[1] - a[1]) * ab[1] + (sample[2] - a[2]) * ab[2])
    / lengthSq));
  return colourDistance(sample,
    [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
}

/** Share of a cell a non-bg yarn needs to claim the stitch. */
const TEXT_COVERAGE = 0.4;
/** Share of non-bg/emote samples for a cell to knit as emote colour. */
const EMOTE_COVERAGE = 0.22;
/** Distance threshold below which an emote-cell sample counts as swatch bg. */
const BG_MATCH_DISTANCE = 18;

export function snapCellColour(samples: Rgb[], colourway: Colourway): Rgb {
  const palette = [hexToRgb(colourway.bg), hexToRgb(colourway.ink), hexToRgb(colourway.accent)];
  const votes = [0, 0, 0];
  let farCount = 0;
  const farSum: Rgb = [0, 0, 0];
  for (const sample of samples) {
    let best = 0;
    let bestDistance = Infinity;
    palette.forEach((yarn, index) => {
      const distance = colourDistance(sample, yarn);
      if (distance < bestDistance) { bestDistance = distance; best = index; }
    });
    const nearBlend = [[0, 1], [0, 2], [1, 2]].some(([i, j]) =>
      blendDistance(sample, palette[i], palette[j]) < BLEND_TOLERANCE);
    if (bestDistance > FAR_FROM_YARN && !nearBlend) {
      farCount++;
      farSum[0] += sample[0]; farSum[1] += sample[1]; farSum[2] += sample[2];
    } else {
      votes[best]++;
    }
  }
  const total = samples.length || 1;
  if (farCount / total >= EMOTE_COVERAGE) {
    return [farSum[0] / farCount, farSum[1] / farCount, farSum[2] / farCount]
      .map(Math.round) as Rgb;
  }
  // Ink/accent win cells on modest coverage; ties go to ink (body text).
  const [, inkVotes, accentVotes] = votes;
  if (inkVotes / total >= TEXT_COVERAGE && inkVotes >= accentVotes) return palette[1];
  if (accentVotes / total >= TEXT_COVERAGE) return palette[2];
  return palette[0];
}

/** Curated yarn dye palette (RGB) derived from every colourway for harmonious
 * emote colourwork quantization. */
export const EXPANDED_YARN_PALETTE: readonly Rgb[] = YARN_DYE_HEXES.map(hexToRgb);

/** Weighted RGB distance below which an emote colour snaps directly to a
 * curated dye from the expanded yarn palette. Farther colours keep 5-bit
 * quantized RGB so vivid accents and skin tones never turn muddy or flat. */
const EMOTE_DYE_MATCH_DISTANCE = 32;

/** Quantize emote RGB channels to 5-bit steps (32 levels per channel) so
 * colourwork emotes keep perceptual hue/shading while bounding sprite cache growth. */
export function quantizeColourworkRgb([r, g, b]: Rgb): Rgb {
  const q = (v: number) => Math.max(0, Math.min(255, Math.round(v / 8) * 8));
  return [q(r), q(g), q(b)];
}

/** Find the closest curated yarn dye within maxDistance, or return null. */
export function nearestYarnDye(
  colour: Rgb,
  palette: readonly Rgb[] = EXPANDED_YARN_PALETTE,
  maxDistance: number = EMOTE_DYE_MATCH_DISTANCE,
): Rgb | null {
  let best: Rgb | null = null;
  let bestDist = maxDistance;
  for (let i = 0; i < palette.length; i++) {
    const d = colourDistance(colour, palette[i]);
    if (d <= bestDist) {
      bestDist = d;
      best = palette[i];
    }
  }
  return best;
}

/** Ground-truth colourwork sampling for cells overlapping a drawn emote rect:
 * filters out pure swatch background samples (transparent emote corners), snaps
 * close matches onto the expanded curated yarn palette, and preserves subtle
 * skin tones, greys, creams, and vivid accents with 5-bit quantization. */
export function snapColourworkCell(
  samples: Rgb[],
  bg: Rgb,
  palette?: readonly Rgb[],
): { colour: Rgb; isEmote: boolean } {
  let fgCount = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  for (const sample of samples) {
    if (colourDistance(sample, bg) >= BG_MATCH_DISTANCE) {
      fgCount++;
      rSum += sample[0];
      gSum += sample[1];
      bSum += sample[2];
    }
  }
  const total = samples.length || 1;
  if (fgCount / total >= EMOTE_COVERAGE) {
    const avg: Rgb = [
      Math.round(rSum / fgCount),
      Math.round(gSum / fgCount),
      Math.round(bSum / fgCount),
    ];
    const matched = palette ? nearestYarnDye(avg, palette) : null;
    return {
      colour: matched ?? quantizeColourworkRgb(avg),
      isEmote: true,
    };
  }
  return { colour: bg, isEmote: false };
}

// === Dye-lot quantization ===
// Discrete dye-lot steps preserve organic hand-dyed row/stitch variation
// while keeping yarn sprite cache keys tightly bounded (<= 288 across all
// 4 colourways x 3 yarns x 3 dye lots x 4 variants x 2 stitch primitives).
export const DYE_LOT_STEPS = [0.97, 1.0, 1.03] as const;

export function quantizeDyeLot(tone: number): number {
  let best: number = DYE_LOT_STEPS[0];
  let bestDiff = Math.abs(tone - best);
  for (let i = 1; i < DYE_LOT_STEPS.length; i++) {
    const diff = Math.abs(tone - DYE_LOT_STEPS[i]);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = DYE_LOT_STEPS[i];
    }
  }
  return best;
}

// === Pluggable stitch-texture registry & sprite caches ===
// Shading ideas from the knitted-page demo, in canvas2d: each V leg is
// a yarn strand with a lit top, a shaded underside, ambient occlusion
// where it dives under the row above, slight per-stitch jitter and
// row-tone variation, fuzz at the silhouette. Sprites are pre-rendered
// per (colour, gauge, variant, kind) so animation frames only blit.

const SPRITE_SCALE = 4;
const SPRITE_PAD = 1; // whole css px of overflow for shadow/highlight
const MAX_YARN_SPRITES = 1280;
const MAX_EMOTE_SPRITES = 512;

const yarnSpriteCache = new Map<string, HTMLCanvasElement>();
const emoteSpriteCache = new Map<string, HTMLCanvasElement>();
let yarnCacheClears = 0;
let yarnCacheEvictions = 0;

export function getSpriteCacheStats() {
  return {
    yarnSize: yarnSpriteCache.size,
    emoteSize: emoteSpriteCache.size,
    yarnClears: yarnCacheClears,
    yarnEvictions: yarnCacheEvictions,
  };
}

export function resetSpriteCaches() {
  yarnSpriteCache.clear();
  emoteSpriteCache.clear();
  yarnCacheClears = 0;
  yarnCacheEvictions = 0;
}

function hash01(seed: number): number {
  let value = (seed * 2654435761) >>> 0;
  value ^= value >> 15;
  value = (value * 2246822519) >>> 0;
  value ^= value >> 13;
  return (value >>> 0) / 4294967296;
}

export type StitchKind = 'knit' | 'purl';

export interface StitchDims {
  stitchW: number;
  stitchH: number;
  jitter: number;
}

export interface StitchPalette {
  colour: Rgb;
  dark: Rgb;
  mid: Rgb;
  light: Rgb;
  yarn: number;
}

export type StitchDrawer = (
  ctx: CanvasRenderingContext2D,
  dims: StitchDims,
  palette: StitchPalette,
) => void;

export interface StitchPatternSpec {
  id: StitchPattern;
  label: string;
  selectKind: (row: number, col: number, rows: number, cols: number) => StitchKind;
}

export const STITCH_DRAWERS: Record<StitchKind, StitchDrawer> = {
  purl(ctx, { stitchW, stitchH, jitter }, { colour, dark, mid, light, yarn }) {
    // Garter bump: a plump horizontal yarn arc with a deeper tucked shadow
    // underneath, subtle twist asymmetry, and warm top-left crest highlight.
    const cy = stitchH * 0.51;
    const rx = stitchW * 0.44;
    const ry = stitchH * 0.31;
    ctx.strokeStyle = css(dark, 0.5);
    ctx.lineWidth = yarn * 0.96;
    ctx.beginPath();
    ctx.ellipse(stitchW / 2 + stitchW * 0.02, cy + stitchH * 0.2, rx, ry, 0, Math.PI * 0.06, Math.PI * 0.94);
    ctx.stroke();
    ctx.strokeStyle = css(mid, 0.92);
    ctx.lineWidth = yarn * 1.02;
    ctx.beginPath();
    ctx.ellipse(stitchW / 2 + jitter * 0.28, cy + stitchH * 0.04, rx, ry, -0.04, Math.PI * 0.03, Math.PI * 0.97);
    ctx.stroke();
    ctx.strokeStyle = css(colour);
    ctx.lineWidth = yarn * 0.96;
    ctx.beginPath();
    ctx.ellipse(stitchW / 2 + jitter * 0.25 - stitchW * 0.02, cy - stitchH * 0.02, rx * 0.98, ry * 0.95, -0.03, Math.PI * 0.03, Math.PI * 0.97);
    ctx.stroke();
    ctx.strokeStyle = css(light, 0.78);
    ctx.lineWidth = yarn * 0.36;
    ctx.beginPath();
    ctx.ellipse(stitchW / 2 - stitchW * 0.04, cy - stitchH * 0.12, rx * 0.88, ry * 0.86, 0, Math.PI * 0.14, Math.PI * 0.78);
    ctx.stroke();
  },

  knit(ctx, { stitchW, stitchH, jitter }, { colour, dark, mid, light, yarn }) {
    // Overlapping V-leg silhouette with realistic rounded yarn thickness,
    // slight S/Z twist asymmetry, deeper row-to-row tuck shading, and a
    // softer inner crevice separation so stitches pop without dark grid noise.
    const topLeftY = stitchH * 0.06;
    const topRightY = stitchH * 0.1;
    const botY = stitchH * 0.98;
    const leftX = stitchW * 0.14 + jitter * stitchW * 0.07;
    const rightX = stitchW * 0.86 - jitter * stitchW * 0.07;
    const midX = stitchW * 0.49 + jitter * stitchW * 0.05;
    const leg = (x0: number, y0: number, x1: number, y1: number, bowBias: number) => {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(
        (x0 + x1) / 2 + bowBias * stitchW,
        (y0 + y1) / 2 + stitchH * 0.02,
        x1,
        y1,
      );
      ctx.stroke();
    };
    // Deeper row-to-row tuck occlusion shadow where the stitch dives under the row above.
    ctx.strokeStyle = css(dark, 0.48);
    ctx.lineWidth = yarn * 1.04;
    ctx.save();
    ctx.translate(stitchW * 0.02, stitchH * 0.19);
    leg(leftX, topLeftY, midX, botY, -0.06);
    leg(rightX, topRightY, midX, botY, 0.05);
    ctx.restore();

    // Soft inner crevice valley between legs for clean V separation without harsh black lines.
    ctx.strokeStyle = css(dark, 0.22);
    ctx.lineWidth = Math.max(0.5, yarn * 0.28);
    ctx.beginPath();
    ctx.moveTo(midX, topLeftY + stitchH * 0.14);
    ctx.lineTo(midX, botY - stitchH * 0.24);
    ctx.stroke();

    // Left & right legs: top-left warm light falls on the fuller left leg;
    // right leg recedes slightly with cool-plum mid shading & subtle twist asymmetry.
    ctx.lineWidth = yarn * 1.03;
    ctx.strokeStyle = css(colour);
    leg(leftX, topLeftY, midX - stitchW * 0.01, botY, -0.06);
    ctx.lineWidth = yarn * 0.94;
    ctx.strokeStyle = css(mid);
    leg(rightX, topRightY, midX + stitchW * 0.01, botY, 0.05);

    // Warm top-left strand highlight along the crest of each leg.
    ctx.lineWidth = yarn * 0.34;
    ctx.strokeStyle = css(light, 0.82);
    ctx.save();
    ctx.translate(-stitchW * 0.08, -stitchH * 0.07);
    leg(leftX, topLeftY + stitchH * 0.06, midX, botY - stitchH * 0.12, -0.05);
    ctx.strokeStyle = css(light, 0.58);
    leg(rightX, topRightY + stitchH * 0.06, midX, botY - stitchH * 0.12, 0.04);
    ctx.restore();

    // Twisted-ply diagonal texture ticks — subtle spun feel even at default gauge.
    if (stitchW >= 2.6) {
      for (const [x0, y0, x1] of [[leftX, topLeftY, midX], [rightX, topRightY, midX]] as const) {
        for (const t of [0.26, 0.54, 0.79]) {
          const x = x0 + (x1 - x0) * t;
          const y = y0 + (botY - y0) * t;
          ctx.lineWidth = Math.max(0.4, stitchW * 0.11);
          ctx.strokeStyle = css(dark, 0.2);
          ctx.beginPath();
          ctx.moveTo(x - stitchW * 0.12, y - stitchH * 0.04);
          ctx.lineTo(x + stitchW * 0.12, y + stitchH * 0.08);
          ctx.stroke();
          ctx.lineWidth = Math.max(0.32, stitchW * 0.075);
          ctx.strokeStyle = css(light, 0.26);
          ctx.beginPath();
          ctx.moveTo(x - stitchW * 0.1, y - stitchH * 0.09);
          ctx.lineTo(x + stitchW * 0.1, y + stitchH * 0.02);
          ctx.stroke();
        }
      }
    }
  },
};

export const STITCH_REGISTRY: Record<StitchPattern, StitchPatternSpec> = {
  stockinette: {
    id: 'stockinette',
    label: 'Stockinette (classic V)',
    selectKind: (row, _col, rows) => (row === 0 || row === rows - 1 ? 'purl' : 'knit'),
  },
  garter: {
    id: 'garter',
    label: 'Garter (cozy ridges)',
    selectKind: (row) => (row % 2 === 0 ? 'purl' : 'knit'),
  },
  seed: {
    id: 'seed',
    label: 'Seed (pebble weave)',
    selectKind: (row, col) => ((row + col) % 2 === 0 ? 'purl' : 'knit'),
  },
  rib: {
    id: 'rib',
    label: '1×1 Rib (stretchy columns)',
    selectKind: (_row, col) => (col % 2 === 0 ? 'knit' : 'purl'),
  },
};

export const STITCH_PATTERNS: StitchPatternSpec[] = Object.values(STITCH_REGISTRY);

export function drawStitchPrimitive(
  ctx: CanvasRenderingContext2D,
  colour: Rgb,
  stitchW: number,
  stitchH: number,
  variant: number,
  kind: StitchKind,
): void {
  const jitter = hash01(variant * 7 + 1) - 0.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const palette: StitchPalette = {
    colour,
    dark: toneRgb(colour, -0.54),
    mid: toneRgb(colour, -0.16),
    light: toneRgb(colour, 0.36),
    yarn: stitchW * 0.88,
  };
  STITCH_DRAWERS[kind](ctx, { stitchW, stitchH, jitter }, palette);
}

function lruGet(cache: Map<string, HTMLCanvasElement>, key: string): HTMLCanvasElement | undefined {
  const existing = cache.get(key);
  if (!existing) return undefined;
  cache.delete(key);
  cache.set(key, existing);
  return existing;
}

function lruSet(
  cache: Map<string, HTMLCanvasElement>,
  key: string,
  value: HTMLCanvasElement,
  limit: number,
  trackYarnEviction: boolean,
) {
  cache.set(key, value);
  while (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
    if (trackYarnEviction) yarnCacheEvictions++;
  }
}

function stitchSprite(
  colour: Rgb,
  stitchW: number,
  stitchH: number,
  variant: number,
  kind: StitchKind,
  isEmote: boolean,
): HTMLCanvasElement {
  const cache = isEmote ? emoteSpriteCache : yarnSpriteCache;
  const limit = isEmote ? MAX_EMOTE_SPRITES : MAX_YARN_SPRITES;
  const key = `${colour.join(',')}|${stitchW.toFixed(2)}|${variant}|${kind}`;
  const cached = lruGet(cache, key);
  if (cached) return cached;

  const sprite = document.createElement('canvas');
  sprite.width = Math.ceil((stitchW + SPRITE_PAD * 2) * SPRITE_SCALE);
  sprite.height = Math.ceil((stitchH + SPRITE_PAD * 2) * SPRITE_SCALE);
  const ctx = sprite.getContext('2d')!;
  ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
  ctx.translate(SPRITE_PAD, SPRITE_PAD);
  drawStitchPrimitive(ctx, colour, stitchW, stitchH, variant, kind);

  lruSet(cache, key, sprite, limit, !isEmote);
  return sprite;
}

// === Cell grid & completed-row backing bitmap cache ===
// Sampling + snapping happens once per flat paint, not per animation
// frame. Completed rows bake incrementally onto rowsCanvas so active
// knit-in and unravel frames blit finished rows in one drawImage call.

interface CellGrid {
  cols: number;
  rows: number;
  gauge: number;
  colourwayName: string;
  emoteSnap: EmoteSnapMode;
  cells: Rgb[];
  isEmote: Uint8Array;
  rowsCanvas: HTMLCanvasElement | null;
  bakedRows: number;
  bakedStitch: StitchPattern;
  bakedDpr: number;
}

const gridCache = new WeakMap<HTMLCanvasElement, CellGrid>();

export function invalidateKnitCache(flat: HTMLCanvasElement) {
  gridCache.delete(flat);
}

function rgbEquals(a: Rgb, b: Rgb): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function overlapsEmoteRect(
  x0: number, y0: number, x1: number, y1: number,
  rects: readonly EmoteRect[],
): boolean {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (x1 > r.x && x0 < r.x + r.w && y1 > r.y && y0 < r.y + r.h) return true;
  }
  return false;
}

function readFlatPixelsSafe(
  flat: HTMLCanvasElement,
  card: KnitCard,
): Uint8ClampedArray {
  const sample = flat.getContext('2d', { willReadFrequently: true })!;
  try {
    return sample.getImageData(0, 0, flat.width, flat.height).data;
  } catch {
    // Tainted canvas (e.g. CORS-less emote redirect) cannot be untainted in place:
    // repaint into a fresh clean fallback canvas with alt-text shortcodes instead.
    const clean = document.createElement('canvas');
    clean.width = flat.width;
    clean.height = flat.height;
    const cleanCtx = clean.getContext('2d', { willReadFrequently: true })!;
    cleanCtx.scale(flat.width / card.width, flat.height / card.height);
    card.paintFlat(cleanCtx, new Map(), { skipEmotes: true });
    return cleanCtx.getImageData(0, 0, clean.width, clean.height).data;
  }
}

/** Apply subtle stitched-relief thickness shading onto the cell grid:
 *  - Base-fabric cells immediately below / right / bottom-right of a raised
 *    foreground stitch (username, body text, or emote) receive a gentle
 *    cool-plum shadow via toneRgb (quantized to keep sprite cache bounded).
 *  - Exposed top-left edges of raised foreground stitches receive a delicate
 *    warm highlight lift so embroidery/colourwork reads physically thick
 *    without creating harsh halos or muddying open letter counters. */
export function applyReliefShadows(
  cells: Rgb[],
  isForeground: Uint8Array,
  cols: number,
  rows: number,
  bgRgb: Rgb,
  startRow: number = 0,
  endRow: number = rows,
): number {
  const shadowDrop = toneRgb(bgRgb, -0.14);
  const shadowSide = toneRgb(bgRgb, -0.09);
  const loRow = Math.max(0, startRow);
  const hiRow = Math.min(rows, endRow);
  let touched = 0;

  for (let row = loRow; row < hiRow; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const fg = isForeground[idx] === 1;
      const hasAbove = row > loRow && isForeground[(row - 1) * cols + col] === 1;
      const hasLeft = col > 0 && isForeground[row * cols + (col - 1)] === 1;
      const hasTopLeft = row > loRow && col > 0 && isForeground[(row - 1) * cols + (col - 1)] === 1;

      if (!fg) {
        // Base fabric cell: subtle drop shadow below/bottom-right of raised stitch.
        if (hasAbove || hasTopLeft) {
          cells[idx] = shadowDrop;
          touched++;
        } else if (hasLeft) {
          cells[idx] = shadowSide;
          touched++;
        }
      } else if (!hasAbove && !hasLeft) {
        // Raised foreground stitch on an exposed top-left edge: gentle light lift.
        cells[idx] = toneRgb(cells[idx], 0.08);
        touched++;
      }
    }
  }
  return touched;
}

function cellGrid(
  flat: HTMLCanvasElement,
  card: KnitCard,
  gauge: number,
  emoteSnap: EmoteSnapMode,
): CellGrid {
  const cached = gridCache.get(flat);
  if (
    cached &&
    cached.gauge === gauge &&
    cached.colourwayName === card.colourway.name &&
    cached.emoteSnap === emoteSnap
  ) {
    return cached;
  }
  const stitchW = Math.max(1, Math.round(gauge));
  const stitchH = stitchHeightFor(stitchW);
  const cols = Math.ceil(card.width / stitchW);
  const rows = Math.ceil(card.height / stitchH);
  const pixels = readFlatPixelsSafe(flat, card);
  const scaleX = flat.width / card.width;
  const scaleY = flat.height / card.height;
  const bgRgb = hexToRgb(card.colourway.bg);
  const inkRgb = hexToRgb(card.colourway.ink);
  const accentRgb = hexToRgb(card.colourway.accent);
  const activeEmotes = emoteSnap === 'colourwork' ? card.activeEmoteRects : [];

  const cells: Rgb[] = new Array(cols * rows);
  const isEmote = new Uint8Array(cols * rows);
  const isForeground = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    // Row-tone: whole rows knit slightly lighter/darker, quantized to
    // discrete dye lots so sprites cache cleanly with zero full clears.
    const rowTone = 0.985 + hash01(row * 131 + 7) * 0.03;
    const cellY0 = row * stitchH;
    const cellY1 = cellY0 + stitchH;
    for (let col = 0; col < cols; col++) {
      const cellX0 = col * stitchW;
      const cellX1 = cellX0 + stitchW;
      const samples: Rgb[] = [];
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 5; sx++) {
          const px = Math.min(flat.width - 1,
            Math.floor((cellX0 + stitchW * (0.1 + sx * 0.2)) * scaleX));
          const py = Math.min(flat.height - 1,
            Math.floor((cellY0 + stitchH * (0.125 + sy * 0.25)) * scaleY));
          const offset = (py * flat.width + px) * 4;
          samples.push([pixels[offset], pixels[offset + 1], pixels[offset + 2]]);
        }
      }
      const index = row * cols + col;
      const stitchTone = 0.97 + hash01(index + 1) * 0.06;
      const dyeLot = quantizeDyeLot(rowTone * stitchTone);

      if (activeEmotes.length > 0 && overlapsEmoteRect(cellX0, cellY0, cellX1, cellY1, activeEmotes)) {
        const cw = snapColourworkCell(samples, bgRgb, EXPANDED_YARN_PALETTE);
        if (cw.isEmote) {
          cells[index] = cw.colour;
          isEmote[index] = 1;
          isForeground[index] = 1;
        } else {
          cells[index] = shade(bgRgb, dyeLot);
        }
      } else {
        const base = snapCellColour(samples, card.colourway);
        const pureYarn = rgbEquals(base, bgRgb) || rgbEquals(base, inkRgb) || rgbEquals(base, accentRgb);
        if (pureYarn) {
          cells[index] = shade(base, dyeLot);
          if (!rgbEquals(base, bgRgb)) isForeground[index] = 1;
        } else {
          cells[index] = quantizeColourworkRgb(base);
          isEmote[index] = 1;
          isForeground[index] = 1;
        }
      }
    }
  }
  if (card.stitchUsername) {
    const su = card.stitchUsername;
    stampStitchText(
      su.text,
      su.startCol,
      su.startRow,
      cols,
      rows,
      (row, col) => {
        const index = row * cols + col;
        const rowTone = 0.985 + hash01(row * 131 + 7) * 0.03;
        const stitchTone = 0.97 + hash01(index + 1) * 0.06;
        cells[index] = shade(su.accent, quantizeDyeLot(rowTone * stitchTone));
        isEmote[index] = 0;
        isForeground[index] = 1;
      },
    );
  }
  if (card.stitchBodyRuns) {
    for (const run of card.stitchBodyRuns) {
      stampStitchBodyText(
        run.text,
        run.startCol,
        run.startRow,
        cols,
        rows,
        (row, col) => {
          const index = row * cols + col;
          const rowTone = 0.985 + hash01(row * 131 + 7) * 0.03;
          const stitchTone = 0.97 + hash01(index + 1) * 0.06;
          cells[index] = shade(inkRgb, quantizeDyeLot(rowTone * stitchTone));
          isEmote[index] = 0;
          isForeground[index] = 1;
        },
      );
    }
  }
  const bandRows = card.gridMetrics ? Math.round(card.gridMetrics.bandH / stitchH) : 0;
  applyReliefShadows(cells, isForeground, cols, rows, bgRgb, bandRows, rows - bandRows);
  const grid: CellGrid = {
    cols,
    rows,
    gauge,
    colourwayName: card.colourway.name,
    emoteSnap,
    cells,
    isEmote,
    rowsCanvas: null,
    bakedRows: 0,
    bakedStitch: 'stockinette',
    bakedDpr: 1,
  };
  gridCache.set(flat, grid);
  return grid;
}

function drawStitchCell(
  ctx: CanvasRenderingContext2D,
  grid: CellGrid,
  row: number,
  col: number,
  stitchW: number,
  stitchH: number,
  spec: StitchPatternSpec,
) {
  const index = row * grid.cols + col;
  const kind = spec.selectKind(row, col, grid.rows, grid.cols);
  const sprite = stitchSprite(
    grid.cells[index],
    stitchW,
    stitchH,
    (index * 31 + row * 7) % 4,
    kind,
    grid.isEmote[index] === 1,
  );
  ctx.drawImage(
    sprite,
    col * stitchW - SPRITE_PAD,
    row * stitchH - SPRITE_PAD,
    stitchW + SPRITE_PAD * 2,
    stitchH + SPRITE_PAD * 2,
  );
}

function ensureBakedRows(
  grid: CellGrid,
  targetRows: number,
  cardWidth: number,
  stitchW: number,
  stitchH: number,
  stitch: StitchPattern,
  dpr: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const backingDpr = Math.min(2, Math.max(1, Math.round(dpr)));
  const logicalW = Math.max(cardWidth, grid.cols * stitchW) + SPRITE_PAD * 2;
  const logicalH = grid.rows * stitchH + SPRITE_PAD * 2;
  const pixelW = Math.ceil(logicalW * backingDpr);
  const pixelH = Math.ceil(logicalH * backingDpr);

  if (
    !grid.rowsCanvas ||
    grid.bakedStitch !== stitch ||
    grid.bakedDpr !== backingDpr ||
    grid.rowsCanvas.width !== pixelW ||
    grid.rowsCanvas.height !== pixelH
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = pixelW;
    canvas.height = pixelH;
    const rowsCtx = canvas.getContext('2d');
    if (!rowsCtx) return null;
    grid.rowsCanvas = canvas;
    grid.bakedRows = 0;
    grid.bakedStitch = stitch;
    grid.bakedDpr = backingDpr;
  }

  if (targetRows > grid.bakedRows) {
    const rowsCtx = grid.rowsCanvas.getContext('2d');
    if (!rowsCtx) return null;
    const spec = STITCH_REGISTRY[stitch];
    rowsCtx.save();
    rowsCtx.setTransform(backingDpr, 0, 0, backingDpr, SPRITE_PAD * backingDpr, SPRITE_PAD * backingDpr);
    for (let row = grid.bakedRows; row < targetRows; row++) {
      for (let col = 0; col < grid.cols; col++) {
        drawStitchCell(rowsCtx, grid, row, col, stitchW, stitchH, spec);
      }
    }
    rowsCtx.restore();
    grid.bakedRows = targetRows;
  }

  return grid.rowsCanvas;
}

/** Boustrophedon (alternating row direction) stitch coordinate so yarn
 * knits and unravels continuously across rows without teleporting. */
export function boustrophedonCoord(index: number, cols: number): { row: number; col: number } {
  const safeCols = Math.max(1, cols);
  const row = Math.floor(index / safeCols);
  const offset = index % safeCols;
  const col = row % 2 === 1 ? offset : safeCols - 1 - offset;
  return { row, col };
}

export interface RenderOptions {
  gauge: number;
  needles: boolean;
  stitch?: StitchPattern;
  emoteSnap?: EmoteSnapMode;
  dpr?: number;
  reducedMotion?: boolean;
  hoverPoint?: { x: number; y: number } | null;
}

/**
 * Render the card as knitting. `progress` 0..1 is how much is knitted:
 * rows appear top-to-bottom, left-to-right, needles at the leading stitch.
 * Unravelling runs the same progress backwards with a trailing yarn.
 */
export function renderKnit(
  ctx: CanvasRenderingContext2D,
  flat: HTMLCanvasElement,
  card: KnitCard,
  progress: number,
  unravelling: boolean,
  timeMs: number,
  options: RenderOptions,
) {
  const { width, height } = card;
  const stitchW = Math.max(1, Math.round(options.gauge));
  const stitchH = stitchHeightFor(stitchW);
  const stitch: StitchPattern = options.stitch ?? 'stockinette';
  const emoteSnap: EmoteSnapMode = options.emoteSnap ?? 'colourwork';
  const dpr = options.dpr ?? 1;

  ctx.clearRect(0, 0, width, height + 26);
  const grid = cellGrid(flat, card, options.gauge, emoteSnap);
  const { cols, rows } = grid;
  const total = cols * rows;
  const knitted = Math.floor(total * Math.min(1, Math.max(0, progress)));
  const knittedRows = Math.ceil(knitted / cols);
  const fullRows = Math.floor(knitted / cols);
  const partialCols = knitted % cols;
  const spec = STITCH_REGISTRY[stitch];

  // Drop shadow + dark underlay in the gaps between stitches, so the
  // swatch lifts off the stream and stitches read as yarn, not pixels.
  if (knitted > 0) {
    const underHeight = Math.min(height, knittedRows * stitchH);
    ctx.fillStyle = 'rgba(20,14,24,0.34)';
    ctx.beginPath();
    ctx.roundRect(3, 6, width - 4, underHeight - 1, 10);
    ctx.fill();
    ctx.fillStyle = css(toneRgb(hexToRgb(card.colourway.bg), -0.34));
    ctx.beginPath();
    ctx.roundRect(0, 0, width, underHeight, 9);
    ctx.fill();
  }

  const rowsCanvas = fullRows > 0
    ? ensureBakedRows(grid, fullRows, width, stitchW, stitchH, stitch, dpr)
    : null;

  if (rowsCanvas && fullRows > 0) {
    const backingDpr = grid.bakedDpr;
    const includeBottomBleed = fullRows === rows || grid.bakedRows === fullRows;
    const logicalBlitH = SPRITE_PAD + fullRows * stitchH + (includeBottomBleed ? SPRITE_PAD : 0);
    const srcH = Math.min(rowsCanvas.height, Math.ceil(logicalBlitH * backingDpr));
    const dstW = Math.round(rowsCanvas.width / backingDpr);
    const dstH = Math.round(srcH / backingDpr);
    ctx.drawImage(
      rowsCanvas,
      0, 0, rowsCanvas.width, srcH,
      -SPRITE_PAD, -SPRITE_PAD, dstW, dstH,
    );
    if (partialCols > 0 && fullRows < rows) {
      for (let offset = 0; offset < partialCols; offset++) {
        const { col } = boustrophedonCoord(fullRows * cols + offset, cols);
        drawStitchCell(ctx, grid, fullRows, col, stitchW, stitchH, spec);
      }
    }
  } else {
    for (let index = 0; index < knitted; index++) {
      const { row, col } = boustrophedonCoord(index, cols);
      drawStitchCell(ctx, grid, row, col, stitchW, stitchH, spec);
    }
  }

  if (knitted === total) {
    // Subtle top-left warm directional lighting across the swatch with a
    // cool-plum shadow falloff toward the bottom-right corner.
    const lightGrad = ctx.createLinearGradient(0, 0, width, height);
    lightGrad.addColorStop(0, 'rgba(255,248,232,0.11)');
    lightGrad.addColorStop(0.45, 'rgba(255,248,232,0)');
    lightGrad.addColorStop(1, 'rgba(26,18,34,0.14)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, width, height);

    // Stocking stitch rolls at the selvedge sides: crisp darker left/right
    // edges so the swatch sits three-dimensionally off the backdrop.
    const roll = ctx.createLinearGradient(0, 0, width, 0);
    roll.addColorStop(0, 'rgba(20,14,26,0.28)');
    roll.addColorStop(0.035, 'rgba(20,14,26,0)');
    roll.addColorStop(0.965, 'rgba(20,14,26,0)');
    roll.addColorStop(1, 'rgba(20,14,26,0.32)');
    ctx.fillStyle = roll;
    ctx.fillRect(0, 0, width, height);

    // Crisp cast-on top highlight & bind-off bottom tuck border.
    ctx.fillStyle = 'rgba(255,250,238,0.22)';
    ctx.fillRect(0, 0, width, 1);
    ctx.fillStyle = 'rgba(20,14,26,0.26)';
    ctx.fillRect(0, Math.max(0, height - 2), width, 2);
  }

  // Subtle pointer-hover fabric dent (dimple + lower-right rim highlight).
  if (
    !options.reducedMotion &&
    options.hoverPoint &&
    knitted > 0 &&
    typeof ctx.createRadialGradient === 'function'
  ) {
    const { x: hx, y: hy } = options.hoverPoint;
    const dentRadius = 62;
    if (hx >= -dentRadius && hx <= width + dentRadius && hy >= -dentRadius && hy <= height + dentRadius) {
      const grad = ctx.createRadialGradient(hx, hy, 2, hx, hy, dentRadius);
      grad.addColorStop(0, 'rgba(10, 8, 14, 0.2)');
      grad.addColorStop(0.55, 'rgba(10, 8, 14, 0.08)');
      grad.addColorStop(1, 'rgba(10, 8, 14, 0)');
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, width, Math.min(height, knittedRows * stitchH), 9);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }
  }

  if (options.needles && knitted < total && !options.reducedMotion) {
    const { row, col } = boustrophedonCoord(knitted, cols);
    const leadX = col * stitchW + stitchW / 2;
    const leadY = row * stitchH + stitchH / 2;
    const accentRgb = hexToRgb(card.colourway.accent);
    const sway = Math.sin(timeMs / 320) * 7;
    const endX = leadX + sway * 1.6;
    const endY = height + 18;
    const steps = 18;

    // 3-pass kinked trailing yarn tail: dark outline, core yarn, dashed ply highlight.
    const traceTail = () => {
      ctx.beginPath();
      ctx.moveTo(leadX, leadY);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const bx = leadX + (endX - leadX) * t + Math.sin(t * Math.PI) * 10;
        const by = leadY + (endY - leadY) * t;
        const amp = (unravelling ? 3.2 : 1.6) * Math.sin(t * Math.PI);
        const kink = Math.sin(t * 22 - timeMs / 180) * amp;
        ctx.lineTo(bx + kink, by);
      }
      ctx.stroke();
    };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = css(toneRgb(accentRgb, -0.55), 0.72);
    ctx.lineWidth = 4.2;
    traceTail();
    ctx.strokeStyle = card.colourway.accent;
    ctx.lineWidth = 2.6;
    traceTail();
    ctx.strokeStyle = css(toneRgb(accentRgb, 0.45), 0.85);
    ctx.lineWidth = 1.1;
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([2.5, 2.5]);
    traceTail();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
    ctx.restore();

    // Small bounded pool of drifting curved lint/fluff arcs while unravelling.
    if (unravelling) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = css(toneRgb(accentRgb, 0.35), 0.55);
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 6; i++) {
        const phase = (timeMs / 900 + i * 0.19) % 1;
        const driftX = leadX + Math.sin(i * 2.1 + timeMs / 420) * (10 + phase * 18);
        const driftY = leadY - phase * 16 + (i % 2 === 0 ? 4 : -2);
        const angle = i * 1.1 + phase * 2.2;
        ctx.beginPath();
        ctx.arc(driftX, driftY, 2.2 + (i % 3) * 0.9, angle, angle + 1.35);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Yarn ball at the end of the trail.
    ctx.fillStyle = card.colourway.accent;
    ctx.beginPath();
    ctx.arc(endX, height + 19, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = card.colourway.bg;
    ctx.lineWidth = 1.1;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(endX, height + 19, 4.4, i * 0.9, i * 0.9 + 2.2);
      ctx.stroke();
    }
    if (!unravelling) {
      // Two needles crossed at the leading stitch.
      ctx.strokeStyle = '#c8a165';
      ctx.lineWidth = 2.6;
      for (const angle of [-0.6, 0.35]) {
        ctx.beginPath();
        ctx.moveTo(leadX, leadY);
        ctx.lineTo(leadX + Math.cos(angle) * 44, leadY + Math.sin(angle) * 44 - 16);
        ctx.stroke();
        ctx.fillStyle = '#a87f45';
        ctx.beginPath();
        ctx.arc(leadX + Math.cos(angle) * 44, leadY + Math.sin(angle) * 44 - 16, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
