import type { ChatMessage } from '@myrqyry/chatbus';
import { colourwayFor, isPatternedBand, type Colourway } from './yarn';

// === Stitch geometry ===
// The demo knits 10x8px stitches; chat text needs a finer gauge to stay
// legible at stream scale, so cards use a finer stocking stitch.
export const STITCH_W = 3.6;
export const STITCH_H = 3.3;
const PAD = 14;
const NAME_FONT = '800 19px Georgia, serif';
const BODY_FONT = '700 18.5px Georgia, serif';
const LINE_H = 24;
const EMOTE_SIZE = 22;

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

function tokenize(message: ChatMessage, measure: (text: string) => number): Token[] {
  const tokens: Token[] = [];
  for (const fragment of message.fragments) {
    if (fragment.type === 'emote') {
      tokens.push({ kind: 'emote', text: fragment.text, url: fragment.emote.url, width: EMOTE_SIZE + 4 });
    } else {
      for (const word of fragment.text.split(/(\s+)/)) {
        if (word) tokens.push({ kind: 'text', text: word, width: measure(word) });
      }
    }
  }
  return tokens;
}

export function layoutCard(message: ChatMessage, width: number): KnitCard {
  const colourway = colourwayFor(message.user.username);
  const patterned = isPatternedBand(message.user.roles);
  const scratch = document.createElement('canvas').getContext('2d')!;
  scratch.font = BODY_FONT;
  const tokens = tokenize(message, (text) => scratch.measureText(text).width);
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
  const height = bandH * 2 + 24 + lines.length * LINE_H + PAD;
  const name = message.user.displayName || message.user.username;

  const paintFlat = (ctx: CanvasRenderingContext2D, images: Map<string, HTMLImageElement>) => {
    ctx.fillStyle = colourway.bg;
    ctx.fillRect(0, 0, width, height);
    // Fair-isle bands: alternating accent/ink diamonds, one per stitch pair.
    for (const y0 of [0, height - bandH]) {
      for (let x = 0; x < width; x += STITCH_W * 2) {
        ctx.fillStyle = (x / (STITCH_W * 2)) % 2 === 0 ? colourway.accent : colourway.ink;
        ctx.beginPath();
        ctx.moveTo(x + STITCH_W, y0 + 1);
        ctx.lineTo(x + STITCH_W * 2, y0 + bandH / 2);
        ctx.lineTo(x + STITCH_W, y0 + bandH - 1);
        ctx.lineTo(x, y0 + bandH / 2);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillStyle = colourway.accent;
    ctx.font = NAME_FONT;
    ctx.textBaseline = 'top';
    ctx.fillText(name.toUpperCase(), PAD, bandH + 4);
    ctx.fillStyle = colourway.ink;
    ctx.font = BODY_FONT;
    lines.forEach((line, index) => {
      let x = PAD;
      const y = bandH + 26 + index * LINE_H;
      for (const token of line) {
        if (token.kind === 'emote' && token.url) {
          const image = images.get(token.url);
          if (image?.complete && image.naturalWidth) {
            ctx.drawImage(image, x, y - 2, EMOTE_SIZE, EMOTE_SIZE);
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
  color: string,
  seed: number,
) {
  const wobble = ((seed * 2654435761) % 100) / 100 - 0.5;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 0.6, y + 0.4 + wobble * 0.5);
  ctx.lineTo(x + STITCH_W / 2, y + STITCH_H - 0.4);
  ctx.lineTo(x + STITCH_W - 0.6, y + 0.4 - wobble * 0.5);
  ctx.stroke();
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
) {
  const { width, height } = card;
  ctx.clearRect(0, 0, width, height + 26);
  const sample = flat.getContext('2d', { willReadFrequently: true })!;
  const pixels = sample.getImageData(0, 0, flat.width, flat.height).data;
  const scaleX = flat.width / width;
  const scaleY = flat.height / height;
  const cols = Math.ceil(width / STITCH_W);
  const rows = Math.ceil(height / STITCH_H);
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
    const x = col * STITCH_W;
    const y = row * STITCH_H;
    const px = Math.min(flat.width - 2, Math.floor((x + STITCH_W / 2) * scaleX));
    const py = Math.min(flat.height - 2, Math.floor((y + STITCH_H / 2) * scaleY));
    let r = 0, g = 0, b = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const offset = ((py + dy) * flat.width + px + dx) * 4;
      r += pixels[offset]; g += pixels[offset + 1]; b += pixels[offset + 2];
    }
    const color = `rgb(${r >> 2},${g >> 2},${b >> 2})`;
    drawStitch(ctx, x, y, color, index + 1);
  }

  if (knitted < total) {
    const col = knitted % cols;
    const row = Math.floor(knitted / cols);
    const leadX = col * STITCH_W + STITCH_W / 2;
    const leadY = row * STITCH_H + STITCH_H / 2;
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
