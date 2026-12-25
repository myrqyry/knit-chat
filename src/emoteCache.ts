/**
 * Shared bounded LRU emote image loader. Deduplicates concurrent and repeated
 * emote fetches across swatches, enforces CORS (`crossOrigin = 'anonymous'`),
 * validates URL schemes, and short-TTL negative-caches broken CDNs.
 */

export const MAX_EMOTE_CACHE = 256;
export const NEGATIVE_CACHE_TTL_MS = 45_000;
export const EMOTE_LOAD_TIMEOUT_MS = 10_000;

type CacheEntry =
  | { status: 'ok'; image: HTMLImageElement }
  | { status: 'pending'; promise: Promise<HTMLImageElement | null> }
  | { status: 'error'; expiresAt: number };

const cache = new Map<string, CacheEntry>();

function touch(url: string, entry: CacheEntry) {
  cache.delete(url);
  cache.set(url, entry);
  while (cache.size > MAX_EMOTE_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function isAllowedEmoteUrl(url: string, allowDataImage = false): boolean {
  if (!url) return false;
  if (allowDataImage && url.startsWith('data:image/')) return true;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

export interface LoadEmoteOptions {
  allowDataImage?: boolean;
  now?: () => number;
  timeoutMs?: number;
  createImage?: () => HTMLImageElement;
}

export function loadEmote(
  url: string,
  options: LoadEmoteOptions = {},
): Promise<HTMLImageElement | null> {
  const {
    allowDataImage = false,
    now = Date.now,
    timeoutMs = EMOTE_LOAD_TIMEOUT_MS,
    createImage = () => new Image(),
  } = options;

  if (!isAllowedEmoteUrl(url, allowDataImage)) {
    return Promise.resolve(null);
  }

  const existing = cache.get(url);
  if (existing) {
    if (existing.status === 'ok') {
      if (existing.image.naturalWidth > 0) {
        touch(url, existing);
        return Promise.resolve(existing.image);
      }
      cache.delete(url);
    } else if (existing.status === 'pending') {
      return existing.promise;
    } else if (now() < existing.expiresAt) {
      return Promise.resolve(null);
    } else {
      cache.delete(url);
    }
  }

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const image = createImage();
    let settled = false;
    const timer = timeoutMs > 0
      ? globalThis.setTimeout(() => finish(null), timeoutMs)
      : undefined;

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) globalThis.clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      if (result && result.naturalWidth > 0) {
        touch(url, { status: 'ok', image: result });
        resolve(result);
      } else {
        touch(url, { status: 'error', expiresAt: now() + NEGATIVE_CACHE_TTL_MS });
        resolve(null);
      }
    };

    image.crossOrigin = 'anonymous';
    image.onload = () => finish(image.naturalWidth > 0 ? image : null);
    image.onerror = () => finish(null);
    image.src = url;
  });

  touch(url, { status: 'pending', promise });
  return promise;
}

export function clearEmoteCache(): void {
  cache.clear();
}

export function getEmoteCacheSize(): number {
  return cache.size;
}
