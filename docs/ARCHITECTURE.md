# L'AMOUR architecture (Phase 5)

## 1. What was wrong

| Problem | Where | Effect |
|---|---|---|
| One 1,710-line component | `src/components/StudioEditor.tsx` | All five studio steps, the character editor, uploads, preview messaging, draft restore and autosave, validation and toasts in one function with 15 state variables. Every keystroke re-rendered the whole studio, all 12 frame cards included. |
| One 608-line page component | `src/components/Landing.tsx` | Content, layout, video logic and the QR sample in one file. The QR library was in the initial bundle. |
| Logic tied to React | studio | Link-from-names, the publish checklist, preset fill and batch slots could not be tested without a browser. |
| Repeated markup | studio | The same segmented buttons, step pills (desktop and mobile), step buttons, and twelve near-identical swatch handlers. |
| One 820-line data module | `src/lib/supabase.ts` | Both stores (JSON and Postgres) for museums, payments, media and admin in one file, with `if (sb) … else …` in every function. Not changed here, because Phase 4 is editing it. |
| One `any` | studio upload error | Unchecked `err.message`. |
| No lint/format baseline | repo | No ESLint config, no `.editorconfig`. |

### Module dependencies (before)

```
app/create/page ─► StudioEditor ─► QPayCheckout ─► lib/use-payment-poll
                       │           QRGiftCard ─► qrcode
                       └─► lib/studio-storage, lib/schema
app/page ─► Landing ─► qrcode, DemoModal, LamourLogo, lib/site, lib/studio-storage
api/* ─► lib/supabase ─► lib/ops, lib/site, lib/schema, lib/media-guard
     ─► lib/wire, lib/wire-signature, lib/r2 ─► lib/sigv4
templates/*.html ◄─(postMessage)─ StudioEditor;  ─(fetch)─► /api/museum, /api/media
```

## 2. New structure

```
src/components/
  StudioEditor.tsx            213  state and wiring of the five steps
  studio/
    constants.ts              swatches, presets, tier cards, defaults
    logic.ts                  pure rules: slug, rename, token, checklist, presets, batch slots (tested)
    Pickers.tsx               ColorSwatchPicker, StyleOptionPicker, Segmented
    CharacterCustomizer.tsx   skin, hair, eyes, brows, lips, outfit
    steps.tsx                 TierStep, CoupleFields, LetterEditor, ReviewStep, StepTitle, StepButtons
    MemoriesStep.tsx          12 frames (memoised FrameCard) and 3 sculptures
    PublishStep.tsx           checkout / QR gift card, both loaded lazily
    chrome.tsx                header, step pills, toast, mobile bars, PreviewPanel
    useNotice.ts              notification state
    useDraftPersistence.ts    restore (edit link / browser / new) and autosave; server save
    usePreviewBridge.ts       postMessage bridge to the template iframe
    useMediaUpload.ts         compression, streaming upload, progress, batch, remove
  Landing.tsx                  54  hero state and the open demo
  landing/
    content.ts                exhibits, steps, FAQ, nav, createHref
    Trailers.tsx              TrailerStage, FramedTrailer (memoised)
    sections.tsx              header, hero, exhibits, how, gift (lazy QR), FAQ, closing, footer
```

Module rules:
- `logic.ts` and `constants.ts` import no React and no browser APIs, except `crypto`.
- Hooks own one concern each and receive state, not the whole component.
- Components receive only the props they use.
- Markup, class names, text and behaviour are unchanged.

## 3. Backend proposal (deferred until Phase 4 is merged)

Phase 4 is changing every API route and `lib/{supabase,admin,ops,rate-limit}`. To avoid conflicts, nothing on the server was changed in this phase. Proposed split, in this order:

```
src/server/
  store/types.ts        Store interface: museums, payments, published, media, admin snapshot
  store/json.ts         JSON store (mutateStore, atomic write, backups)
  store/postgres.ts     Supabase/PostgREST + RPCs
  store/index.ts        picks one at start-up (the existing production guard)
  museums.ts            save/claim/publish rules (today split between routes and supabase.ts)
  payments.ts           wire.ts + wire-signature.ts + confirmation
  media.ts              r2.ts + media-guard.ts + cleanup
  auth.ts               edit token, owner cookie, admin cookie (one place for secrets)
src/app/api/*/route.ts  parse → call one server function → respond
```

- Each store function becomes one implementation per store instead of `if (sb) … else …` branches, so `supabase.ts` (820 lines) becomes two files of about 350 lines behind one interface.
- The existing tests (`database`, `payments`, `media`, staging suites) already cover both stores end to end. They are the safety net for this move.
- Do it as a mechanical move with no behaviour change, in one PR after Phase 4.

## 4. Template architecture (analysis only; templates not modified)

| Template | Size | Structure |
|---|---|---|
| 1D | 2,244 lines, 116 KB | One inline script. Canvas 2D, Web Audio, no networking. |
| 2D | 4,542 lines, 300 KB | One inline script of about 4,100 lines (228 functions). Canvas 2D, PeerJS (WebRTC) for the two-phone mode. |
| 3D | 63,427 lines, 1.9 MB | Three.js r170 inlined (lines 13–55,024, about 55,000 lines), then about 7,800 lines of app code (835 functions in the file). PeerJS. |

All three share a data contract and host bridge, which `scripts/sync-templates.mjs` injects between the `BEGIN/END LAMOUR HOST` markers (`src/lib/museum-contract.mjs` and `scripts/template-host.js`).

Proposed separation for the planned 3D redesign:

| Concern | Today | Proposed |
|---|---|---|
| Engine | Three.js pasted into the HTML | `/assets/three.r170.min.js`, cached separately and shared. This cuts about 1.7 MB from every 3D page load after the first. |
| Data contract | injected copy, already shared | keep as is; it is the only API between app and templates |
| Networking | PeerJS calls spread through gameplay | one `net` module with events (join, pose, chat, leave) |
| Rendering / scene | mixed with gameplay state | `scene` (rooms, frames, lights), `avatars` (rig, poses, hands) |
| Animation / gameplay | timers inside render loop | `actions` (walk, dance, selfie, dine) driven by a fixed-step clock |
| Audio | `new Audio`/AudioContext calls in place | one `audio` module with a mute state |
| UI | DOM overlays built inline | `ui` module (dialogs, tour pill, entry buttons) |
| Studio preview | `lamour-studio` / `lamour-data` messages | unchanged contract |

The redesign can be built as ES modules and bundled to one file at build time, so the page stays a single static HTML as today.

## 5. Measurements (production build, same machine, same method)

| Metric | Before | After |
|---|---|---|
| `StudioEditor.tsx` | 1,710 lines | 213 lines (+12 modules, 1,551 lines) |
| `Landing.tsx` | 608 lines | 54 lines (+3 modules) |
| Largest client component file | 1,710 lines | 241 lines (`MemoriesStep.tsx`) |
| `any` in `src` | 1 | 0 |
| JS before first render, `/create` | 542 KB | 510 KB (−6%): checkout and QR library load after the page |
| JS before first render, `/` | 507 KB | 485 KB (−4%): QR library loads after the page |
| 200 keystrokes in a frame title (3 runs) | 154 / 121 / 130 ms | 126 / 101 / 86 ms (≈ −23%): only the edited frame re-renders |
| 200 keystrokes in the letter | 222 / 153 / 197 ms | 239 / 138 / 200 ms (no change) |
| 24 keystrokes in the hero name | 21.6 / 21.3 / 16.6 ms | 25.3 / 24.0 / 23.4 ms (within noise; no gain) |

Method:
- Sizes are the decoded size of the `.js` resources fetched before `DOMContentLoaded`, from `next start`.
- Typing is synthetic input events, each rendered synchronously by React, timed with `performance.now()` in the built app.

## 6. Integration with Phase 4

Phase 4 (uncommitted in the main checkout at the time of writing) changes `src/components/StudioEditor.tsx` in two places. Both now live in different files:

| Phase 4 change | Move it to |
|---|---|
| `newEditToken` uses 26 random characters instead of 10 | `src/components/studio/logic.ts` → `newEditToken` (`new Uint8Array(26)`) |
| preview messages also require `event.source === iframe.contentWindow` | `src/components/studio/usePreviewBridge.ts` → `onMessage`: `|| event.source !== iframeRef.current?.contentWindow` |

Other Phase 4 files (`api/*`, `lib/*`, `next.config.ts`, templates, `proxy.ts`) are not touched by this branch, so they merge without conflict. `tests/studio-logic.test.mjs` already accepts 10–26 character tokens.

Steps:
1. Merge Phase 4 into the integration branch first.
2. Merge `refactor/phase-5`. Resolve `StudioEditor.tsx` by taking this branch's version, then apply the two changes above.
3. Run `npm run check`, then `npm run build`, then the staging suites.

## 7. Remaining technical debt

- The `supabase.ts` split (section 3), after Phase 4.
- Two unused imports in `supabase.ts` (`PRICES_MNT`, `RENEW_PRICES_MNT`), left to avoid a Phase 4 conflict. After that, enable `noUnusedLocals` and `noUnusedParameters` in `tsconfig.json`; nothing else fails them.
- No ESLint. Adding `eslint` and `eslint-config-next` (dev only) is the standard next step if the team wants it. TypeScript strict checks and `.editorconfig` cover the basics without new dependencies.
- No component-level test runner. Studio rules are unit-tested (`logic.ts`), and UI flows were verified in a real browser. A browser test suite (Playwright) would need a new dependency.
- The letter textarea still re-renders the studio on each keystroke. It is fast enough (about 1 ms per keystroke) and was left as is.
- Templates: section 4.
