import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatConnectionState, ChatMessage } from '@myrqyry/chatbus';
import { createBrowserChatSource } from '@myrqyry/chatbus/browser';
import type { KnitConfig } from './config';
import { demoMessage } from './demo';

export interface LiveMessage {
  message: ChatMessage;
  unravelAt: number;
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
    setMessages((previous) => {
      const next = [
        ...previous.filter((entry) => entry.message.id !== message.id),
        { message, unravelAt: ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : 0 },
      ];
      // Overflow retires the oldest swatches by unravelling them now.
      return next.map((entry, index) =>
        index < next.length - maxMessages && !entry.unravelAt
          ? { ...entry, unravelAt: Date.now() }
          : entry);
    });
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
          setMessages((previous) =>
            previous.map((entry) =>
              entry.message.user.username === username
                ? { ...entry, unravelAt: Date.now() }
                : entry));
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
