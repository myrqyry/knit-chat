export type Platform = 'twitch' | 'kick';
/** Yarn assignment: stable per-user hash, or one colourway for everyone. */
export type YarnMode = 'per-user' | 'cream-navy' | 'navy-cream' | 'red-cream' | 'green-cream';
export type Backdrop = 'transparent' | 'cream' | 'navy' | 'red' | 'green';
export type MotionMode = 'auto' | 'reduce' | 'full';
export type AlignMode = 'bottom' | 'top';

export interface KnitConfig {
  platform: Platform;
  channel: string;
  demo: boolean;
  maxMessages: number;
  ttlSeconds: number;
  width: number;
  /** Body text size in px; the username knits a touch larger. */
  fontSize: number;
  /** Stitch width in px — the chunkiness knob. Height scales with it. */
  gauge: number;
  knitMs: number;
  unravelMs: number;
  yarn: YarnMode;
  backdrop: Backdrop;
  /** Needles, trailing yarn and yarn ball at the leading stitch. */
  needles: boolean;
  /** Fair-isle patterned bands for mods/subs. */
  bands: boolean;
  timestamps: boolean;
  align: AlignMode;
  motion: MotionMode;
  /** Show the pattern-book settings panel over the overlay (never in OBS). */
  panel: boolean;
}

export const DEFAULT_CONFIG: KnitConfig = {
  platform: 'twitch',
  channel: '',
  demo: false,
  maxMessages: 12,
  ttlSeconds: 45,
  width: 440,
  fontSize: 19.5,
  gauge: 3.0,
  knitMs: 900,
  unravelMs: 1100,
  yarn: 'per-user',
  backdrop: 'transparent',
  needles: true,
  bands: true,
  timestamps: false,
  align: 'bottom',
  motion: 'auto',
  panel: false,
};

/** Stitches wider than this share of the font size swallow letterforms:
 * gauge is clamped to it so no setting combo knits illegible text. */
export const MAX_GAUGE_RATIO = 0.19;

export function legibleGauge(fontSize: number, gauge: number): number {
  return Math.round(Math.min(gauge, fontSize * MAX_GAUGE_RATIO) * 100) / 100;
}

const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

const num = (params: URLSearchParams, key: string, min: number, max: number, fallback: number) =>
  params.has(key) ? clamp(Number(params.get(key)), min, max, fallback) : fallback;

const bool = (params: URLSearchParams, key: string, fallback: boolean) => {
  const value = params.get(key);
  if (value === null) return fallback;
  return value !== '0' && value !== 'false';
};

const oneOf = <T extends string>(params: URLSearchParams, key: string, allowed: T[], fallback: T): T => {
  const value = params.get(key) as T | null;
  return value !== null && allowed.includes(value) ? value : fallback;
};

/** Overlay configuration comes from URL params, like sketchy-chat's portable
 * style URLs: ?platform=twitch&channel=name, or ?demo=1 for the simulator.
 * Only non-default settings are serialized, so OBS URLs stay short. */
export function parseConfig(search: string, base: KnitConfig = DEFAULT_CONFIG): KnitConfig {
  const params = new URLSearchParams(search);
  const config: KnitConfig = {
    platform: oneOf(params, 'platform', ['twitch', 'kick'], base.platform),
    channel: params.has('channel')
      ? (params.get('channel') ?? '').trim().replace(/^#/, '').toLowerCase()
      : base.channel,
    demo: params.has('demo') ? params.get('demo') !== '0' : base.demo,
    maxMessages: Math.round(num(params, 'max', 1, 40, base.maxMessages)),
    ttlSeconds: num(params, 'ttl', 0, 600, base.ttlSeconds),
    width: Math.round(num(params, 'width', 260, 900, base.width)),
    fontSize: num(params, 'font', 13, 30, base.fontSize),
    gauge: num(params, 'gauge', 2.2, 7, base.gauge),
    knitMs: Math.round(num(params, 'knit', 150, 4000, base.knitMs)),
    unravelMs: Math.round(num(params, 'unravel', 150, 4000, base.unravelMs)),
    yarn: oneOf(params, 'yarn',
      ['per-user', 'cream-navy', 'navy-cream', 'red-cream', 'green-cream'], base.yarn),
    backdrop: oneOf(params, 'bg', ['transparent', 'cream', 'navy', 'red', 'green'], base.backdrop),
    needles: bool(params, 'needles', base.needles),
    bands: bool(params, 'bands', base.bands),
    timestamps: bool(params, 'time', base.timestamps),
    align: oneOf(params, 'align', ['bottom', 'top'], base.align),
    motion: oneOf(params, 'motion', ['auto', 'reduce', 'full'], base.motion),
    panel: bool(params, 'panel', base.panel),
  };
  config.gauge = legibleGauge(config.fontSize, config.gauge);
  return config;
}

export function configParams(config: KnitConfig): URLSearchParams {
  const params = new URLSearchParams();
  if (config.demo) params.set('demo', '1');
  else {
    params.set('platform', config.platform);
    if (config.channel) params.set('channel', config.channel);
  }
  const set = (key: string, value: string | number, fallback: string | number) => {
    if (String(value) !== String(fallback)) params.set(key, String(value));
  };
  set('max', config.maxMessages, DEFAULT_CONFIG.maxMessages);
  set('ttl', config.ttlSeconds, DEFAULT_CONFIG.ttlSeconds);
  set('width', config.width, DEFAULT_CONFIG.width);
  set('font', config.fontSize, DEFAULT_CONFIG.fontSize);
  set('gauge', config.gauge, DEFAULT_CONFIG.gauge);
  set('knit', config.knitMs, DEFAULT_CONFIG.knitMs);
  set('unravel', config.unravelMs, DEFAULT_CONFIG.unravelMs);
  set('yarn', config.yarn, DEFAULT_CONFIG.yarn);
  set('bg', config.backdrop, DEFAULT_CONFIG.backdrop);
  set('needles', config.needles ? 1 : 0, 1);
  set('bands', config.bands ? 1 : 0, 1);
  set('time', config.timestamps ? 1 : 0, 0);
  set('align', config.align, DEFAULT_CONFIG.align);
  set('motion', config.motion, DEFAULT_CONFIG.motion);
  return params;
}

export function overlayUrl(config: KnitConfig, origin: string): string {
  return `${origin}/?${configParams(config).toString()}`;
}

/** Setup-view persistence, sketchy-chat style: versioned JSON in
 * localStorage. Applied only in the setup view, never over an OBS URL —
 * an overlay URL fully describes itself. */
const STORAGE_KEY = 'knit-chat-settings-v1';

export function loadStoredConfig(): KnitConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const stored = JSON.parse(raw) as Partial<KnitConfig>;
    // Round-trip through params so stored values get the same clamping.
    const merged = { ...DEFAULT_CONFIG, ...stored };
    return parseConfig(configParams(merged).toString(), {
      ...merged,
      platform: merged.platform === 'kick' ? 'kick' : 'twitch',
      channel: typeof merged.channel === 'string' ? merged.channel : '',
      demo: false,
      panel: false,
    });
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function storeConfig(config: KnitConfig): void {
  try {
    const { demo: _demo, panel: _panel, ...rest } = config;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
  } catch {
    // Private mode etc. — settings still live in the URL.
  }
}
