import React, { useEffect, useMemo, useRef } from 'react';
import type { ChatMessage } from '@myrqyry/chatbus';
import type { EmoteSnapMode, KnitConfig, StitchPattern } from './config';
import { loadEmote } from './emoteCache';
import { invalidateKnitCache, layoutCard, renderKnit, type KnitCard } from './knitRender';

interface Props {
  message: ChatMessage;
  width: number;
  /** Epoch ms when the message starts unravelling; 0 = never. */
  unravelAt: number;
  reducedMotion: boolean;
  config: KnitConfig;
  onGone: (id: string) => void;
}

export interface SwatchControllerDeps {
  bornAt: number;
  reducedMotion: boolean;
  getUnravelAt: () => number;
  getKnitMs: () => number;
  getUnravelMs: () => number;
  render: (progress: number, unravelling: boolean, timeMs: number) => void;
  onGone: () => void;
  now?: () => number;
  perfNow?: () => number;
  raf?: (cb: FrameRequestCallback) => number;
  cancelRaf?: (id: number) => void;
  setTimer?: (cb: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}

export interface SwatchController {
  start: () => void;
  /** Wake a settled swatch when unravelAt changes without tearing down assets. */
  wake: () => void;
  /** Repaint immediately after an emote arrives (even when settled or reducedMotion). */
  repaintNow: () => void;
  dispose: () => void;
}

/**
 * Demand-driven animation controller for a single swatch:
 * - Runs rAF only while knitting (progress < 1) or unravelling.
 * - Stops rAF once settled and sleeps on a single timer until unravelAt.
 * - Wakes cleanly on unravelAt changes or late emote arrivals without reallocating canvases.
 */
export function createSwatchController(deps: SwatchControllerDeps): SwatchController {
  const now = deps.now ?? Date.now;
  const perfNow = deps.perfNow ?? (() => performance.now());
  const raf = deps.raf ?? ((cb) => requestAnimationFrame(cb));
  const cancelRaf = deps.cancelRaf ?? ((id) => cancelAnimationFrame(id));
  const setTimer = deps.setTimer ?? ((cb, ms) => window.setTimeout(cb, ms));
  const clearTimer = deps.clearTimer ?? ((id) => window.clearTimeout(id));

  let disposed = false;
  let gone = false;
  let frame = 0;
  let timer = 0;

  const clearScheduled = () => {
    if (frame) {
      cancelRaf(frame);
      frame = 0;
    }
    if (timer) {
      clearTimer(timer);
      timer = 0;
    }
  };

  const scheduleSettledTimer = () => {
    if (timer) {
      clearTimer(timer);
      timer = 0;
    }
    const target = deps.getUnravelAt();
    if (!target) return;
    const delay = Math.max(0, target - now());
    timer = setTimer(() => {
      timer = 0;
      if (disposed || gone) return;
      if (deps.reducedMotion) {
        gone = true;
        deps.onGone();
        return;
      }
      if (!frame) frame = raf(tick);
    }, delay);
  };

  const paintFrame = (ts: number) => {
    if (disposed || gone) return;
    const target = deps.getUnravelAt();

    if (deps.reducedMotion) {
      if (target > 0 && target <= now()) {
        gone = true;
        clearScheduled();
        deps.onGone();
        return;
      }
      deps.render(1, false, 0);
      scheduleSettledTimer();
      return;
    }

    const age = ts - deps.bornAt;
    let progress = Math.min(1, age / Math.max(1, deps.getKnitMs()));
    let unravelling = false;
    if (target > 0) {
      const until = target - now();
      if (until <= 0) {
        unravelling = true;
        progress = Math.max(0, 1 + until / Math.max(1, deps.getUnravelMs()));
        if (progress <= 0) {
          gone = true;
          clearScheduled();
          deps.onGone();
          return;
        }
      }
    }

    deps.render(progress, unravelling, ts);

    if (unravelling || progress < 1) {
      frame = raf(tick);
    } else {
      scheduleSettledTimer();
    }
  };

  const tick: FrameRequestCallback = (ts) => {
    frame = 0;
    paintFrame(ts);
  };

  return {
    start() {
      if (disposed || gone) return;
      if (deps.reducedMotion) {
        paintFrame(0);
      } else {
        frame = raf(tick);
      }
    },
    wake() {
      if (disposed || gone) return;
      clearScheduled();
      if (deps.reducedMotion) {
        paintFrame(perfNow());
      } else {
        frame = raf(tick);
      }
    },
    repaintNow() {
      if (disposed || gone) return;
      if (!frame) paintFrame(perfNow());
    },
    dispose() {
      disposed = true;
      clearScheduled();
    },
  };
}

/** One chat message as a knitted swatch: knits in, settles idle, unravels out. */
export const KnitMessage: React.FC<Props> = ({
  message, width, unravelAt, reducedMotion, config, onGone,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const {
    fontSize, gauge, yarn, bands, timestamps, needles,
    knitMs, unravelMs, stitch, emoteSnap, emoteScale, demo,
  } = config;
  const card = useMemo<KnitCard>(
    () => layoutCard(message, width, { fontSize, gauge, yarn, bands, timestamps, emoteScale }),
    [message, width, fontSize, gauge, yarn, bands, timestamps, emoteScale],
  );
  const bornRef = useRef(performance.now());
  const unravelAtRef = useRef(unravelAt);
  unravelAtRef.current = unravelAt;
  const knitMsRef = useRef(knitMs);
  knitMsRef.current = knitMs;
  const unravelMsRef = useRef(unravelMs);
  unravelMsRef.current = unravelMs;
  const needlesRef = useRef(needles);
  needlesRef.current = needles;
  const onGoneRef = useRef(onGone);
  onGoneRef.current = onGone;
  const wakeRef = useRef<() => void>(() => {});
  const repaintRef = useRef<() => void>(() => {});
  const hoverPointRef = useRef<{ x: number; y: number } | null>(null);
  const prevUnravelAtRef = useRef(unravelAt);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    const dpr = Math.max(1, Math.min(2, Math.round(window.devicePixelRatio || 1)));
    canvas.width = Math.round(card.width * dpr);
    canvas.height = Math.round((card.height + 26) * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const flat = document.createElement('canvas');
    flat.width = card.width * 2;
    flat.height = card.height * 2;
    const flatCtx = flat.getContext('2d', { willReadFrequently: true })!;
    flatCtx.scale(2, 2);

    const images = new Map<string, HTMLImageElement>();
    const paintFlatAndInvalidate = () => {
      card.paintFlat(flatCtx, images);
      invalidateKnitCache(flat);
    };
    paintFlatAndInvalidate();

    const stitchPattern: StitchPattern = stitch;
    const snapMode: EmoteSnapMode = emoteSnap;

    const controller = createSwatchController({
      bornAt: bornRef.current,
      reducedMotion,
      getUnravelAt: () => unravelAtRef.current,
      getKnitMs: () => knitMsRef.current,
      getUnravelMs: () => unravelMsRef.current,
      render: (progress, unravelling, timeMs) => {
        renderKnit(ctx, flat, card, progress, unravelling, timeMs, {
          gauge,
          needles: needlesRef.current,
          stitch: stitchPattern,
          emoteSnap: snapMode,
          dpr,
          reducedMotion,
          hoverPoint: hoverPointRef.current,
        });
      },
      onGone: () => onGoneRef.current(message.id),
    });

    wakeRef.current = () => controller.wake();
    repaintRef.current = () => controller.repaintNow();
    controller.start();

    const uniqueUrls = [...new Set(card.emoteUrls)];
    let repaintQueued = false;
    const scheduleEmoteRepaint = () => {
      if (repaintQueued || cancelled) return;
      repaintQueued = true;
      queueMicrotask(() => {
        repaintQueued = false;
        if (cancelled) return;
        paintFlatAndInvalidate();
        controller.repaintNow();
      });
    };

    for (const url of uniqueUrls) {
      void loadEmote(url, { allowDataImage: demo }).then((image) => {
        if (cancelled || !image) return;
        images.set(url, image);
        scheduleEmoteRepaint();
      });
    }

    return () => {
      cancelled = true;
      wakeRef.current = () => {};
      repaintRef.current = () => {};
      controller.dispose();
    };
  }, [card, message.id, reducedMotion, gauge, stitch, emoteSnap, demo]);

  // Wake an idle/settled swatch when unravelAt changes (overflow, timeout, ban)
  // without tearing down canvases or re-fetching emotes.
  useEffect(() => {
    if (prevUnravelAtRef.current !== unravelAt) {
      prevUnravelAtRef.current = unravelAt;
      wakeRef.current();
    }
  }, [unravelAt]);

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (reducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    hoverPointRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    repaintRef.current();
  };

  const handlePointerLeave = () => {
    if (!hoverPointRef.current) return;
    hoverPointRef.current = null;
    repaintRef.current();
  };

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={`${message.user.displayName || message.user.username}: ${message.text}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{ width: card.width, height: card.height + 26, display: 'block' }}
    />
  );
};
