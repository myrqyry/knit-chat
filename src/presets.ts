import {
  DEFAULT_CONFIG, STYLE_KEYS, clampConfig, type KnitConfig,
} from './config';

/** A pattern is the style half of the config — everything except the
 * connection (platform/channel/demo) and the panel itself. Applying a
 * pattern restyles the knitting, never reconnects the chat. */
export type PatternStyle = Omit<KnitConfig, 'platform' | 'channel' | 'demo' | 'panel'>;

export interface Pattern {
  id: string;
  name: string;
  blurb: string;
  style: PatternStyle;
}

export interface UserPattern {
  id: string;
  name: string;
  style: PatternStyle;
  createdAt: number;
}

const style = (patch: Partial<PatternStyle>): PatternStyle => {
  const { platform: _p, channel: _c, demo: _d, panel: _panel, ...defaults } = DEFAULT_CONFIG;
  return { ...defaults, ...patch };
};

export const BUILTIN_PATTERNS: Pattern[] = [
  {
    id: 'cozy-default',
    name: 'Cozy Default',
    blurb: 'The house pattern — per-chatter yarn, transparent for OBS.',
    style: style({}),
  },
  {
    id: 'chunky-scarf',
    name: 'Chunky Scarf',
    blurb: 'Big stitches, big text, reads from across the room.',
    style: style({
      gauge: 4.6, fontSize: 26, width: 520, maxMessages: 8,
      knitMs: 1200, unravelMs: 1400, ttlSeconds: 60,
    }),
  },
  {
    id: 'fine-lace',
    name: 'Fine Lace',
    blurb: 'Fine gauge, small text, lots of swatches on the needles.',
    style: style({
      gauge: 2.4, fontSize: 15, width: 380, maxMessages: 20,
      knitMs: 600, unravelMs: 800, ttlSeconds: 90, needles: false,
    }),
  },
  {
    id: 'fair-isle-night',
    name: 'Fair Isle Night',
    blurb: 'Navy knit backdrop, patterned bands, timestamps in the row.',
    style: style({
      backdrop: 'navy', bands: true, timestamps: true,
      gauge: 3.4, fontSize: 19.5, knitMs: 1100, unravelMs: 1300,
    }),
  },
  {
    id: 'speed-knit',
    name: 'Speed Knit',
    blurb: 'For busy chat — stitches fly in, swatches move on fast.',
    style: style({
      knitMs: 250, unravelMs: 300, ttlSeconds: 15, maxMessages: 16,
      gauge: 2.9, fontSize: 18,
    }),
  },
  {
    id: 'slow-sunday',
    name: 'Slow Sunday',
    blurb: 'Cream backdrop, unhurried needles, swatches linger.',
    style: style({
      backdrop: 'cream', yarn: 'green-cream', knitMs: 2200, unravelMs: 2600,
      ttlSeconds: 180, maxMessages: 8, gauge: 3.8, fontSize: 21, width: 480,
    }),
  },
];

export function styleFromConfig(config: KnitConfig): PatternStyle {
  const out = {} as Record<string, unknown>;
  for (const key of STYLE_KEYS) {
    out[key] = config[key];
  }
  return out as unknown as PatternStyle;
}

/** Apply a pattern's style, preserving platform/channel/demo/panel. */
export function applyPattern(config: KnitConfig, patternStyle: PatternStyle): KnitConfig {
  return { ...config, ...sanitizeStyle(patternStyle) };
}

export function styleMatches(config: KnitConfig, patternStyle: PatternStyle): boolean {
  const current = styleFromConfig(config);
  return STYLE_KEYS.every((key) => current[key] === patternStyle[key]);
}

/** Clamp/validate an untrusted style object directly against CONFIG_SCHEMA,
 * stripping any connection/UI keys and landing invalid values on defaults. */
export function sanitizeStyle(input: unknown): PatternStyle {
  const raw = (input && typeof input === 'object')
    ? input as Record<string, unknown>
    : {};
  const picked: Partial<Record<keyof KnitConfig, unknown>> = {};
  for (const key of STYLE_KEYS) {
    if (key in raw) picked[key] = raw[key];
  }
  return styleFromConfig(clampConfig(picked, DEFAULT_CONFIG));
}

/** User patterns, sketchy-chat style: versioned JSON in localStorage. */
export const PATTERNS_STORAGE_KEY = 'knit-chat-patterns-v1';

interface StoredPatterns {
  version: 1;
  patterns: UserPattern[];
}

export function parseStoredPatterns(raw: string | null): UserPattern[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Partial<StoredPatterns>;
    if (parsed.version !== 1 || !Array.isArray(parsed.patterns)) return [];
    return parsed.patterns
      .filter((p): p is UserPattern =>
        !!p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim().length > 0)
      .map((p) => ({
        id: p.id,
        name: p.name.trim().slice(0, 60),
        style: sanitizeStyle(p.style),
        createdAt: typeof p.createdAt === 'number' ? p.createdAt : 0,
      }));
  } catch {
    return [];
  }
}

export function serializePatterns(patterns: UserPattern[]): string {
  const stored: StoredPatterns = { version: 1, patterns };
  return JSON.stringify(stored);
}

export function loadUserPatterns(): UserPattern[] {
  try {
    return parseStoredPatterns(window.localStorage.getItem(PATTERNS_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function storeUserPatterns(patterns: UserPattern[]): void {
  try {
    window.localStorage.setItem(PATTERNS_STORAGE_KEY, serializePatterns(patterns));
  } catch {
    // Private mode etc. — patterns just won't persist.
  }
}

export function makeUserPattern(
  name: string, config: KnitConfig, now: number = Date.now(),
): UserPattern {
  return {
    id: `user-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim().slice(0, 60) || 'My pattern',
    style: styleFromConfig(config),
    createdAt: now,
  };
}

export function renamePattern(
  patterns: UserPattern[], id: string, name: string,
): UserPattern[] {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) return patterns;
  return patterns.map((p) => (p.id === id ? { ...p, name: trimmed } : p));
}

export function deletePattern(patterns: UserPattern[], id: string): UserPattern[] {
  return patterns.filter((p) => p.id !== id);
}

/** Portable pattern JSON for copy/paste sharing, like sketchy-chat's
 * preset export — style only, never channel or credentials. */
export function exportPatternJson(name: string, patternStyle: PatternStyle): string {
  return JSON.stringify(
    { kind: 'knit-chat-pattern', version: 1, name, style: patternStyle }, null, 2,
  );
}

export function importPatternJson(text: string): { name: string; style: PatternStyle } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That is not valid JSON — paste a whole exported pattern.');
  }
  const record = parsed as { kind?: unknown; version?: unknown; name?: unknown; style?: unknown };
  if (!record || typeof record !== 'object' || record.kind !== 'knit-chat-pattern') {
    throw new Error('That JSON is not a KnitChat pattern.');
  }
  if (record.version !== 1) {
    throw new Error(`Unsupported pattern version: ${String(record.version)}`);
  }
  const name = typeof record.name === 'string' && record.name.trim()
    ? record.name.trim().slice(0, 60) : 'Imported pattern';
  return { name, style: sanitizeStyle(record.style) };
}
