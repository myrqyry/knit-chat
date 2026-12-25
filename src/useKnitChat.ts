import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatConnectionState, ChatMessage } from '@myrqyry/chatbus';
import { createBrowserChatSource } from '@myrqyry/chatbus/browser';
import type { KnitConfig } from './config';
import { demoMessage } from './demo';

export interface LiveMessage {
  message: ChatMessage;
  unravelAt: number;
}

/** Maximum extra unravelling tail swatches retained beyond maxMessages
 * so extreme message bursts never queue unbounded canvases. */
export const OVERFLOW_TAIL_BUFFER = 6;

/**
 * Pure state transition for inserting a message: replaces duplicates by id,
 * computes TTL expiry, retires the oldest active swatches beyond maxMessages
 * (even when ttlSeconds > 0), and bounds total active+unravelling entries.
 */
export function enqueueMessage(
  previous: LiveMessage[],
  message: ChatMessage,
  config: Pick<KnitConfig, 'maxMessages' | 'ttlSeconds'>,
  now: number = Date.now(),
): LiveMessage[] {
  const { maxMessages, ttlSeconds } = config;
  const next: LiveMessage[] = [
    ...previous.filter((entry) => entry.message.id !== message.id),
    { message, unravelAt: ttlSeconds > 0 ? now + ttlSeconds * 1000 : 0 },
  ];

  // Walk newest-to-oldest counting active (not-yet-unravelling) swatches.
  // Overflow retires excess active entries now without resetting entries
  // that are already mid-unravel.
  let activeCount = 0;
  for (let i = next.length - 1; i >= 0; i--) {
    const entry = next[i];
    const isActive = entry.unravelAt === 0 || entry.unravelAt > now;
    if (!isActive) continue;
    activeCount++;
    if (activeCount > maxMessages) {
      next[i] = { ...entry, unravelAt: now };
    }
  }

  const hardCap = maxMessages + OVERFLOW_TAIL_BUFFER;
  if (next.length <= hardCap) return next;

  let excess = next.length - hardCap;
  const bounded: LiveMessage[] = [];
  for (const entry of next) {
    const isUnravelling = entry.unravelAt > 0 && entry.unravelAt <= now;
    if (excess > 0 && isUnravelling) {
      excess--;
      continue;
    }
    bounded.push(entry);
  }
  return bounded.length > hardCap ? bounded.slice(bounded.length - hardCap) : bounded;
}

/**
 * Chat ingestion, mirroring sketchy-chat's boundary: Chatbus owns transport,
 * normalization and emotes; KnitChat owns rendering. Browser source covers
 * Twitch/Kick read-only with no credentials; demo mode is fully synthetic.
 */
export function useKnitChat(config: KnitConfig) {
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [state, setState] = useState<ChatConnectionState>('idle');
  const [error, setError] = useState<string | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  const push = useCallback((message: ChatMessage) => {
    const { maxMessages, ttlSeconds } = configRef.current;
    setMessages((previous) =>
      enqueueMessage(previous, message, { maxMessages, ttlSeconds }));
  }, []);

  const remove = useCallback((id: string) => {
    setMessages((previous) => previous.filter((entry) => entry.message.id !== id));
  }, []);

  useEffect(() => {
    if (config.demo) {
      setState('connected');
      let index = 0;
      push(demoMessage(index++));
      const timer = window.setInterval(() => push(demoMessage(index++)), 2600);
      return () => window.clearInterval(timer);
    }
    if (!config.channel) {
      setState('idle');
      return;
    }
    setState('connecting');
    setError(null);
    const source = createBrowserChatSource();
    let emotes: Awaited<ReturnType<typeof source.emotes>>['emotes'] = {};
    let closed = false;
    source.emotes(config.channel, config.platform)
      .then((result) => { if (!closed) emotes = result.emotes; })
      .catch((err: unknown) => console.warn('[knit-chat] emote load failed', err));
    const connection = source.connect({
      platform: config.platform,
      channel: config.channel,
      getEmotes: () => emotes,
      onEvent: (event) => {
        if (event.type === 'message' && event.message) push(event.message);
        if (event.type === 'message-delete' && event.message) remove(event.message.id);
        if ((event.type === 'user-timeout' || event.type === 'user-ban') && event.user) {
          const username = event.user.username;
          const now = Date.now();
          setMessages((previous) =>
            previous.map((entry) => {
              if (entry.message.user.username !== username) return entry;
              if (entry.unravelAt > 0 && entry.unravelAt <= now) return entry;
              return { ...entry, unravelAt: now };
            }));
        }
      },
      onStateChange: setState,
      onError: (err) => setError(err.message),
    });
    return () => {
      closed = true;
      connection.close();
    };
  }, [config.channel, config.demo, config.platform, push, remove]);

  return { messages, state, error, remove };
}
