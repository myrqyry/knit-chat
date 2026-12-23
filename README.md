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

Open `http://localhost:3100` for the pattern book: pick a platform and
channel, choose your yarn and gauge while a live demo preview re-knits,
then copy the generated URL into an OBS Browser Source. Every setting is
encoded in the URL (only non-defaults, so it stays short); the setup view
also remembers your pattern in localStorage. The pattern book opens with
**patterns** — built-ins (Cozy Default, Chunky Scarf, Fine Lace, Fair Isle
Night, Speed Knit, Slow Sunday) plus your own saved patterns (versioned
localStorage, rename/delete, copy/paste JSON export/import). Patterns are
style only: applying one never changes platform, channel, or demo mode, and
the OBS URL updates immediately. `?demo=1` runs the synthetic
demo — no live chat needed — and `?panel=1` opens the pattern book over
any overlay (never include it in OBS).

## URL parameters

| Param | Meaning | Default |
| --- | --- | --- |
| `platform` | `twitch` or `kick` | `twitch` |
| `channel` | channel name | — |
| `demo` | `1` for synthetic demo chat | off |
| `max` | max swatches before oldest unravel | 12 |
| `ttl` | seconds before a message unravels (0 = keep) | 45 |
| `width` | overlay width in px | 440 |
| `motion` | `auto`, `full`, or `reduce` (skip knit/unravel animation) | `auto` |
| `font` | body text size in px | 19.5 |
| `gauge` | stitch width in px (chunkiness) | 3.0 (clamped to 19% of font) |
| `knit` / `unravel` | knit-in / unravel time in ms | 900 / 1100 |
| `yarn` | `per-user` or one colourway for everyone (`cream-navy`, `navy-cream`, `red-cream`, `green-cream`) | `per-user` |
| `bg` | backdrop: `transparent`, `cream`, `navy`, `red`, `green` | `transparent` |
| `needles` | `0` hides needles, trailing yarn and yarn ball | on |
| `bands` | `0` hides fair-isle mod/sub bands | on |
| `time` | `1` shows timestamps | off |
| `align` | newest swatch at `bottom` or `top` | `bottom` |
| `panel` | `1` opens the pattern book over the overlay | off |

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
