import React, { useEffect, useMemo, useRef } from 'react';
import type { ChatMessage } from '@myrqyry/chatbus';
import type { KnitConfig } from './config';
import { invalidateKnitCache, layoutCard, renderKnit } from './knitRender';

interface Props {
  message: ChatMessage;
  width: number;
  /** Epoch ms when the message starts unravelling; 0 = never. */
  unravelAt: number;
  reducedMotion: boolean;
  config: KnitConfig;
  onGone: (id: string) => void;
}

/** One chat message as a knitted swatch: knits in, unravels out. */
export const KnitMessage: React.FC<Props> = ({
  message, width, unravelAt, reducedMotion, config, onGone,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { fontSize, gauge, yarn, bands, timestamps, needles, knitMs, unravelMs } = config;
  const card = useMemo(
    () => layoutCard(message, width, { fontSize, gauge, yarn, bands, timestamps }),
    [message, width, fontSize, gauge, yarn, bands, timestamps],
  );
  const bornRef = useRef(performance.now());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = card.width * dpr;
    canvas.height = (card.height + 26) * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    const flat = document.createElement('canvas');
    flat.width = card.width * 2;
    flat.height = card.height * 2;
    const flatCtx = flat.getContext('2d', { willReadFrequently: true })!;
    flatCtx.scale(2, 2);
    const images = new Map<string, HTMLImageElement>();
    const paint = () => { card.paintFlat(flatCtx, images); invalidateKnitCache(flat); };
    paint();
    for (const url of card.emoteUrls) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        images.set(url, image);
        paint();
      };
      image.src = url;
    }

    const renderOptions = { gauge, needles };
    if (reducedMotion) {
      renderKnit(ctx, flat, card, 1, false, 0, renderOptions);
      if (!unravelAt) return;
      const timer = window.setTimeout(() => onGone(message.id), Math.max(0, unravelAt - Date.now()));
      return () => window.clearTimeout(timer);
    }

    let frame = 0;
    const tick = (now: number) => {
      const age = now - bornRef.current;
      let progress = Math.min(1, age / knitMs);
      let unravelling = false;
      if (unravelAt) {
        const until = unravelAt - Date.now();
        if (until <= 0) {
          unravelling = true;
          progress = Math.max(0, 1 + until / unravelMs);
          if (progress <= 0) {
            onGone(message.id);
            return;
          }
        }
      }
      renderKnit(ctx, flat, card, progress, unravelling, now, renderOptions);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [card, message.id, onGone, reducedMotion, unravelAt, gauge, needles, knitMs, unravelMs]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={`${message.user.displayName || message.user.username}: ${message.text}`}
      style={{ width: card.width, height: card.height + 26, display: 'block' }}
    />
  );
};
