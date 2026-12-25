import { beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_EMOTE_CACHE,
  NEGATIVE_CACHE_TTL_MS,
  clearEmoteCache,
  getEmoteCacheSize,
  isAllowedEmoteUrl,
  loadEmote,
} from './emoteCache';

const httpsUrl = (path: string) => ['https:', '', 'emote.test', path].join('/');
const httpUrl = (path: string) => ['http:', '', 'emote.test', path].join('/');

class FakeImage {
  crossOrigin: string | null = null;
  naturalWidth = 0;
  complete = false;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private _src = '';

  get src() {
    return this._src;
  }

  set src(value: string) {
    this._src = value;
    this.onSrcSet(value);
  }

  constructor(private readonly onSrcSet: (url: string) => void) {}
}

describe('emoteCache (E-33)', () => {
  beforeEach(() => {
    clearEmoteCache();
  });

  it('validates https URLs and restricts data:image/ to demo mode', () => {
    expect(isAllowedEmoteUrl(httpsUrl('emote/123/2x.webp'))).toBe(true);
    expect(isAllowedEmoteUrl(httpUrl('e.png'))).toBe(false);
    expect(isAllowedEmoteUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedEmoteUrl('data:image/png;base64,AAAA', false)).toBe(false);
    expect(isAllowedEmoteUrl('data:image/png;base64,AAAA', true)).toBe(true);
  });

  it('deduplicates concurrent and repeated loads into a single CORS Image request', async () => {
    const created: FakeImage[] = [];
    const createImage = () => {
      const img = new FakeImage(() => {
        queueMicrotask(() => {
          img.naturalWidth = 28;
          img.complete = true;
          img.onload?.();
        });
      });
      created.push(img);
      return img as unknown as HTMLImageElement;
    };

    const url = httpsUrl('pog.png');
    const results = await Promise.all(
      Array.from({ length: 5 }, () => loadEmote(url, { createImage })),
    );
    expect(created).toHaveLength(1);
    expect(created[0].crossOrigin).toBe('anonymous');
    expect(results.every((r) => r === (created[0] as unknown as HTMLImageElement))).toBe(true);

    const cachedAgain = await loadEmote(url, { createImage });
    expect(created).toHaveLength(1);
    expect(cachedAgain).toBe(created[0] as unknown as HTMLImageElement);
  });

  it('negative-caches broken URLs for TTL and retries after expiry', async () => {
    let clock = 1000;
    let attempts = 0;
    let shouldFail = true;
    const createImage = () => {
      attempts++;
      const img = new FakeImage(() => {
        queueMicrotask(() => {
          if (shouldFail) {
            img.onerror?.();
          } else {
            img.naturalWidth = 32;
            img.complete = true;
            img.onload?.();
          }
        });
      });
      return img as unknown as HTMLImageElement;
    };

    const url = httpsUrl('broken.png');
    expect(await loadEmote(url, { createImage, now: () => clock })).toBeNull();
    expect(attempts).toBe(1);

    // Still inside negative-cache TTL: does not retry.
    clock += 10_000;
    expect(await loadEmote(url, { createImage, now: () => clock })).toBeNull();
    expect(attempts).toBe(1);

    // Past TTL: retries and succeeds.
    clock += NEGATIVE_CACHE_TTL_MS;
    shouldFail = false;
    const recovered = await loadEmote(url, { createImage, now: () => clock });
    expect(recovered).not.toBeNull();
    expect(attempts).toBe(2);
  });

  it('caps cache size at MAX_EMOTE_CACHE via LRU eviction', async () => {
    const createImage = () => {
      const img = new FakeImage(() => {
        img.naturalWidth = 16;
        img.complete = true;
        queueMicrotask(() => img.onload?.());
      });
      return img as unknown as HTMLImageElement;
    };

    for (let i = 0; i < MAX_EMOTE_CACHE + 25; i++) {
      await loadEmote(httpsUrl(`e-${i}.png`), { createImage });
    }
    expect(getEmoteCacheSize()).toBe(MAX_EMOTE_CACHE);
  });
});
