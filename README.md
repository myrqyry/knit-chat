# KnitChat

**Chat, knitted live.**

A standalone Twitch/Kick chat overlay where every message is a knitted
swatch: it stitches in row by row with needles at the leading edge, each
chatter gets a stable yarn colourway, mods/subs get fair-isle patterned
bands, emotes are colourwork in the row, and expired messages don't fade —
they unravel, trailing yarn and all.

Sibling to SketchyChat: same Chatbus boundary (Chatbus owns transport,
normalization and emotes; KnitChat owns rendering), different material.
No experimental HTML-in-Canvas: each message is painted to an offscreen
canvas and stitch-sampled onto the visible canvas, so it runs in OBS's
browser source.

## Quick start

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3100`, pick a platform and channel, and paste the
generated URL into an OBS Browser Source (transparent background).
`http://localhost:3100/?demo=1` runs the synthetic demo — no live chat
needed.

## URL parameters

| Param | Meaning | Default |
| --- | --- | --- |
| `platform` | `twitch` or `kick` | `twitch` |
| `channel` | channel name | — |
| `demo` | `1` for synthetic demo chat | off |
| `max` | max swatches before oldest unravel | 12 |
| `ttl` | seconds before a message unravels (0 = keep) | 45 |
| `width` | overlay width in px | 440 |
| `motion` | `reduce` to skip knit/unravel animation | OS setting |

## Scripts

```bash
pnpm dev        # Vite dev server on port 3100
pnpm build      # production bundle
pnpm typecheck
pnpm test
```

## Chatbus

`@myrqyry/chatbus` is vendored under `vendor/chatbus` as a pinned source
snapshot, exactly like sketchy-chat (see `vendor/chatbus/README.knit.md`).
The browser entrypoint (`@myrqyry/chatbus/browser`) provides read-only
Twitch/Kick transports and channel emotes with no credentials. YouTube and
TikTok need the Chatbus relay and are not wired up yet.
