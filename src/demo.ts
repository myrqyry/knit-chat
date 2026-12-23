import type { ChatMessage } from '@myrqyry/chatbus';

/** Synthetic chat for ?demo=1, mirroring sketchy-chat's stage simulator:
 * no provider or live history APIs, just enough to see the knitting. */
const SAMPLES: Array<[string, string, string[]?]> = [
  ['myrqyry', 'wait, chat is being knitted live??'],
  ['droplette_fan', 'the red yarn is mine, calling it now'],
  ['cozy_mod', 'messages unravel when they expire, obviously', ['moderator']],
  ['stitch_witch', 'this is a longer message to check wrapping and that the stitches stay legible at stream scale'],
  ['yarn_baller', 'POG the needles actually move'],
  ['sub_sam', 'patterned band gang checking in', ['subscriber']],
  ['purl_jam', 'knit one, purl two, raid incoming'],
  ['grandma_approved', 'finally, a chat overlay with proper tension'],
];

export function demoMessage(index: number): ChatMessage {
  const [username, text, roles] = SAMPLES[index % SAMPLES.length];
  return {
    id: `demo:${index}`,
    platform: 'custom',
    user: { platform: 'custom', username, displayName: username, roles },
    text,
    fragments: [{ type: 'text', text }],
    timestamp: Date.now(),
  };
}
