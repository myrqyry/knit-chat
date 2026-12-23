import type { YarnMode } from './config';

/** Yarn palettes from the knitted-page demo: bg / ink / accent per colourway. */
export interface Colourway {
  name: string;
  bg: string;
  ink: string;
  accent: string;
}

export const COLOURWAYS: Colourway[] = [
  { name: 'cream-navy', bg: '#efe4cc', ink: '#1f3157', accent: '#c63f2c' },
  { name: 'navy-cream', bg: '#1f3157', ink: '#f1e7d0', accent: '#e9a63a' },
  { name: 'red-cream', bg: '#b93a2a', ink: '#f4ead6', accent: '#1d2b4d' },
  { name: 'green-cream', bg: '#2c5a47', ink: '#f1e7d0', accent: '#e7ae45' },
];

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
