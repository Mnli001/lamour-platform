# L’AMOUR 3D V3 · Phase 0 Код ба Ертөнцийн Зураглал

- **Файл:** `public/templates/3d.html` (`23,184` мөр, `1,538.2 KB`)
- **Огноо:** 2026-12-17
- **Холбогдох баримтууд (бүгд байгаа):** `docs/3D-CONTRACTS.md`, `docs/3D-REQUIREMENTS.md`, `docs/3D-STATE.md`, `docs/3D-V2-PROGRESS.md`, `docs/PERF-3D.md`, `docs/GEMINI-3D-FIX-02-REPORT.md`, `docs/3D-V3-IMPLEMENTATION-PLAN.md`

## 1. `boot()` ажиллах дараалал (`14173`)
1. `loadData()` → фонтууд → `initRenderer()` → `buildMaterials()`
2. `buildEnvironment()` → `buildSkyAndLights()`
3. `buildRotunda()` (`3403`) → `buildEastWing()` (`4137`) → `buildWestWing()` (`4176`)
4. `buildConservatory()` (`4200`) → `buildCastleExterior()` (`16174`) → `buildRestaurant()` (`3968`)
5. `buildFrameSlots()` (`4942`) → `buildInstances()` (`3162`) → `batchStatics()`
6. `HIM = buildAvatar('m'); HER = buildAvatar('f'); applyLook();`
7. `buildInteractables()` (`7430`) → `Winter.inter()` → `setupInput()` → `setupUI()` → `Winter.ui()`
8. `renderer.compile(scene, camera)` → `requestAnimationFrame(loop)` → `#loading.classList.add('out')` → `showTitle()`

## 2. Ертөнцийн бодит координат (`walkable()` @ `4378`, `groundY()` @ `5842`)

| Бүс (`ROOM_NAMES`) | `walkable()` хүрээ | Тэмдэглэл |
|---|---|---|
| Төв танхим (`rotunda`) | `x² + z² <= 10.45²` | Төв цэг `(0, 0)` |
| Зүүн/Баруун жигүүр (`east`/`west`) | `\|x\| = 11.8..28.6`, `\|z\| <= 5.6` | Коридор: `\|x\| = 9.5..12.4`, `\|z\| <= 2.45` |
| Сарны дэнж (`north`) | `z = -11.9..-26.9`, `\|x\| <= 8.75` | Коридор: `z = -9.5..-12.4`, `\|x\| <= 2.75` |
| Ресторан (`restaurant`) | `z = 12.2..26.1`, `\|x\| <= 9.0` | `REST.table = (0, 0, 19)` (гол зам дээр!), `REST.door = (-5.6, 0, 26.05)`, өмнөд нум `z = 10.0..12.7` |
| Урд талбай (`forecourt`) | `z = 27.8..35.8`, `\|x\| <= 9.4` | Хаалганы босго `z = 25.4..28.6, \|x\| <= 1.78`, шат `groundY = 0..0.14` (`z = 26.85..28.55`) |
| Сарнайн зам / Дэнлүүт гудамж | `z = 35.0..54.0`, `\|x\| <= 3.5` | Төв тэнхлэг `x = 0` |
| Баруун цэцэрлэг (Сарнай) | `x = -10.2..-38.5`, `z = -9.5..-36.5` | Хаалга: `x = -8.7..-10.4, z = -18.6..-21.4` |
| Хуримын асар (`gazebo`) | `(-25.0, -48.0)`, `r = 5.25` | Цэцгэн зам: `x = -28..-22, z = -43.2..-36.0` |
| Мөсөн нуур (`ice`) | `x = 10.2..44`, `z = -8.5..-42` | Хаалга: `x = 8.7..10.4, z = -18.6..-21.4` |
| Чаргын толгод (`sled`) | `x = 43.5..62`, `z = -16.0..-2.5` | Нарсны төгөл: `x = 44.8..62, z = -25.0..-2.5` |
| Зул сарын зах (`market`) | `x = 15.0..41.0`, `z = -61.2..-41.5` | Алсыг харагч & Морин тойруулга |
| Одны тавцан (`lookout`) | `LOOK = (70, -25)`, `r = 5.8` | Ойн зам: `x = 43.5..66.5, \|z - fpZ(x)\| <= 2.7` |

## 3. Кодоос илэрсэн бодит зөрчил / анхаарах зүйлс
1. **Давхардсан нэр:** `function initWorld()` нь `22127` (`Phase8`) ба `22545` (`Phase9GFX`) дээр хоёр өөр IIFE дотор байна (огтлолцохгүй ч хайхад андуурах эрсдэлтэй).
2. **`groundY(x, z)` хоосон шахуу:** Зөвхөн `z = 26.85..28.55, |x| < 3.6` дээр `0..0.14` өндөртэй. Phase 2 гүүр, Phase 5 шат нэмэхэд нэгдсэн өндрийн тооцоо шаардлагатай.
3. **Гол зам дээрх рестораны ширээ:** `REST.table = (0, 0, 19)` нь өмнөд хаалга (`0, 26.9`) → төв танхим (`0, 10.0`) гэсэн шулуун тэнхлэг дээр яг байрлаж байна (`Phase 4`).
4. **Бүх Phase 0 лавлах нэрс олдсон:** `3D-V3-IMPLEMENTATION-PLAN.md` дээр дурдсан `build*`, `winterGate`, `finishIntro`, `dyn.mainGateDoors`, `dyn.portraitFill`, `followDesired`, `restoreTourAudio` 31/31 бүгд `public/templates/3d.html` дотор байгаа нь батлагдлаа.

## 4. Дараагийн алхам
- Локал Chrome дээр `node audit-locations-4side-drone.mjs` ажиллуулж Phase 0-ийн 61 ширхэг 4-талт + drone суурь зургийг `audit_locations_4side_drone/` дотор хадгалсны дараа Phase 1 (цайзын гадна архитектур) руу шилжинэ.
