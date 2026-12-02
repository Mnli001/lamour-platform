# 3D template load profile

Measured 2026-12-01 by the perf session. Measurement only: `public/templates/3d.html` was not edited.
Fixes below are for the session that owns the template.

## How it was measured

- `development` @ `origin/development` (Three.js r170 inlined in the HTML, 1.95 MB raw / 428 kB gzip)
  and `feature/character-creator` (Three.js r170 in `public/assets/three.r170.lamour.js`, 1.33 MB raw,
  HTML 558 kB).
- Production build (`next build && next start -p 3103`) of `development`. The character-creator HTML and
  three file were served through the same server with Playwright `route.fulfill` (body swapped, server
  headers kept). Caveat: the swapped bodies went out **uncompressed**, so the character-creator network rows
  are larger than production would send; CPU numbers are not affected.
- Headless Chromium (Playwright 1.60, `--use-angle=d3d11`), GPU: Intel UHD Graphics (D3D11). Cache disabled.
- Desktop: 1366x768, no throttle. Phone: 390x844, DPR 3, touch, `isMobile`, CPU throttled 4x and 6x via
  `Emulation.setCPUThrottlingRate`. GPU is not throttled by CDP, so phone GPU cost is under-estimated.
- Everything is injected with `addInitScript` (WebGL call hooks, rAF counter, MutationObserver on the
  loading bar). CDP Tracing, Profiler (200 us sampling) and Performance metrics. Script:
  `node scripts/profile-3d.mjs <url> <label> <cpuRate> <mobile 0|1>` (set `SWAP_HTML`/`SWAP_THREE` to profile
  another branch's files). One run per cell; expect +-15 percent run to run.
- "Interactive" = the `#loading` overlay gets class `out` (the template's own end of boot). The template
  is opened standalone with no gift data and no media, so media decoding is not in these numbers.
- Hook overhead shows as `(anon) :18` in the profiles: 0.7-2.0 s across a whole run, mostly during the
  10 s steady-state window, not during boot.

The ~8 s load seen on a real device maps to the same phases; this headless machine is slower in absolute
terms (Intel iGPU, D3D11 shader compiler, WebRTC init), so read the shares, not only the seconds.

## Numbers

| Metric | dev 1x desk | dev 4x phone | dev 6x phone | char 1x desk | char 4x phone | char 6x phone |
|---|---|---|---|---|---|---|
| Loading overlay hidden (nav start to interactive) | **21.7 s** | **28.3 s** | **37.6 s** | **17.6 s** | **30.7 s** | **33.1 s** |
| First contentful paint | 2.5 s | 6.9 s | 3.7 s | 8.7 s | 7.5 s | 8.1 s |
| HTML transfer | 428 kB gz | 428 kB | 428 kB | 557 kB (uncompressed, see caveat) | same | same |
| three.js transfer | inline | inline | inline | 1296 kB (uncompressed) | same | same |
| PeerJS evaluate (`peerjs.1.5.4.min.js`, async) | 6.4 s | 3.4 s | 2.9 s | 6.2 s | 4.5 s | 3.5 s |
| HTML parse (ParseHTML) | 0.61 s | 0.63 s | 0.50 s | 0.71 s | 0.77 s | 0.81 s |
| V8 compile + lazy parse | 0.57 s | 1.19 s | 2.47 s | 0.38 s | 1.35 s | 1.37 s |
| Boot 4% to 14% (loadData + font wait, capped 2.5 s) | 3.5 s | 0.6 s | 0.7 s | 0.2 s | 0.7 s | 1.3 s |
| Procedural world 14% to 76% (env, rotunda, wings, conservatory, restaurant, frames, batching) | 2.5 s | 5.5 s | 10.3 s | 2.0 s | 7.7 s | 6.1 s |
| Avatars 76% to 84% (`buildAvatar` x2, SDF surface nets) | **3.6 s** | **11.2 s** | **13.7 s** | **3.4 s** | **10.4 s** | **11.4 s** |
| `renderer.compile` call (94% to 100%) | 0.12 s | 0.29 s | 1.53 s | 0.14 s | 0.32 s | 0.22 s |
| Shader link wait (driver, in `onFirstUse` / status queries), 39 programs / 78 shaders | 2.8 s | 1.4 s | 2.2 s | 2.7 s | 2.8 s | 3.9 s |
| 100% to overlay hidden (first frames + fixed 400 ms sleep) | 2.7 s | 3.3 s | 2.0 s | 2.7 s | 3.5 s | 5.7 s |
| Longest single frame during boot | 6.4 s (PeerJS) | 11.2 s (avatars) | 13.8 s (avatars) | 3.4 s | 10.4 s | 11.4 s |
| Texture uploads (`texImage2D`/`texSubImage2D` calls / total time) | 1177 / 39 ms | 1026 / 70 ms | 606 / 42 ms | 1099 / 51 ms | 1250 / 74 ms | 792 / 49 ms |
| 2D canvases created (procedural textures) | 76 | 76 | 76 | 76 | 76 | 76 |
| Buffer uploads (`bufferData`) | 18.9 MB / 24 ms | 17.1 MB / 192 ms | 17.1 MB / 90 ms | 18.9 MB / 34 ms | 17.1 MB / 112 ms | 17.1 MB / 113 ms |
| GC time during boot + 10 s | 2.3 s | 2.0 s | 2.8 s | 1.3 s | 3.0 s | 6.6 s |
| JS heap at interactive / after 10 s | 32 / 38 MB | 31 / 46 MB | 42 / 46 MB | 25 / 28 MB | 39 / 23 MB | 32 / 22 MB |
| GPU memory estimate (textures RGBA8 + mips, buffers) | 132 MB | 73 MB | 73 MB | 132 MB | 73 MB | 79 MB |
| Draw calls / frame (incl. shadow pass) | 228 | 175 | 181 | 228 | 184 | 178 |
| Triangles / frame | 698k | 641k | 642k | 698k | 644k | 642k |
| FPS over 10 s, idle title view | 31.7 | 31.6 | 13.6 | 29.8 | 33.7 | 22.3 |
| Frame time p50 / p95 | 33 / 33 ms | 33 / 50 ms | 50 / 133 ms | 33 / 50 ms | 33 / 50 ms | 33 / 100 ms |

Notes:
- Network is not the bottleneck: every same-origin file arrives in under 0.7 s even at 6x. The Google Fonts
  files only start downloading when the main thread frees up (2-7 s after navigation) because the font
  requests are issued from the blocked main thread, and the boot waits up to 2.5 s for them.
- `Cache-Control: public, max-age=0` on `3d.html`, `peerjs` and `three.r170.lamour.js`: every visit
  revalidates; nothing is cached as immutable.
- The FPS ceiling of about 30 at 1x is the headless frame pacing on this machine, not a template limiter
  (the loop is plain rAF). The 6x run is the real signal: 14-22 FPS with p95 100-133 ms.
- The character branch (three.js as a separate file) was 4 s faster at 1x (17.6 vs 21.7 s; less GC, single
  run, part may be noise), but at 4x/6x the two versions are within noise: the costs below dominate both.

### Top self-time functions (CPU profile, boot + 10 s)

dev 4x phone: PeerJS `(anon) peerjs.1.5.4.min.js:7` 4.6 s, `(program)` (native: GL, layout) 4.5 s,
`primD` 3.3 s, field closure `(anon) 3d.html:59583` 2.5 s, `sminK` 1.5 s, `sdfMesh` 1.3 s,
`Float32BufferAttribute` 0.5 s, `getContext` (2D canvases) 0.45 s, `buildSkinBody` 0.44 s, GC 0.42 s.

char 1x desktop: PeerJS 5.5 s, `sdfMesh` 4.4 s, `(program)` 1.1 s, `primD` 0.8 s, `getContext` 0.6 s,
field closure 0.56 s, `sminK` 0.38 s.

`primD`, `sminK`, the `fieldOf` closure and `sdfMesh` are all the avatar body generator
(`3d.html` section 9d "ONE-PIECE BODY", surface nets over a distance field): together 7-9 s at 4x.

### PeerJS isolated

Blank same-origin page, load only `/assets/peerjs.1.5.4.min.js`: **2.95 s** to load and evaluate (local file,
no network cost). A later `new RTCPeerConnection()` takes 3 ms. So the cost is the one-time WebRTC stack
start that PeerJS triggers at evaluation for feature detection. The script is `async`, but async scripts
still run on the main thread and here it runs in the middle of boot, blocking everything for 3-6 s.
It is needed only when the visitor opens multiplayer.

## Causes, ranked by measured cost at 4x phone

1. **Avatar mesh generation on the main thread: 10-14 s at 4-6x, 3.5 s at 1x.** `buildAvatar('m')` and
   `buildAvatar('f')` rebuild the skinned body each load from a signed distance field: `sdfMesh` samples
   the field on a 3D grid (`f(x,y,z)` per cell, then 6 more samples per vertex for normals), and each
   sample loops over every primitive with `sminK`. The output is the same for the same look every time.
2. **PeerJS evaluated at boot: 3-6 s on the main thread**, isolated at 2.95 s, for a feature most visitors
   never open.
3. **Shader linking at the first frame: 1.4-3.9 s.** `renderer.compile()` at 94 percent only issues the
   compile/link (0.1-0.3 s); the blocking status checks happen in `onFirstUse` when the first frame
   renders. 39 programs (PCFSoft shadows, many material variants, standard + physical).
4. **Rest of the procedural world: 2-10 s** (76 canvas-drawn textures, ~280 geometry constructors,
   `batchStatics`), plus 2-7 s of GC at 4-6x from the many temporary arrays.
5. **Font gate and fixed waits: up to 2.5 s + 0.4 s.** Boot waits for three web fonts (cap 2.5 s) before
   building anything, and sleeps 400 ms after 100 percent.
6. Steady state on a slow phone: 640-700k triangles and ~180-230 draw calls per frame on the idle title view
   give 14-22 FPS at 6x. Not a load-time cause, but the same scene budget.

## Fixes, ordered by gain against effort

| # | Fix | Expected gain (4x phone) | Effort |
|---|---|---|---|
| 1 | Load PeerJS on demand: drop the `<script async src=peerjs>` tag, inject it the first time the multiplayer modal opens (or when the URL carries a room code). | -3 to -5 s, and the longest frame at 1x drops from 6.4 s to under 1 s | 30 min |
| 2 | Cache avatar bodies: the SDF mesh depends only on sex + body/look parameters. Bake the `{pos, nor, idx}` arrays once per look into IndexedDB (key = hash of the look params), or ship two precomputed default bodies as a small binary next to the template and regenerate only when the user changes a body slider. | -9 to -12 s on first view with default looks, all of it on repeat visits | half a day |
| 3 | If fix 2 is not done yet: move `sdfMesh` + `fieldOf` into a Web Worker (pure math, no THREE needed, transferable Float32Array/Uint32Array back), and halve the normal cost by using central differences from the grid already computed instead of 6 extra field calls per vertex. Build the female body while the male body is being skinned. | -5 to -8 s off the main thread (overlay can animate) | 1 day |
| 4 | Show the title screen before the avatars: build the rotunda, render, hide the overlay, then build avatars and the far wings in idle chunks (`requestIdleCallback`/`setTimeout(0)`), placing them when ready. | interactive at ~40 % of today's time even before 2/3 | 1 day |
| 5 | Use `renderer.compileAsync(scene, camera)` (r170 has it; uses `KHR_parallel_shader_compile`) and await it before the first `render`, so linking happens in parallel and off the frame. Cut variants: one shadow type (`PCFShadowMap` instead of `PCFSoftShadowMap` on low tier), share materials that differ only in color via vertex color or `onBeforeCompile` keys. | -1 to -3 s, and no multi-second first frame | 2-4 h |
| 6 | Remove the fixed `await sleep(400)` after 100 percent and stop gating the build on fonts: start building immediately, redraw the name textures when `document.fonts.ready` resolves. Self-host the two font families (woff2 under `/assets/fonts/`) so they load in parallel with the HTML. | -0.4 to -2.9 s | 1-2 h |
| 7 | Hash and cache static files: `three.r170.lamour.<hash>.js`, `peerjs.<hash>.js` with `Cache-Control: public, max-age=31536000, immutable` via `next.config.ts` `headers()`. Keep three out of the HTML (character branch already does). | repeat visits skip 1.3 MB download and revalidation; V8 code cache kicks in for the external file (-0.3 to -1 s parse/compile on repeat) | 1 h |
| 8 | Procedural textures: draw the 76 canvases at 512 px on the low tier, reuse one scratch canvas, and generate the ones not visible from the spawn point after first render. | -1 to -3 s at 4-6x, -50 MB GPU on desktop | half a day |
| 9 | Steady-state budget: merge static meshes per material more aggressively (`batchStatics` covers part), turn off shadow casting for small props, cap triangles near 300k on the low tier (the GLB budgets in `docs/GLB-CONTRACT.md` replace this when the Blender rooms land). | 6x FPS from 14-22 to ~30 | 1-2 days |

Fixes 1, 5, 6 and 7 together are under one day and remove 5-10 s at 4x. Fixes 2 or 3 remove the single
largest block. The GLB rooms (`docs/GLB-CONTRACT.md`) replace cause 4 entirely when they land.

## Reproduce

```sh
npm ci && npx next build && npx next start -p 3103
node scripts/profile-3d.mjs http://localhost:3103/templates/3d.html dev-x4 4 1
# character branch files, read-only:
git show feature/character-creator:public/templates/3d.html > /tmp/cc3d.html
git show feature/character-creator:public/assets/three.r170.lamour.js > /tmp/three.js
SWAP_HTML=/tmp/cc3d.html SWAP_THREE=/tmp/three.js node scripts/profile-3d.mjs http://localhost:3103/templates/3d.html cc-x4 4 1
```

Playwright is taken from the project if installed, else from the global npm install
(`npm i -g playwright && npx playwright install chromium`).
