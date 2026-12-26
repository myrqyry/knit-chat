import type { YarnMode } from './config';

/** Yarn palettes from the knitted-page demo: bg / ink / accent per colourway. */
export interface Colourway {
  name: string;
  bg: string;
  ink: string;
  accent: string;
}

export const COLOURWAYS: Colourway[] = [
  // Original core colourways (IDs and hex values preserved for backwards compatibility)
  { name: 'cream-navy', bg: '#efe4cc', ink: '#1f3157', accent: '#c63f2c' },
  { name: 'navy-cream', bg: '#1f3157', ink: '#f1e7d0', accent: '#e9a63a' },
  { name: 'red-cream', bg: '#b93a2a', ink: '#f4ead6', accent: '#1d2b4d' },
  { name: 'green-cream', bg: '#2c5a47', ink: '#f1e7d0', accent: '#e7ae45' },
  // Warm & cool neutrals
  { name: 'oat-espresso', bg: '#e6dcc8', ink: '#332720', accent: '#b06c41' },
  { name: 'linen-charcoal', bg: '#eae5db', ink: '#26292e', accent: '#8c5a3c' },
  { name: 'stone-ink', bg: '#cfd3d6', ink: '#1d232b', accent: '#b5483a' },
  { name: 'charcoal-oat', bg: '#26292e', ink: '#ece5d7', accent: '#d9a441' },
  { name: 'slate-cream', bg: '#414c59', ink: '#f2ead9', accent: '#e08e5a' },
  // Earth tones
  { name: 'cocoa-cream', bg: '#4e3529', ink: '#f3e8d6', accent: '#d99a4e' },
  { name: 'umber-oat', bg: '#6a442d', ink: '#f4ead9', accent: '#88a87e' },
  { name: 'walnut-sage', bg: '#3c2c23', ink: '#ede3d0', accent: '#7a9c74' },
  // Terracotta, rust & coral
  { name: 'terracotta-cream', bg: '#b8563c', ink: '#f7eee0', accent: '#284255' },
  { name: 'rust-oat', bg: '#963f26', ink: '#f4e8d3', accent: '#e3b14a' },
  { name: 'coral-indigo', bg: '#e07b62', ink: '#232842', accent: '#f6ecdb' },
  { name: 'blush-umber', bg: '#f0d5cd', ink: '#4a2520', accent: '#a64638' },
  // Berry, rose & plum
  { name: 'berry-cream', bg: '#7d2948', ink: '#f6ebe1', accent: '#e8b25a' },
  { name: 'rose-plum', bg: '#e8c4ca', ink: '#421d33', accent: '#8e3252' },
  { name: 'plum-oat', bg: '#472947', ink: '#f3e8dc', accent: '#df8b6b' },
  { name: 'mulberry-gold', bg: '#5c2240', ink: '#f6ecdc', accent: '#e6be53' },
  // Mustard, ochre & gold
  { name: 'mustard-navy', bg: '#d49e32', ink: '#1b2740', accent: '#8f3126' },
  { name: 'ochre-espresso', bg: '#c78d36', ink: '#2b1e16', accent: '#315c54' },
  { name: 'honey-plum', bg: '#f2d68a', ink: '#362038', accent: '#b84a39' },
  // Forest, moss, sage & mint
  { name: 'moss-cream', bg: '#4e6138', ink: '#f2ebd8', accent: '#d98c4a' },
  { name: 'sage-forest', bg: '#c7d1be', ink: '#1f3328', accent: '#b85239' },
  { name: 'mint-pine', bg: '#c4ded3', ink: '#16362c', accent: '#c9593e' },
  // Teal, cobalt, indigo & denim
  { name: 'teal-cream', bg: '#1f5e61', ink: '#f1ead8', accent: '#e39a4b' },
  { name: 'cobalt-cream', bg: '#21488a', ink: '#f3ecdc', accent: '#f0a83e' },
  { name: 'indigo-gold', bg: '#23244f', ink: '#f2e9d8', accent: '#e8a845' },
  { name: 'denim-oat', bg: '#3b5d82', ink: '#f3ebd9', accent: '#d96b43' },
];

export const COLOURWAY_IDS = COLOURWAYS.map((colourway) => colourway.name);

/** Distinct RGB dye palette drawn from every curated colourway (bg, ink, accent)
 * for colourwork emote quantization without collapsing to muddy blends. */
export const YARN_DYE_HEXES: readonly string[] = Array.from(
  new Set(COLOURWAYS.flatMap((c) => [c.bg, c.ink, c.accent])),
);

/** Stable per-user yarn: same chatter, same colourway, every session.
 * A named yarn mode knits everyone from the same ball instead. */
export function colourwayFor(username: string, yarn: YarnMode = 'per-user'): Colourway {
  if (yarn !== 'per-user') {
    return COLOURWAYS.find((colourway) => colourway.name === yarn) ?? COLOURWAYS[0];
  }
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = (hash * 31 + username.charCodeAt(i)) >>> 0;
  }
  return COLOURWAYS[hash % COLOURWAYS.length];
}

export function isPatternedBand(roles: string[] | undefined): boolean {
  return !!roles?.some((role) =>
    ['moderator', 'broadcaster', 'subscriber', 'founder'].includes(role));
}
