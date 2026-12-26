export type Platform = 'twitch' | 'kick';
/** Yarn assignment: stable per-user hash, or one colourway for everyone. */
export type YarnMode = 'per-user' | 'cream-navy' | 'navy-cream' | 'red-cream' | 'green-cream';
export type StitchPattern = 'stockinette' | 'garter' | 'seed' | 'rib';
export type EmoteSnapMode = 'colourwork' | 'yarn';
export type Backdrop = 'transparent' | 'cream' | 'navy' | 'red' | 'green';
export type MotionMode = 'auto' | 'reduce' | 'full';
export type AlignMode = 'bottom' | 'top';
export type ConfigGroup = 'connection' | 'style' | 'ui';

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
  /** Stitch fabric texture across the swatch body. */
  stitch: StitchPattern;
  /** Emote colourwork sampling: true colourwork inside emote rects, or yarn-snapped. */
  emoteSnap: EmoteSnapMode;
  /** Emote size multiplier relative to default inline emote size. */
  emoteScale: number;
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

interface BaseField<T> {
  param: string;
  default: T;
  group: ConfigGroup;
  serializeDefault?: boolean;
}

interface NumField extends BaseField<number> {
  kind: 'num';
  min: number;
  max: number;
  step: number;
  round?: boolean;
}

interface BoolField extends BaseField<boolean> {
  kind: 'bool';
}

interface EnumField<T extends string> extends BaseField<T> {
  kind: 'enum';
  values: readonly T[];
}

interface StringField extends BaseField<string> {
  kind: 'string';
  normalize?: (value: string) => string;
}

type FieldSpec<T> =
  [T] extends [number] ? NumField :
  [T] extends [boolean] ? BoolField :
  [T] extends [string] ? (EnumField<T> | StringField) :
  never;

export type ConfigSchema = { [K in keyof KnitConfig]: FieldSpec<KnitConfig[K]> };

const normalizeChannel = (value: string) =>
  value.trim().replace(/^#/, '').toLowerCase();

/** Single source of truth for every config knob: URL param name, bounds,
 * defaults, enum values, and group (connection / style / ui). */
export const CONFIG_SCHEMA: ConfigSchema = {
  platform: {
    param: 'platform', kind: 'enum', values: ['twitch', 'kick'] as const,
    default: 'twitch', group: 'connection', serializeDefault: true,
  },
  channel: {
    param: 'channel', kind: 'string', default: '', group: 'connection',
    normalize: normalizeChannel,
  },
  demo: { param: 'demo', kind: 'bool', default: false, group: 'connection' },
  maxMessages: {
    param: 'max', kind: 'num', min: 1, max: 40, step: 1, round: true,
    default: 12, group: 'style',
  },
  ttlSeconds: {
    param: 'ttl', kind: 'num', min: 0, max: 600, step: 5,
    default: 45, group: 'style',
  },
  width: {
    param: 'width', kind: 'num', min: 260, max: 900, step: 10, round: true,
    default: 440, group: 'style',
  },
  fontSize: {
    param: 'font', kind: 'num', min: 13, max: 30, step: 1, round: true,
    default: 20, group: 'style',
  },
  gauge: {
    param: 'gauge', kind: 'num', min: 2, max: 7, step: 1, round: true,
    default: 3, group: 'style',
  },
  knitMs: {
    param: 'knit', kind: 'num', min: 150, max: 4000, step: 50, round: true,
    default: 900, group: 'style',
  },
  unravelMs: {
    param: 'unravel', kind: 'num', min: 150, max: 4000, step: 50, round: true,
    default: 1100, group: 'style',
  },
  yarn: {
    param: 'yarn', kind: 'enum',
    values: ['per-user', 'cream-navy', 'navy-cream', 'red-cream', 'green-cream'] as const,
    default: 'per-user', group: 'style',
  },
  stitch: {
    param: 'stitch', kind: 'enum',
    values: ['stockinette', 'garter', 'seed', 'rib'] as const,
    default: 'stockinette', group: 'style',
  },
  emoteSnap: {
    param: 'emoteSnap', kind: 'enum',
    values: ['colourwork', 'yarn'] as const,
    default: 'colourwork', group: 'style',
  },
  emoteScale: {
    param: 'emoteScale', kind: 'num', min: 0.5, max: 3, step: 0.25,
    default: 1, group: 'style',
  },
  backdrop: {
    param: 'bg', kind: 'enum',
    values: ['transparent', 'cream', 'navy', 'red', 'green'] as const,
    default: 'transparent', group: 'style',
  },
  needles: { param: 'needles', kind: 'bool', default: true, group: 'style' },
  bands: { param: 'bands', kind: 'bool', default: true, group: 'style' },
  timestamps: { param: 'time', kind: 'bool', default: false, group: 'style' },
  align: {
    param: 'align', kind: 'enum', values: ['bottom', 'top'] as const,
    default: 'bottom', group: 'style',
  },
  motion: {
    param: 'motion', kind: 'enum', values: ['auto', 'reduce', 'full'] as const,
    default: 'auto', group: 'style',
  },
  panel: { param: 'panel', kind: 'bool', default: false, group: 'ui' },
};

const SCHEMA_KEYS = Object.keys(CONFIG_SCHEMA) as Array<keyof KnitConfig>;

export const STYLE_KEYS = SCHEMA_KEYS.filter(
  (key) => CONFIG_SCHEMA[key].group === 'style',
) as Array<Exclude<keyof KnitConfig, 'platform' | 'channel' | 'demo' | 'panel'>>;

export const DEFAULT_CONFIG: KnitConfig = SCHEMA_KEYS.reduce((acc, key) => {
  (acc as unknown as Record<string, unknown>)[key] = CONFIG_SCHEMA[key].default;
  return acc;
}, {} as KnitConfig);

export type NumericConfigKey = {
  [K in keyof KnitConfig]: KnitConfig[K] extends number ? K : never;
}[keyof KnitConfig];

export function fieldBounds(key: NumericConfigKey): { min: number; max: number; step: number } {
  const spec = CONFIG_SCHEMA[key];
  return { min: spec.min, max: spec.max, step: spec.step };
}

/** Stitches wider than this share of the font size swallow letterforms:
 * gauge is clamped to it so no setting combo knits illegible text. */
export const MAX_GAUGE_RATIO = 0.19;

export function legibleGauge(fontSize: number, gauge: number): number {
  const maxForFont = Math.max(CONFIG_SCHEMA.gauge.min, Math.floor(fontSize * MAX_GAUGE_RATIO));
  return Math.max(CONFIG_SCHEMA.gauge.min, Math.min(Math.round(gauge), maxForFont));
}

const clampNumber = (value: number, spec: NumField, fallback: number): number => {
  if (!Number.isFinite(value)) return fallback;
  const clamped = Math.min(spec.max, Math.max(spec.min, value));
  return spec.round ? Math.round(clamped) : clamped;
};

const parseBoolString = (value: string): boolean =>
  value !== '0' && value !== 'false';

function coerceField(
  spec: ConfigSchema[keyof KnitConfig],
  raw: unknown,
  fallback: unknown,
  fromUrl: boolean,
): unknown {
  if (raw === undefined || raw === null) return fallback;
  switch (spec.kind) {
    case 'num': {
      const numeric = typeof raw === 'number'
        ? raw
        : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN);
      return clampNumber(numeric, spec, fallback as number);
    }
    case 'bool': {
      if (typeof raw === 'boolean') return raw;
      if (typeof raw === 'string') return parseBoolString(raw);
      if (!fromUrl && typeof raw === 'number') return raw !== 0;
      return fallback;
    }
    case 'enum': {
      return typeof raw === 'string' && (spec.values as readonly string[]).includes(raw)
        ? raw
        : fallback;
    }
    case 'string': {
      if (typeof raw !== 'string') return fallback;
      return spec.normalize ? spec.normalize(raw) : raw;
    }
  }
}

/** Validate and clamp a partial config object against CONFIG_SCHEMA,
 * enforcing cross-field invariants like legibleGauge. */
export function clampConfig(
  input: Partial<Record<keyof KnitConfig, unknown>>,
  base: KnitConfig = DEFAULT_CONFIG,
): KnitConfig {
  const next = { ...base } as Record<string, unknown>;
  for (const key of SCHEMA_KEYS) {
    if (key in input) {
      next[key] = coerceField(CONFIG_SCHEMA[key], input[key], base[key], false);
    }
  }
  const config = next as unknown as KnitConfig;
  config.gauge = legibleGauge(config.fontSize, config.gauge);
  return config;
}

/** Overlay configuration comes from URL params, like sketchy-chat's portable
 * style URLs: ?platform=twitch&channel=name, or ?demo=1 for the simulator.
 * Only non-default settings are serialized, so OBS URLs stay short. */
export function parseConfig(search: string, base: KnitConfig = DEFAULT_CONFIG): KnitConfig {
  const params = new URLSearchParams(search);
  const next = { ...base } as Record<string, unknown>;
  for (const key of SCHEMA_KEYS) {
    const spec = CONFIG_SCHEMA[key];
    if (params.has(spec.param)) {
      next[key] = coerceField(spec, params.get(spec.param), base[key], true);
    }
  }
  const config = next as unknown as KnitConfig;
  config.gauge = legibleGauge(config.fontSize, config.gauge);
  return config;
}

export function configParams(config: KnitConfig): URLSearchParams {
  const params = new URLSearchParams();
  if (config.demo) {
    params.set(CONFIG_SCHEMA.demo.param, '1');
  } else {
    params.set(CONFIG_SCHEMA.platform.param, config.platform);
    if (config.channel) params.set(CONFIG_SCHEMA.channel.param, config.channel);
  }
  for (const key of STYLE_KEYS) {
    const spec = CONFIG_SCHEMA[key];
    const value = config[key];
    const fallback = DEFAULT_CONFIG[key];
    if (spec.kind === 'bool') {
      if (value !== fallback) params.set(spec.param, value ? '1' : '0');
    } else if (String(value) !== String(fallback)) {
      params.set(spec.param, String(value));
    }
  }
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
    const stored = JSON.parse(raw);
    if (!stored || typeof stored !== 'object') return DEFAULT_CONFIG;
    return clampConfig({
      ...(stored as Partial<Record<keyof KnitConfig, unknown>>),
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
