# GEMINI-ROSE-STABILITY Report

## Өөрчлөгдсөн болон үүсгэсэн файлууд
- `public/templates/3d.html` — гэрэл анивчих, камерын гэнэтийн zoom/FOV/collision үсрэлт, үе үе гацах (`PERF`/shadow) болон Rose Garden харагдацын засварууд.
- `tests/3d-story.test.mjs` — `computeResponsiveFov` hysteresis, `syncRenderScale`, `dyn.roseLights`, `followDesired` collision hysteresis-ийн 3 шинэ regression тест.
- `docs/GEMINI-ROSE-STABILITY-REPORT.md` — энэ тайлан.

Backup хадгалсан зам: `/tmp/lamour-rose-backup/3d.html.before`, `/tmp/lamour-rose-backup/3d-story.test.mjs.before`.

## Батлагдсан шалтгаан ба хийсэн засварууд

### 1. Гэрэл анивчих (§2) — FIXED & VERIFIED
- **Шалтгаан (баталгаажсан):** `dyn.roseLights` нь 45ms тутам `0.42 + 0.92*wave*wave + 0.64*...` долгион бодож зогсож байсан ч буцаан upload хийж байсан; `haloGeo.setAttribute('color', ...)` нь эхний дуудлагын дараа хийгддэг байсан; `Phase9GFX` `candleFlickers` нь `±0.16` эрчимтэй хурдан давтамжаар анивчиж байсан; `buildRoseWalk` хавтангууд `y = 0.022/0.023/0.024` дээр хэт ойр байсан.
- **Засвар:**
  - `dyn.roseLights`: тайван `0.94` тогтмол дулаан гэрэл болгож, тоглогч `4.5m` дотор ойртоход л хамгийн ихдээ `+0.05` (`0.94..0.99`) зөөлөн өснө; `applied` утгаас `0.002`-оос илүү зөрсөн үед л GPU upload хийнэ; `haloGeo.attributes.color`-ыг эхний upload дээр холбодог болгосон.
  - `Phase9GFX` `candleFlickers`: `±0.015` зөөлөн хэлбэлзэлтэй болгож, `prefers-reduced-motion: reduce` үед яг `c.base` дээр тогтоосон.
  - `buildRoseWalk` `ribbon()` өндрүүдийг `0.026 / 0.024 / 0.024 / 0.028` болгон салгасан.

### 2. Камерын гэнэтийн zoom / FOV / collision үсрэлт (§3) — FIXED & VERIFIED
- **Шалтгаан (баталгаажсан):** `PERF` нь DPR өөрчлөх бүрд `onResize()` дуудаж `camera.fov`-г дахин дарж байсан; `h=500` болон `aspect=0.8/1.2` орчимд hysteresis байгаагүй; `followDesired` нь collision hit болон суллах үед шууд үсэрдэг байсан; `blur` event нь зөвхөн `Input.keys`-иг цэвэрлэдэг байсан; `Phase10.guardCamera` доторх `b.t === 'b'` шалгалт `camBlockers` нь `THREE.Mesh` хадгалдаг тул dead code байсан.
- **Засвар:**
  - `computeResponsiveFov(aspect, h, prev)` нэмж `aspect` (`0.78/0.82`, `1.18/1.22`) болон `h` (`485/515`) dead-band hysteresis хийсэн.
  - `syncRenderScale(w, h)` салгаж DPR өөрчлөлтийн үед `camera.fov`-г хөндөхгүй болгосон; `onResize()` нь Selfie / IntroCine / GazeboScene / `RomSys.isCine()` үед FOV дарж бичихгүй.
  - `Cam` дээр `_colDist`, `_colClearT`, `_sideBias` нэмж, саад руу шууд татагдах боловч чөлөөтэй болсноос хойш `160ms` хүлээж байгаад `damp(..., 6.0, dt)`-ээр зөөлөн суллана.
  - `blur` handler дээр `Input.pinchId`, `Input.lookId`, `Input.joyId`, `Input.jx`, `Input.jy` цэвэрлэдэг болгосон.
  - `Phase10.guardCamera` доторх ажиллахгүй `b.t === 'b'` давталтыг тайлбартайгаар цэвэрлэсэн.

### 3. Үе үе гацах (§4) — FIXED & VERIFIED
- **Шалтгаан (баталгаажсан):** `PERF` нь cooldown-гүйгээр DPR өөрчилж `onResize()` дууддаг, `good >= 3` дээр буцаан өсгөдөг, удаан үед камер хөдлөөгүй ч 5 frame тутам `shadowMap.needsUpdate = true` хийдэг байсан; `visibilitychange` үед `PERF` хуримтлуулсан хугацаа цэвэрлэгддэггүй байсан.
- **Засвар:**
  - `document.hidden` үед `PERF` алгасаж, `visibilitychange` дээр `PERF.last/acc/n/good` тэглэнэ.
  - DPR өөрчлөлт бүр дээр `4000ms` cooldown, буцаан өсгөхөд `good >= 5` болон `+0.10` алхам, `onResize()`-ийн оронд `syncRenderScale()` ашигладаг болгосон.
  - `shadowMap.needsUpdate`-ийг камер `> 0.15m` хөдөлсөн үед эсвэл `20` frame тутам хийхээр болгосон.
  - Тэмдэглэл: `Phase12Opt` нь өмнөөсөө зөвхөн `fx-reduced` class toggle хийдэг байсан тул DPR дээр `PERF`-тэй зөрчилдөөгүй.

### 4. Rose Garden харагдацын засвар (§5) — FIXED & VERIFIED
- `fWater` shader-ийн хэт хурц cyan/улбар шар судал болон sparkle гэрэлтэлтийг зөөлрүүлсэн.
- Баруун цэцэрлэгийн чиглүүлэгч самбарыг (`addFingerPost`) `(-23.6, -25.86)`-аас `(-23.1, -27.4)` руу шилжүүлж орцноос усан оргилуур руух төв харагдацаас гаргасан. Какао, дэнлүү, захиа, зураг, сүүдрэвчийн байршлыг өөрчлөөгүй.

## Шалгалтын үр дүн

| Шалгалт | Төлөв | Бодит үр дүн / Баримт |
|---|---|---|
| `node --test tests/3d-story.test.mjs tests/template-contract.test.mjs tests/audit-v3-status.test.mjs` | **PASS** | `40/40` давсан (шинэ 3 regression тест орсон) |
| `node scripts/minify-templates.mjs --dry-run` | **PASS** | `3d.html: 1591.4KB -> 1026.8KB (-35.5%)`, нийт `-33.2%` |
| `git diff --check` | **PASS** | `CLEAN` (whitespace/conflict алдаагүй) |
| `V3_HEADED=1 node audit-v3.mjs --phase ROSE --set after --shots zones` | **PASS** | `78/78` shot, `0` error, `0` exception, `0` console msg (`audit_v3/ROSE/20261218-021529/after`) |
| `V3_HEADED=1 node audit-v3.mjs --phase ROSE --set after --perf` | **PASS** | `0` error, `0` exception, `0` console msg (`audit_v3/ROSE/20261218-021642/after`) |
| Визуал шалгалт (`garden-eye.jpg`, `garden-S.jpg`, `garden-W.jpg`) | **PASS** | Гэрлийн нуман зам жигд дулаан, хавтан z-fighting-гүй, `fWater` зөөлөн, самбар төв харагдацаас гарсан |

### Performance хэмжилт (`audit-v3.mjs --perf`, macOS headed Chrome, `quality: high`, `pixelRatio: 1`)

| Маршрут | Frames | FPS Median | p50 (ms) | p95 (ms) | Worst (ms) | Draw Calls |
|---|---:|---:|---:|---:|---:|---:|
| `forest-to-gate` | 1798 | 59.9 | 16.7 | 17.4 | 17.7 | 1703 |
| `hall-to-waltz` | 1799 | 59.9 | 16.7 | 17.0 | 17.7 | 908 |
| `lake-to-park` | 1798 | 59.9 | 16.7 | 16.8 | 17.7 | 315 |
| `finale-garden` | 1798 | 59.9 | 16.7 | 17.1 | 17.7 | 478 |

## Үлдсэн тэмдэглэл
- `audit-v3.mjs` дээр headless горим Windows-ийн `--use-angle=d3d11` flag ашигладаг тул macOS дээр `V3_HEADED=1`-ээр шалгасан (шалгалтын скриптийг өөрөө хөндөөгүй).
- `git restore`/`reset`/`push`/deploy хийгээгүй, `docs/ROSE-VALLEY/` зургуудад хүрээгүй.
- Mobile touch pinch + Safari address-bar resize-ийн бодит төхөөрөмжийн шалгалт `NOT RUN` (desktop macOS Chrome дээр хийгдсэн).
