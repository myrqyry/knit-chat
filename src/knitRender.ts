import type { ChatMessage } from '@myrqyry/chatbus';
import type { YarnMode } from './config';
import { colourwayFor, isPatternedBand, type Colourway } from './yarn';

// === Stitch geometry ===
// The demo knits 10x8px stitches; chat text needs a finer gauge to stay
// legible at stream scale. Gauge (stitch width) is a setting; height
// keeps the demo's squat stocking-stitch ratio.
export const DEFAULT_GAUGE = 3.0;
const STITCH_RATIO = 3.3 / 3.6;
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
}

interface Token {
  kind: 'text' | 'emote';
  text: string;
  url?: string;
  width: number;
}

export interface KnitCard {
  width: number;
  height: number;
  colourway: Colourway;
  patterned: boolean;
  /** Paint the flat card (text/emotes/bands) that stitches sample from. */
  paintFlat: (ctx: CanvasRenderingContext2D, images: Map<string, HTMLImageElement>) => void;
  emoteUrls: string[];
}

function tokenize(
  message: ChatMessage,
  measure: (text: string) => number,
  emoteSize: number,
  innerWidth: number,
): Token[] {
  const tokens: Token[] = [];
  for (const fragment of message.fragments) {
    if (fragment.type === 'emote') {
      tokens.push({ kind: 'emote', text: fragment.text, url: fragment.emote.url, width: emoteSize + 4 });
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
  const stitchW = options.gauge;
  const bodyFont = `700 ${options.fontSize}px ${FONT_STACK}`;
  const nameFont = `800 ${options.fontSize + 1}px ${FONT_STACK}`;
  const lineH = Math.round(options.fontSize * 1.38);
  const emoteSize = Math.round(options.fontSize * 1.19);
  const scratch = document.createElement('canvas').getContext('2d')!;
  scratch.font = bodyFont;
  setLetterSpacing(scratch, '0.2px');
  const inner = width - PAD * 2;
  const tokens = tokenize(message, (text) => scratch.measureText(text).width, emoteSize, inner);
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
  const bandH = patterned ? 12 : 6;
  const nameH = Math.round(options.fontSize * 1.36);
  const height = bandH * 2 + nameH + lines.length * lineH + PAD;
  const name = message.user.displayName || message.user.username;
  const time = options.timestamps
    ? new Date(message.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : '';

  const paintFlat = (ctx: CanvasRenderingContext2D, images: Map<string, HTMLImageElement>) => {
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
    // Username: heavier, letterspaced, accent yarn — hierarchy that
    // survives sampling even when body text is small.
    ctx.fillStyle = colourway.accent;
    ctx.font = nameFont;
    setLetterSpacing(ctx, '0.8px');
    ctx.textBaseline = 'top';
    ctx.fillText(name.toUpperCase(), PAD, bandH + 4);
    if (time) {
      ctx.fillStyle = colourway.ink;
      ctx.font = `700 ${Math.max(11, options.fontSize - 4)}px ${FONT_STACK}`;
      setLetterSpacing(ctx, '0px');
      ctx.textAlign = 'right';
      ctx.fillText(time, width - PAD, bandH + 7);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = colourway.ink;
    ctx.font = bodyFont;
    setLetterSpacing(ctx, '0.2px');
    lines.forEach((line, index) => {
      let x = PAD;
      const y = bandH + nameH + 2 + index * lineH;
      for (const token of line) {
        if (token.kind === 'emote' && token.url) {
          const image = images.get(token.url);
          if (image?.complete && image.naturalWidth) {
            ctx.drawImage(image, x, y - 2, emoteSize, emoteSize);
          } else {
            ctx.fillText(token.text, x, y);
          }
        } else {
          ctx.fillText(token.text, x, y);
        }
        x += token.width;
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
  };
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, value: string) {
  // Chromium (and OBS CEF) support canvas letterSpacing; older engines
  // just ignore the unknown property.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = value;
}

// === Colour: palette snapping ===
// A stitch is one yarn. Averaging the flat card (the old 2x2 sample)
// blends ink into bg at every letter edge, so text knits up muddy.
// Instead each cell votes: sample a grid, classify every sample to the
// nearest colourway yarn, and knit the cell in a single pure yarn.
// Non-bg yarn only needs a small coverage share to win the cell, which
// dilates letterforms by up to a stitch instead of eroding them.
// Colours far from every yarn (emote art) keep their own average.

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function shade([r, g, b]: Rgb, factor: number): Rgb {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return [clamp(r), clamp(g), clamp(b)];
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
const TEXT_COVERAGE = 0.35;
/** Share of far-from-yarn samples for a cell to knit as emote colour. */
const EMOTE_COVERAGE = 0.22;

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

// === Stitch sprites ===
// Shading ideas from the knitted-page demo, in canvas2d: each V leg is
// a yarn strand with a lit top, a shaded underside, ambient occlusion
// where it dives under the row above, slight per-stitch jitter and
// row-tone variation, fuzz at the silhouette. Sprites are pre-rendered
// per (colour, gauge, variant, kind) so animation frames only blit.

const SPRITE_SCALE = 4;
const SPRITE_PAD = 1.2; // css px of overflow for shadow/highlight
const spriteCache = new Map<string, HTMLCanvasElement>();

function hash01(seed: number): number {
  let value = (seed * 2654435761) >>> 0;
  value ^= value >> 15;
  value = (value * 2246822519) >>> 0;
  value ^= value >> 13;
  return (value >>> 0) / 4294967296;
}

type StitchKind = 'knit' | 'purl';

function stitchSprite(
  colour: Rgb, stitchW: number, stitchH: number, variant: number, kind: StitchKind,
): HTMLCanvasElement {
  const key = `${colour.join(',')}|${stitchW.toFixed(2)}|${variant}|${kind}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  if (spriteCache.size > 640) spriteCache.clear();

  const jitter = hash01(variant * 7 + 1) - 0.5;
  const sprite = document.createElement('canvas');
  sprite.width = Math.ceil((stitchW + SPRITE_PAD * 2) * SPRITE_SCALE);
  sprite.height = Math.ceil((stitchH + SPRITE_PAD * 2) * SPRITE_SCALE);
  const ctx = sprite.getContext('2d')!;
  ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
  ctx.translate(SPRITE_PAD, SPRITE_PAD);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const dark = shade(colour, 0.58);
  const mid = shade(colour, 0.88);
  const light = shade(colour, 1.3);
  const yarn = stitchW * 0.8;

  if (kind === 'purl') {
    // Garter bump: a horizontal yarn arc, lit on top, shadow beneath —
    // used for cast-on/bind-off edge rows.
    const cy = stitchH * 0.52;
    const rx = stitchW * 0.42;
    const ry = stitchH * 0.3;
    ctx.strokeStyle = css(dark, 0.55);
    ctx.lineWidth = yarn * 0.92;
    ctx.beginPath();
    ctx.ellipse(stitchW / 2, cy + stitchH * 0.18, rx, ry, 0, Math.PI * 0.05, Math.PI * 0.95);
    ctx.stroke();
    ctx.strokeStyle = css(colour);
    ctx.lineWidth = yarn;
    ctx.beginPath();
    ctx.ellipse(stitchW / 2 + jitter * 0.3, cy, rx, ry, 0, Math.PI * 0.02, Math.PI * 0.98);
    ctx.stroke();
    ctx.strokeStyle = css(light, 0.75);
    ctx.lineWidth = yarn * 0.36;
    ctx.beginPath();
    ctx.ellipse(stitchW / 2, cy - stitchH * 0.1, rx * 0.92, ry * 0.9, 0, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  } else {
    const topY = stitchH * 0.1;
    const botY = stitchH * 0.96;
    const leftX = stitchW * 0.16 + jitter * stitchW * 0.08;
    const rightX = stitchW * 0.84 - jitter * stitchW * 0.08;
    const midX = stitchW / 2 + jitter * stitchW * 0.05;
    const leg = (x0: number, y0: number, x1: number, y1: number) => {
      ctx.beginPath();
      // Slight bow, like yarn under tension.
      ctx.quadraticCurveTo(
        (x0 + x1) / 2 + (x0 < midX ? -stitchW * 0.04 : stitchW * 0.04),
        (y0 + y1) / 2, x1, y1,
      );
      ctx.stroke();
    };
    // Occlusion shadow where the stitch dives under the row above.
    ctx.strokeStyle = css(dark, 0.5);
    ctx.lineWidth = yarn * 1.02;
    ctx.save();
    ctx.translate(0, stitchH * 0.16);
    leg(leftX, topY, midX, botY);
    leg(rightX, topY, midX, botY);
    ctx.restore();
    // Legs: light falls from the upper left, right leg a touch darker.
    ctx.lineWidth = yarn;
    ctx.strokeStyle = css(colour);
    leg(leftX, topY, midX, botY);
    ctx.strokeStyle = css(mid);
    leg(rightX, topY, midX, botY);
    // Strand highlight along the top of each leg.
    ctx.lineWidth = yarn * 0.34;
    ctx.strokeStyle = css(light, 0.8);
    ctx.save();
    ctx.translate(-stitchW * 0.07, -stitchH * 0.07);
    leg(leftX, topY + stitchH * 0.06, midX, botY - stitchH * 0.1);
    leg(rightX, topY + stitchH * 0.06, midX, botY - stitchH * 0.1);
    ctx.restore();
    // Ply twist ticks — visible at chunky gauge, sub-pixel when fine.
    if (stitchW >= 3.4) {
      ctx.lineWidth = Math.max(0.5, stitchW * 0.13);
      ctx.strokeStyle = css(dark, 0.28);
      for (const [x0, x1] of [[leftX, midX], [rightX, midX]] as const) {
        for (const t of [0.3, 0.58]) {
          const x = x0 + (x1 - x0) * t;
          const y = topY + (botY - topY) * t;
          ctx.beginPath();
          ctx.moveTo(x - stitchW * 0.13, y - stitchH * 0.05);
          ctx.lineTo(x + stitchW * 0.13, y + stitchH * 0.09);
          ctx.stroke();
        }
      }
    }
  }
  spriteCache.set(key, sprite);
  return sprite;
}

// === Cell grid cache ===
// Sampling + snapping happens once per flat paint, not per animation
// frame. KnitMessage invalidates when it repaints (emote arrival).

interface CellGrid {
  cols: number;
  rows: number;
  gauge: number;
  colourwayName: string;
  cells: Rgb[];
}

const gridCache = new WeakMap<HTMLCanvasElement, CellGrid>();

export function invalidateKnitCache(flat: HTMLCanvasElement) {
  gridCache.delete(flat);
}

function cellGrid(flat: HTMLCanvasElement, card: KnitCard, gauge: number): CellGrid {
  const cached = gridCache.get(flat);
  if (cached && cached.gauge === gauge && cached.colourwayName === card.colourway.name) {
    return cached;
  }
  const stitchW = gauge;
  const stitchH = stitchW * STITCH_RATIO;
  const cols = Math.ceil(card.width / stitchW);
  const rows = Math.ceil(card.height / stitchH);
  const sample = flat.getContext('2d', { willReadFrequently: true })!;
  const pixels = sample.getImageData(0, 0, flat.width, flat.height).data;
  const scaleX = flat.width / card.width;
  const scaleY = flat.height / card.height;
  const cells: Rgb[] = new Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    // Row-tone: whole rows knit slightly lighter/darker, like real yarn
    // tension drifting — but never enough to hurt text contrast.
    const rowTone = 0.985 + hash01(row * 131 + 7) * 0.03;
    for (let col = 0; col < cols; col++) {
      const samples: Rgb[] = [];
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 5; sx++) {
          const px = Math.min(flat.width - 1,
            Math.floor((col * stitchW + stitchW * (0.1 + sx * 0.2)) * scaleX));
          const py = Math.min(flat.height - 1,
            Math.floor((row * stitchH + stitchH * (0.125 + sy * 0.25)) * scaleY));
          const offset = (py * flat.width + px) * 4;
          samples.push([pixels[offset], pixels[offset + 1], pixels[offset + 2]]);
        }
      }
      const base = snapCellColour(samples, card.colourway);
      const stitchTone = 0.97 + hash01(row * cols + col + 1) * 0.06;
      cells[row * cols + col] = shade(base, rowTone * stitchTone);
    }
  }
  const grid: CellGrid = { cols, rows, gauge, colourwayName: card.colourway.name, cells };
  gridCache.set(flat, grid);
  return grid;
}

export interface RenderOptions {
  gauge: number;
  needles: boolean;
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
  const stitchW = options.gauge;
  const stitchH = stitchW * STITCH_RATIO;
  ctx.clearRect(0, 0, width, height + 26);
  const grid = cellGrid(flat, card, options.gauge);
  const { cols, rows } = grid;
  const total = cols * rows;
  const knitted = Math.floor(total * Math.min(1, Math.max(0, progress)));
  const knittedRows = Math.ceil(knitted / cols);

  // Drop shadow + dark underlay in the gaps between stitches, so the
  // swatch lifts off the stream and stitches read as yarn, not pixels.
  if (knitted > 0) {
    const underHeight = Math.min(height, knittedRows * stitchH);
    ctx.fillStyle = 'rgba(20,16,8,0.32)';
    ctx.beginPath();
    ctx.roundRect(3, 6, width - 4, underHeight - 1, 10);
    ctx.fill();
    ctx.fillStyle = css(shade(hexToRgb(card.colourway.bg), 0.72));
    ctx.beginPath();
    ctx.roundRect(0, 0, width, underHeight, 9);
    ctx.fill();
  }

  for (let index = 0; index < knitted; index++) {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const kind: StitchKind = row === 0 || row === rows - 1 ? 'purl' : 'knit';
    const sprite = stitchSprite(
      grid.cells[index], stitchW, stitchH, (index * 31 + row * 7) % 4, kind,
    );
    ctx.drawImage(
      sprite,
      col * stitchW - SPRITE_PAD, row * stitchH - SPRITE_PAD,
      stitchW + SPRITE_PAD * 2, stitchH + SPRITE_PAD * 2,
    );
  }

  if (knitted === total) {
    // Stocking stitch rolls at the sides: shade the selvedges, catch a
    // highlight along the cast-on edge.
    const roll = ctx.createLinearGradient(0, 0, width, 0);
    roll.addColorStop(0, 'rgba(20,16,8,0.22)');
    roll.addColorStop(0.035, 'rgba(20,16,8,0)');
    roll.addColorStop(0.965, 'rgba(20,16,8,0)');
    roll.addColorStop(1, 'rgba(20,16,8,0.26)');
    ctx.fillStyle = roll;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(255,252,240,0.16)';
    ctx.fillRect(0, 0, width, 1.4);
  }

  if (options.needles && knitted < total) {
    const col = knitted % cols;
    const row = Math.floor(knitted / cols);
    const leadX = col * stitchW + stitchW / 2;
    const leadY = row * stitchH + stitchH / 2;
    // Trailing yarn from the leading stitch, swaying as it hangs.
    ctx.strokeStyle = card.colourway.accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(leadX, leadY);
    const sway = Math.sin(timeMs / 320) * 7;
    ctx.bezierCurveTo(
      leadX + 16, leadY + 10,
      leadX + sway, leadY + 22,
      leadX + sway * 1.6, height + 18,
    );
    ctx.stroke();
    // Yarn ball at the end of the trail.
    ctx.fillStyle = card.colourway.accent;
    ctx.beginPath();
    ctx.arc(leadX + sway * 1.6, height + 19, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = card.colourway.bg;
    ctx.lineWidth = 1.1;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(leadX + sway * 1.6, height + 19, 4.4, i * 0.9, i * 0.9 + 2.2);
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
