# AGENTS.md

## Project Overview

Browser-rendered Twitch/Kick chat overlay where messages are knitted
swatches. Sibling to sketchy-chat; same Chatbus boundary.

**Tech stack:** React 19, TypeScript, Vite 6, Chatbus (vendored snapshot).

**Chatbus boundary:** `@myrqyry/chatbus/browser` owns transport,
normalization and emotes. KnitChat owns rendering and connection UX.
Never expose provider credentials in URLs. Do not modify `vendor/chatbus`
directly; refresh it from the upstream checkout like sketchy-chat does.

## Conventions

- Imports: React → third-party → local. Single quotes, semicolons.
- Rendering: messages paint flat to an offscreen canvas, then
  `src/knitRender.ts` stitch-samples it. No HTML-in-Canvas (OBS CEF).
- Keep text legible at stream scale; stitch gauge changes need a visual check.
- Respect `prefers-reduced-motion` and `?motion=reduce`.
- Config is URL params only (`src/config.ts`); demo mode is synthetic
  (`src/demo.ts`), no provider APIs.

## Quick Reference

```bash
pnpm install
pnpm dev        # port 3100, /?demo=1 for synthetic chat
pnpm build
pnpm typecheck
pnpm test
```
