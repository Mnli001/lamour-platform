# L’AMOUR 3D V2 · GEMINI-3D-FIX-02 Тайлан

- **Огноо:** 2026-12-17
- **Салбар / HEAD:** `codex/lamour-3d-v2` (`2163bc9`)
- **Өөрчлөгдсөн файлууд:** `public/templates/3d.html`, `audit-v2-full.mjs`, `audit-fixes-only.mjs`, `tests/3d-story.test.mjs`, `docs/GEMINI-3D-FIX-02-REPORT.md`
- **Production өөрчлөлт:** Хийгдээгүй (1D, 2D, Studio, төлбөр, өгөгдлийн сан, `git push`, deploy хөндөгдөөгүй).
- **Нөөц хуулбар:** `/tmp/lamour-fix02-backup/` (өмнөх хувилбарууд хадгалагдсан).

## F01–F07 Хүснэгт

| ID | Өмнө нь хэрхэн давтав | Зассан файл, функц | Дахин шалгасан алхам | Хэмжилт, нотолгооны зам | Төлөв | Үлдсэн эрсдэл |
|---|---|---|---|---|---|---|
| F01 | `updateReel()` дотор `m.tex.image.cloneNode(false)` дуудсанаар `Phase12Opt.scaleImageForTex()`-аар багасгасан `<canvas>`-ийн пикселүүд хуулдагдахгүй хоосон гардаг байсан | `public/templates/3d.html`: `#memory-reel canvas` CSS, `cleanupMemoryReel()`, `updateReel()`, `leaveChapter()` | Unit тест (`drawImage` пиксел хуулж буй эсэх, `role="img"`, `aria-label`, `textContent` caption) + видео элементийн цэвэрлэгээ | `tests/3d-story.test.mjs` (`GEMINI-3D-FIX-02 F01`) PASS | PASS (unit) / Chrome: NOT RUN | Бодит Chrome дээр 4096×2048, 2048×4096, 320×240 зураг болон богино видеотой слайдын screenshot шалгах үлдсэн |
| F02 | Story Pause үед `manageVideos()`, `unlockFrameVideos()`, `Film.tick()`, `visibilitychange`, `updateReel()` видео `play()` дахин дууддаг байсан | `public/templates/3d.html`: `isStoryPaused()`, `manageVideos()`, `unlockFrameVideos()`, `Film.tick()`, `visibilitychange`, `updateReel()`, `toggleTourPause()` | Unit тест (`Tour.paused === true` үед `playCalls === 0`, `paused === true`) + regex шалгалт | `tests/3d-story.test.mjs` (`GEMINI-3D-FIX-02 F02`) PASS | PASS (unit) / Chrome: NOT RUN | 15 сек+ бодит видеотой бүтэн браузерт 0.6с/2с/5с pause `currentTime` зөрүүг хэмжих үлдсэн |
| F03 | Pause-аас `tourRun()` эсвэл `stopTour()`-оор гарахад `Tour.paused = false` болгоод `Audio.master.gain`-ийг `0.0001`-ээс сэргээдэггүй, мөн `0.9` гэж сохроор сэргээдэг байсан | `public/templates/3d.html`: `restoreTourAudio(resumePlayback)`, `toggleTourPause()`, `tourRun()`, `stopTour()`, `leaveChapter()` | Unit тест (`restoreTourAudio(false)` үед хуучин медиа/voice/хөгжим дахин асахгүй, хадгалсан `0.72` gain сэргэнэ, `Tour._pausedMs === 0`) | `tests/3d-story.test.mjs` (`GEMINI-3D-FIX-02 F03`) PASS | PASS (unit) / Chrome: NOT RUN | Вальс/ресторан/voice дээр бодит браузерт 5с Pause → Resume ба 10 удаа дараалсан Pause/Resume дууны тест хийх үлдсэн |
| F04 | `audit-v2-full.mjs` болон `audit-fixes-only.mjs` хоёулаа `#loading.off` гэж хүлээдэг (үндсэн код `.out` ашигладаг) тул 21с timeout болчихоод амжилттай мэт `loadMs` буцаадаг байсан | `audit-v2-full.mjs`, `audit-fixes-only.mjs`: `waitReady(navT0)`, `#loading.out`, `#err` overlay илрүүлэлт, `report.loadMs = null`, `process.exitCode = 1`, `AUDIT_OUT_DIR` | Regex/contract тест + `node --check` синтакс шалгалт (`audit-fixes-only.mjs`, `audit-v2-full.mjs`) | `tests/3d-story.test.mjs` (`GEMINI-3D-FIX-02 F04`) PASS, `audit_fixes_only/` хуучин нотолгоо хөндөгдөөгүй | PASS (static) / Chrome: NOT RUN | Chrome-д cold 3 + warm 3 хэмжилт болон зориудын timeout fixture ажиллуулж exit code ≠ 0 шалгах үлдсэн |
| F05 | `RomSys.tick()` (pre-IK) болон `loop()` (post-IK) хоёул `P.umb.position` бичиж зөрчилддөг, алганы оронд бугуй дээр `y - 0.05` тавьж, `trim` алтан хүрээний `y` (`0.90`) халхавчаас зөрсөн байсан | `public/templates/3d.html`: `RomSys.ensureProps()` (`umb-grip`, `gripLocalY = 0.0`, `trimR`/`trimY` геометр), `RomSys.tick()`, `loop()` post-IK `updateWorldMatrix(true, false)` + `(0, -0.06, 0.01)` | Өмнөх нотолгоо `audit_fixes_only/35-rom-13-umbrella.jpg` + regression шалгалт (`umb.userData.gripLocalY = 0.0`) | `tests/3d-story.test.mjs` (`GEMINI-3D-FIX-02 F05-F07`) PASS | PASS (code/static) / Chrome: NOT RUN | Хоёр дүрээр урд/хажуу/ар талаас screenshot авч алга–бариулын зайг 3D нэгжээр баталгаажуулах үлдсэн |
| F06 | `loop()` доторх `partner.root.visible = true` мөр кадр бүрд `partner`-ийг хүчээр харуулдаг тул Solo selfie дээр Сараа Батын ард гарч үс нь давхцдаг байсан | `public/templates/3d.html`: `applyAvatarVisibility(showMe)`, `loop()`, `Selfie.capture()` (`try ... finally` сэргээлт) | Өмнөх нотолгоо `audit_fixes_only/37-rom-15-photo.jpg` + regression шалгалт (`applyAvatarVisibility`, `Selfie.cam === 'solo'`, `finally`) | `tests/3d-story.test.mjs` (`GEMINI-3D-FIX-02 F05-F07`) PASS | PASS (code/static) / Chrome: NOT RUN | Бэлэг → Solo → Couple → Rear → Solo → JPEG таталт → хаах бодит Chrome шалгалт үлдсэн |
| F07 | `body.tour-paused #tour-lbl::after` нь `#tour-lbl`-ийн `text-overflow:ellipsis` дотор тасарч `Түр з...` болдог, `#btn-tour-pause` `aria-label` төлөвөө дагадаггүй байсан | `public/templates/3d.html`: `#tour-paused-badge` тусдаа DOM элемент, `syncTourPauseUI()` (`aria-label`, `aria-pressed`), `#tour-hud button` `44×44px` | Өмнөх нотолгоо `audit_fixes_only/49-story-ch5-paused.jpg` + regression шалгалт | `tests/3d-story.test.mjs` (`GEMINI-3D-FIX-02 F05-F07`) PASS | PASS (code/static) / Chrome: NOT RUN | `568×320`, `667×375`, `844×390`, `896×414`, `1366×768` дээр хэвтээ scroll болон харагдац шалгах үлдсэн |

## Автомат ба статик шалгалтын үр дүн

- `node --test tests/3d-story.test.mjs tests/template-contract.test.mjs`: **23/23 PASS** (`fail: 0`, `skipped: 0`)
- `node --check audit-fixes-only.mjs && node --check audit-v2-full.mjs`: **PASS**
- `node scripts/minify-templates.mjs --dry-run`: **PASS** (`3d.html: 1502.4KB -> 977.3KB (-34.9%)`)
- `npx tsc --noEmit`: **PASS** (`exit 0`)
- `git diff --check`: **PASS**
- Console error / uncaught exception (бодит Chrome): **NOT RUN** (sandbox дотор Chrome ажиллуулах боломжгүй — `EPERM`).

## Өмнөх ба дараах зураг / дараагийн шалгалтын команд

Өмнөх нотолгоо хадгалагдсан: `audit_fixes_only/`, `audit_v2_full/`. Шинэ засварын `after` зураг авахын тулд локал терминал дээр доорх командыг ажиллуулна:

```sh
cd /Users/mmmmiii/code/lamour-platform && node audit-fixes-only.mjs
cd /Users/mmmmiii/code/lamour-platform && AUDIT_OUT_DIR=audit_fix02/full node audit-v2-full.mjs
```
