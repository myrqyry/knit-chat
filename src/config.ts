export type Platform = 'twitch' | 'kick';

export interface KnitConfig {
  platform: Platform;
  channel: string;
  demo: boolean;
  maxMessages: number;
  ttlSeconds: number;
  width: number;
  reducedMotion: boolean;
}

const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Overlay configuration comes from URL params, like sketchy-chat's portable
 * style URLs: ?platform=twitch&channel=name, or ?demo=1 for the simulator. */
export function parseConfig(search: string): KnitConfig {
  const params = new URLSearchParams(search);
  const platform = params.get('platform') === 'kick' ? 'kick' : 'twitch';
  return {
    platform,
    channel: (params.get('channel') ?? '').trim().replace(/^#/, '').toLowerCase(),
    demo: params.get('demo') === '1' || params.has('demo'),
    maxMessages: clamp(Number(params.get('max')), 1, 40, 12),
    ttlSeconds: clamp(Number(params.get('ttl')), 0, 600, 45),
    width: clamp(Number(params.get('width')), 260, 900, 440),
    reducedMotion: params.get('motion') === 'reduce',
  };
}

export function overlayUrl(config: KnitConfig, origin: string): string {
  const params = new URLSearchParams();
  if (config.demo) params.set('demo', '1');
  else {
    params.set('platform', config.platform);
    params.set('channel', config.channel);
  }
  params.set('max', String(config.maxMessages));
  params.set('ttl', String(config.ttlSeconds));
  params.set('width', String(config.width));
  return `${origin}/?${params.toString()}`;
}
