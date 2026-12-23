import type { ChatMessage } from '@myrqyry/chatbus';
import type { YarnMode } from './config';
import { colourwayFor, isPatternedBand, type Colourway } from './yarn';

// === Stitch geometry ===
// The demo knits 10x8px stitches; chat text needs a finer gauge to stay
// legible at stream scale. Gauge (stitch width) is a setting; height
// keeps the demo's squat stocking-stitch ratio.
export const DEFAULT_GAUGE = 3.6;
const STITCH_RATIO = 3.3 / 3.6;
const PAD = 14;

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
): Token[] {
  const tokens: Token[] = [];
  for (const fragment of message.fragments) {
    if (fragment.type === 'emote') {
      tokens.push({ kind: 'emote', text: fragment.text, url: fragment.emote.url, width: emoteSize + 4 });
    } else {
      for (const word of fragment.text.split(/(\s+)/)) {
        if (word) tokens.push({ kind: 'text', text: word, width: measure(word) });
      }
    }
  }
  return tokens;
}

export function layoutCard(message: ChatMessage, width: number, options: CardOptions): KnitCard {
  const colourway = colourwayFor(message.user.username, options.yarn);
  const patterned = options.bands && isPatternedBand(message.user.roles);
  const stitchW = options.gauge;
  const bodyFont = `700 ${options.fontSize}px Georgia, serif`;
  const nameFont = `800 ${options.fontSize + 0.5}px Georgia, serif`;
  const lineH = Math.round(options.fontSize * 1.3);
  const emoteSize = Math.round(options.fontSize * 1.19);
  const scratch = document.createElement('canvas').getContext('2d')!;
  scratch.font = bodyFont;
  const tokens = tokenize(message, (text) => scratch.measureText(text).width, emoteSize);
  const inner = width - PAD * 2;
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
  const nameH = Math.round(options.fontSize * 1.3);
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
    ctx.fillStyle = colourway.accent;
    ctx.font = nameFont;
    ctx.textBaseline = 'top';
    ctx.fillText(name.toUpperCase(), PAD, bandH + 4);
    if (time) {
      ctx.fillStyle = colourway.ink;
      ctx.font = `700 ${Math.max(11, options.fontSize - 5)}px Georgia, serif`;
      ctx.textAlign = 'right';
      ctx.fillText(time, width - PAD, bandH + 7);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = colourway.ink;
    ctx.font = bodyFont;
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

/** Draw one stocking stitch (a V of yarn) centred in its cell. */
function drawStitch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  stitchW: number,
  stitchH: number,
  color: string,
  seed: number,
) {
  const wobble = ((seed * 2654435761) % 100) / 100 - 0.5;
  ctx.strokeStyle = color;
  ctx.lineWidth = stitchW * 0.86;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + stitchW * 0.17, y + stitchH * 0.12 + wobble * 0.5);
  ctx.lineTo(x + stitchW / 2, y + stitchH - stitchH * 0.12);
  ctx.lineTo(x + stitchW - stitchW * 0.17, y + stitchH * 0.12 - wobble * 0.5);
  ctx.stroke();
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
  const sample = flat.getContext('2d', { willReadFrequently: true })!;
  const pixels = sample.getImageData(0, 0, flat.width, flat.height).data;
  const scaleX = flat.width / width;
  const scaleY = flat.height / height;
  const cols = Math.ceil(width / stitchW);
  const rows = Math.ceil(height / stitchH);
  const total = cols * rows;
  const knitted = Math.floor(total * Math.min(1, Math.max(0, progress)));

  // Soft shadow so the swatch lifts off the stream.
  ctx.fillStyle = 'rgba(20,16,8,0.28)';
  ctx.beginPath();
  ctx.roundRect(3, 5, width - 4, height - 2, 10);
  ctx.fill();

  for (let index = 0; index < knitted; index++) {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = col * stitchW;
    const y = row * stitchH;
    const px = Math.min(flat.width - 2, Math.floor((x + stitchW / 2) * scaleX));
    const py = Math.min(flat.height - 2, Math.floor((y + stitchH / 2) * scaleY));
    let r = 0, g = 0, b = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const offset = ((py + dy) * flat.width + px + dx) * 4;
      r += pixels[offset]; g += pixels[offset + 1]; b += pixels[offset + 2];
    }
    const color = `rgb(${r >> 2},${g >> 2},${b >> 2})`;
    drawStitch(ctx, x, y, stitchW, stitchH, color, index + 1);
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
