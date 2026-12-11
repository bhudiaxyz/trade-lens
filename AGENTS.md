# AGENTS

Instructions for coding agents working in this repository. Explicit user instructions take priority.

## Project facts

- Trade Lens: a stock market trading and analysis tool. TypeScript, Vite, three.js; package manager npm. `CONTRIBUTING.md` is the design document.
- Commands:
  - `npm run dev`: dev server on port 5392 (`/trade-lens/`).
  - `npm run typecheck`.
  - `npm run build`.
  - `npm run format`: Prettier (run it on the files you touch only).

## Working

- Read the files the user names first, then expand only as far as needed. Use `rg` and targeted globs; skip `node_modules`, `dist` and lockfiles.
- Make the smallest change that fully solves the task. No unrelated refactors, cleanup, dependency changes or formatting.
- Follow existing conventions and reuse existing helpers before adding new ones. Avoid abstractions for a single use.
- No `any`, `@ts-ignore` or loosened compiler settings to make code compile. Use assertions only where the invariant is real.
- Browser code: no Node-only APIs. Clean up listeners, observers, timers and GPU resources when their lifecycle ends. Avoid allocation and DOM queries in the frame loop.
- Keep accessibility: focus indicators, labels, keyboard navigation and `prefers-reduced-motion`.
- Insert names and labels with `textContent`, never raw HTML.
- Don't add, remove or upgrade dependencies unless the task needs it.

## Comments and docs

- Inline comments explain non-obvious constraints, invariants and browser or GPU quirks, never what the code plainly does. No diary notes or instructions to agents in source.
- When a change invalidates documentation, update it in the same change. Technical detail goes in `CONTRIBUTING.md`. `README.md` stays user-facing.

## Testing and verification

- After a change, run the narrowest relevant check: usually `npm run typecheck`. Add `npm run build` for UI, entry-point or build changes.
- Visual changes: look at the running app on a desktop and a phone viewport.
- If something can't be verified, say exactly what and why. Don't claim it works.

## Safety

- Preserve user changes unrelated to the task. Don't revert code because it differs from what you expected.
- Never commit, push, change branches, rewrite history or delete files unless asked.
- Don't bypass hooks or checks (`--no-verify`).
- Never expose secrets. Browser-exposed env values are public.

## Reporting

- Be concise. Give the root cause first on failures, and state what was verified and what wasn't.
- Keep post-change summaries short (about five bullets).
