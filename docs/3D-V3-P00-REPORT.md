# L'AMOUR 3D V3 · Phase 0 тайлан — суурь аудит, нөөц, зураглал

- **Огноо:** 2026-12-17 · **Салбар:** `feature/3d-v3` (`origin/codex/lamour-3d-v2` @ `4e269ac`-аас, upstream-гүй, push хийгээгүй)
- **Төхөөрөмж:** Windows 11, Chrome (headless=new, ANGLE D3D11), GPU `Intel UHD Graphics (0xA7A8)`, 1440×900, DPR 1, `QUALITY = high`
- **Туршилтын сервер:** `scripts/v3-serve.mjs 3310` — `public/`-ийг шууд үйлчилнэ, `/api/museum?slug=` зөвхөн синтетик өгөгдөл буцаана (хувийн медиа, DB байхгүй)
- **Хувилбар:** Full (`?slug=…`, giftMode). `demo=1`/`preview=1` ашиглаагүй.

## 1. Нөөц

`C:\Users\lenovo\Desktop\01_Folders\lamour-v3-backups\P00-20261217\` — `git-status.txt` (цэвэр), `HEAD.txt`, `SHA256SUMS.txt`.

| Файл | SHA-256 (өөрчлөхөөс өмнө) |
|---|---|
| `public/templates/3d.html` | `e08fdf23d30c0a605e9149210675262fad453a15e507e6769eb0de5c5c5c12a1` |
| `tests/3d-story.test.mjs` | `9dca9174…` (бүтэн утга `SHA256SUMS.txt`-д) |
| `tests/template-contract.test.mjs` | `a0f81111…` |
| `audit-fixes-only.mjs` / `audit-v2-full.mjs` / `audit-v3-diagnostic.mjs` / `audit-locations-4side-drone.mjs` | `dd572296…` / `4907f45f…` / `2e65d525…` / `5b0e9956…` |

## 2. Дуудлагын дараалал, дахин үүсэх объект

Дараалал (`boot()`): `docs/3D-V3-P00-MAP.md` §1-д. Нэг удаа үүсдэг: бүх геометр, гэрэл, `INTER`, `obstacles`, `Guide.grid` (анхны `goPoint`-д залхуугаар, ~85 мс).
Горим/өгөгдөл солиход (`refreshPreview`) дахин хийгддэг: `applyLook()` (толгойн геометр морф өөрчлөгдвөл л), `refreshNameTextures()` (самбар, неон, NY banner, бүжгийн шал), `syncFrameMedia()`, `updatePlacard(i)`. **Цайзын хаалганы бэлгэ тэмдэг (crest) нэр солиход шинэчлэгддэггүй байсан** → Phase 1-д засна.

## 3. Байршлын бүртгэл

- Координатын хүснэгт: `docs/3D-V3-P00-MAP.md` §2.
- Машинаар гаргасан бүртгэл: `audit_v3/P00/base-registry/before/registry.json` — 22 `W_PLACES`, 65 `INTER` (төрөл, idx, x/z, r, өрөө), 292 `obstacles`, 23 гэрэл, 12 жааз (pos, ry, өрөө), хаалганы хоёр нугас `(±1.68, 0, 26.92)`, `REST`.
- Алхах зураг: `audit_v3/P00/base-registry/before/walk-map.png` (өрөө бүр өнгөөр, бүдэг = саадтай нүд, цагираг = үйлдлийн радиус).
- Автомат шалгалт: walkable-аас гадуур үйлдэл **0**, ижил байрлалтай давхар гэрэл **0**.
- Давхцсан үйлдлийн хүрээ (нэг цэгт хоёр товч өрсөлдөнө): `frame2/piano` 0.6 м, `w/bench` 1.9 м, `w/piano` 1.9 м, `frame0/tree` 2.0 м, `frame3/tree` 2.0 м.

## 4. Туршилтын өгөгдөл (5)

`v3-empty` (хоосон), `v3-partial` (5 зураг), `v3-full12` (12 зураг; 4096×2048, 2048×4096, 320×240 гэх мэт хэмжээ, дуу хоолой, урт захидал), `v3-mixed` (2 видео + эвдэрхий зураг/видео URL), `v3-longnames` (77/79 тэмдэгт нэр). Зураг бүгд `/__fx/…svg` (нүүрний дугуй, алтан хүрээ, хэмжээний бичиг).

## 5. Камерын тогтмол жагсаалт

`audit-v3-shots.mjs` — 13 бүс × (N/E/S/W, дээрээс, тоглогчийн нүдний түвшин) = 78 кадр. Тогтмол кадр `window.__CAM`-аар (мөргөлдөөн, зөөлрүүлэлтгүй), нүдний түвшин teleport + `Cam` yaw/pitch/dist/fov + `snap`-аар. Phase 1-ийн фасадын 6 кадр `SETS.facade`.
Ажиллуулах: `node audit-v3.mjs --phase PXX --set before|after --shots zones` → `audit_v3/PXX/<run>/<set>/`.
Суурь зураг: `audit_v3/P00/base/before/` (+ `sheets/`). Анхны ажиллуулалтад 5 кадр хана/таазанд хаагдсан (ресторан/жигүүрийн дээд кадр, forecourt-N, garden-S, lake-S) → камерын тодорхойлолтыг зассан; ертөнцийн алдаа биш.

## 6. Суурь хэмжилт (Phase 10.1 арга)

Ачаалалт (`#loading.out` + canvas + `__AUDIT` + идэвхтэй эхлэх товч), 3 удаагийн медиан:

| | 1 | 2 | 3 | Медиан |
|---|---|---|---|---|
| Хүйтэн | 9068 | 9704 | 9489 | **9489 мс** |
| Дулаан (нэг priming ачаалалтын дараа) | 5146 | 4784 | 5134 | **5134 мс** |

Маршрут бүр: 10 с тогтворжуулалт, 30 с, `Guide.goPoint` ашигласан **скриптээр явуулсан алхалт** (оролтоор алхсан биш), `performance.now()` frame хоорондын хугацаа:

| Маршрут | Медиан FPS | p50 мс | p95 мс | Хамгийн удаан | calls | triangles | textures | geometries |
|---|---|---|---|---|---|---|---|---|
| Ой → орц | 29.9 | 33.4 | 50.2 | **12058.8** | 1293 | 905k | 136 | 1306 |
| Танхим → вальс | 30.1 | 33.2 | 33.5 | 50.1 | 620 | 666k | 136 | 1324 |
| Нуур → парк | 30.3 | 33.0 | 33.5 | 66.6 | 180 | 441k | 137 | 1326 |
| Төгсгөл (нууц цэцэрлэг) | 30.2 | 33.1 | 33.5 | 66.5 | 313 | 583k | 137 | 1327 |

pixelRatio 1 (динамик нягтрал буураагүй). Desktop Medium 50+ FPS зорилтыг энэ Intel UHD дээр хангахгүй байна (High дээр 30). Утас дээр хэмжээгүй → **NOT RUN**.

## 7. FIX-02 дахин шалгалт

| ID | Хүлээлт | Бодит үр дүн | Төлөв |
|---|---|---|---|
| F01 | 4096×2048 зураг reel-д бодит пиксел | Эх texture 2048×1024 (TEX_MAX), reel canvas 2048×1024, 5 цэгийн maxDiff 0, хоосон биш | PASS |
| F02 | Ачаалж байх үед pause → loadeddata/ойртох/visibility-д тоглохгүй | `paused:true`, currentTime 0→0; resume-ийн дараа тоглосон (2.3 с) | PASS |
| F03 | Gain 0 / 0.0001 / 0.72 × resume/next/exit | 9/9 тохиолдолд анхны утга руу буцсан | PASS |
| F04 | Хэт богино timeout → exit≠0, loadMs null | `audit-fixes-only` exit 1, `loadMs:null`; `audit-v3` exit 1, loads [] | PASS |
| F05 | Шүхрийн бариул алганд | бугуй↔бариул 0.061 м (бүтээгдсэн −0.06 офсет), зураг 16–18 дээр алганд | PASS (ойрын кадрт халхавчны орой тайрагдсан → Phase 9) |
| F06 | Бэлэг → solo selfie-д хамтрагч, prop үгүй | `partnerRootVis:false`, `giftVis:false`, зураг 20 | PASS |
| F07 | Вальс pause: «Түр зогссон» бүтэн, aria, 44×44 | Desktop бүгд зөв. 568×320 дээр badge бүтэн, гэхдээ бүлгийн шошго `#tour-lbl` тасарсан («V · Энэ…») | Badge PASS, шошго FAIL → Phase 4 |

Өмнөх (P00/20261217-095934) ажиллуулалтын F05 `umbPos [0,0,0]`, F06 `partnerRootVis:true` нь **Windows-ийн цонх халхлагдахад rAF зогсож хуучин кадр давтсанаас** үүссэн худал үр дүн байсан. Засвар: occlusion-ийн флаг, screenshot-ын өмнөх rAF шалгалт (`RENDER_STALLED`), headless + ANGLE.

## 8. Эрэмбэлсэн асуудлын жагсаалт

**V3-өөс өмнөх (V2-д байсан) алдаа:**

1. **11–12 с гацалт** — FPS 24-өөс доош ороход `PERF` `renderer.shadowMap.enabled`-ийг ажиллаж байх үед унтраадаг → бүх shader дахин хөрвүүлэгдэнэ. Ой→орц маршрутад тогтмол давтагдсан (z≈43.5, эхлүүлснээс 16 с-д). → Phase 10/8.
2. Ресторанын `REST.table (0,0,19)` өмнөд хаалга→төв танхимын тэнхлэг дээр. → Phase 4.
3. Хаалганы босго: `groundY` 0..0.14 майхан хэлбэр, харин чулуун хавтан 0.06 өндөр → хөл агаарт. → Phase 2.
4. Гол хаалга зөвхөн `me`-г хардаг, hysteresis-гүй → хамтрагч босгон дээр байхад хаагдана, заагт савлана. → Phase 1.
5. Хаалганы crest урт нэрийг шахдаг, нэр солиход шинэчлэгддэггүй. → Phase 1.
6. Хаалганы нугас ба хананы хооронд ~0.27 м завсар, нугасны эд анги байхгүй. → Phase 1.
7. Үүднээс харахад төв танхимд 2027 оны самбар гол кадрыг эзэлдэг. → Phase 5 (улирлын тохиргоо).
8. Давхцсан үйлдлийн радиус (§3). → Phase 4.
9. Жижиг хэвтээ дэлгэц дээр бүлгийн шошго тасардаг (F07). → Phase 4.
10. Ойн мод тогтмол торон хэв маягтай, 7 хос дэнлүү яг 3.1 м зайтай. → Phase 2.
11. Шүхрийн ойрын кадрт халхавч тайрагдана. → Phase 9.
12. 4 маршрутын турш `geometries` 1306→1327 өссөн (cache дүүрэлт эсэхийг Phase 10-д 5 давталтаар шалгана).
13. Touch төхөөрөмжийн босоо (portrait) горимд render зогсож эргүүлэх зөвлөмж гардаг — зориуд хийсэн загвар; R09-д буцах урсгалыг шалгана.

**V3 ажлын явцад илэрсэн хэрэгслийн алдаа (засагдсан):** Windows CRLF-ээс 2/24 тест унадаг байсан (`tests/3d-story.test.mjs` CRLF normalize → 24/24); аудитын скрипт зөвхөн macOS Chrome замтай; цонх халхлагдах/нуугдахад rAF зогсдог (`RENDER_STALLED` хамгаалалт, headless).

## 9. Өөрчилсөн файл (Phase 0)

- `public/templates/3d.html` — зөвхөн `window.__AUDIT` hook-д `renderer, scene, walkable, roomAt, groundY, ceilingAt, QUALITY, Guide, updateReel, media, Audio, INTER, obstacles, W_PLACES, REST, dyn, FRAMES, ROOM_NAMES` нэмсэн. Тоглолтын зан төлөв өөрчлөгдөөгүй.
- `audit-v3.mjs`, `audit-v3-shots.mjs`, `scripts/v3-serve.mjs` — шинэ (shots, load, perf, dump, fix02, eval горим).
- `audit-fixes-only.mjs`, `audit-v2-full.mjs`, `audit-v3-diagnostic.mjs`, `audit-locations-4side-drone.mjs` — Windows Chrome зам, occlusion/headless флаг, rAF шалгалт.
- `tests/3d-story.test.mjs` — CRLF normalize. `.gitignore` — `audit_v3/`.

## 10. Үлдсэн / шалгаагүй

Бодит утас, Safari, iOS, Android — **NOT RUN**. Multiplayer (R06) — **NOT RUN**. Хүнээр туршсан шалгалт — **NOT RUN** (зохиогоогүй).
