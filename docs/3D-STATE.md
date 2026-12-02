# L'AMOUR 3D — төлөв (2026-12-02)

**Эзэмшигч:** art (ChatGPT, RTX 4060 компьютер). Engine талын төлөвийг `PROJECT-STATE.md`-д Claude бичнэ.
**Одоогийн үе шат:** Phase 1 (Blender орчин) нь функциональ байдлаар дууссан. Visual polish болон web гэрэлтүүлэг үргэлжилж байна. Phase 2 (дүр) хүлээгдэж байна.

## Pipeline (`art/blender/build_blockout.py`-ийн дараалал)
| Алхам | Скрипт | Юу хийдэг вэ | Prefix |
|---|---|---|---|
| 1–4 | `stage2_architecture.py`, `stage3_luxury.py`, `stage4_refine.py` | архитектур, тавилгын анхны хувилбар, library prop, anchor, камер | — |
| lookdev | `rotunda_lookdev.py` | ротундагийн ус, гэрэл, боазери, люстр | `02LD_` |
| 5 | `stage5_interiors.py` | гантиг (ambientCG), ханын будаг, хүрээ, самбар, оройн цонх, өрөө бүрийн суурь гэрэл | `S5_` |
| 6 | `stage6_dressing.py` | тавилга, хөшиг, sconce, хивс, уран зураг, сарнай, гадна талын үдэш, base course засвар | `S6_<room>_` |
| 7 | `stage7_gameplay.py` | хаалга нээх, spawn, суудал, гишгүүр, collider, manifest v1.3 | `S7_` |
| manifest | `export_manifest.py` (build дотор), дараа нь `stage7_gameplay.py` шинэчилнэ | `out/world_manifest.json` | — |
| web | `export_web.py` → `glb_fix.py` → `validate_web.py` | `out/web/room_<id>_lod0/1.glb`, `props_shared.glb`, `web_manifest.json` | — |

Lookdev скрипт бүр idempotent байдаг. Тэдгээрийг хадгалсан master дээр ганцаар нь ажиллуулж болно: `blender -b out/LAMOUR_GRAND_MUSEUM.blend --python stage6_dressing.py -- 08 12`. Өрөөний ID-г дамжуулж зөвхөн тэр өрөөг ажиллуулна. `--no-save` гэвэл хадгалахгүй.

## Дууссан (хэмжиж баталгаажуулсан)
- **Материал (stage 5):** гантиг, будгийн өнгө, хүрээ, самбар 13 өрөөнд хийгдсэн.
- **Чимэглэл (stage 6):** долоон өрөө, гадна тал бүрэн.
- **Функциональ аудит** (`art/blender/out/audit/findings.txt`): 45 асуудал илэрсэн. Хоёр бие даасан агент дахин хэмжиж баталгаажуулсан. Stage 7-ийн дараах шалгалт:
  - 22 хаалганы 0 нь хаалттай;
  - 5 spawn бүгд чөлөөтэй;
  - 24 сандал ширээ рүүгээ харсан;
  - кино танхимын шатанд гишгүүр, хашлага, дурангийн тавцанд гишгүүр бий;
  - дурангийн нүдний шил 1.85 м-т, тавцан 0.40 м-т байрласан;
  - студид хоёр хүн нүүр нүүрээ харан зурах станц бий;
  - 126 тавилгын collider нэмэгдсэн.
- **Web export:** 13 өрөө, тус бүр 0.7–3.7 MB; `props_shared.glb` 12 MB, 0.69 сая гурвалжин; нийт ~25 MB.
- **Браузерийн хэмжилт** (`out/web/walk.html`, Intel UHD, бүх өрөө нэг дор): ачаалал 1.4 сек, ойрын тавилгатай 46 FPS, ~1 000 draw call.

## Нээлттэй асуудал (давуу эрэмбээр)
1. **Web гэрэлтүүлэг хавтгай.** three.js-д зөвхөн hemisphere ба өрөө бүрт нэг point light байна. Lightmap bake хэрэгтэй (`art/blender/gpu/job_bake_lightmaps.py`, доорх 1-р даалгавар).
2. **`validate_web.py`-ийн 6 асуудал:**
   - room 00: 257k гурвалжин, room 08: 170k гурвалжин (хязгаар 150k);
   - 02 ба 09-ийн GLB-д тэдгээрт хамааралгүй объект орсон (`09_Letter_Lectern` хэд хэдэн өрөөний lectern-ийг нэгтгэсэн mesh);
   - room 07-д нэг текстур 2075 px.
3. **Library мод хэт хүнд.** `jacaranda_tree` 70 ширхэг байрлалтай, тус бүр LOD0-д 3.8 сая гурвалжинтай. Вэбд card/impostor хувилбар хэрэгтэй. Одоо `walk.html` тэдгээрийг анхдагчаар ачаалдаггүй.
4. **Кино дэлгэц өндөр байрлалтай.** 1-р эгнээнээс дэлгэцийн төв рүү 21–25° өндөр харагддаг (хязгаар 15°). Дэлгэцийг ~0.7 м буулгах шаардлагатай. Аудитаар бүрэн баталгаажаагүй.
5. **Хоосон хэсгүүд:** ресторан том ч хоосон, студийн хана нүцгэн, улаан өрөө, одон орны танхимын хана. Улаан өрөө ба студийн хивс шаргал өнгөтэй харагддаг.
6. **Ротундагийн амралтын хэсэг:** суудлын anchor (`SEAT_*`) байхгүй.
7. **Procedural материал** (будаг, мод, цонхны градиент) web-д нэг өнгө болдог. Texture bake хийх хэрэгтэй.
8. **GLB-CONTRACT v2 руу шилжээгүй:** meshopt/KTX2, hash-тай нэр, `ROOM_<id>` root node, `INTERACT_` node нь хийгдээгүй. Одоогоор manifest v1.3 + Draco + WebP ашиглаж байна (`GLB-CONTRACT.md`-ийн эхний хэсэг).

## Дүр ба анимэйшн
- **Дүр:** `lamour-chars/art-src/characters/build/{male_m1,female_f1}.{blend,glb}` (12/01). MakeHuman CC0 суурьтай, 163 ястай.
  - 12/02-нд эзэмшигч **Premium Stylized Realism** чиглэлийг баталсан. Шаардлага: Pixar/chibi биш, насанд хүрсэн бодит анатоми, Монгол болон Зүүн Азийн нүүрний олон янз байдал. Rig, morph, модуль бүтэц хэвээр. Энэ чиглэл **хараахан хэрэгжээгүй**.
  - Мэдэгдэж буй дутагдал: `docs/CHARACTER_RTM.md` (feature/character-creator салбар).
- **Анимэйшн:** салбар `claude/animation-cd58db` (WIP).
  - Эх файл: `art-src/animations/author_clips.py`, `rig_*.json`.
  - Гаргалт: `public/assets/anim/walk.glb`.
  - Retarget: `public/templates/engine/animation/retarget.js` (engine тал, Claude-ийн эзэмшил).

## Анхаарах
- **Энэ компьютер (Intel UHD 1 GB):** EEVEE-ийн нэг кадр 1–9 минут. Тиймээс өндөр чанарын ажлыг RTX 4060 компьютер дээр хийнэ.
- **8 GB RAM:** master scene ачаалахад 3–4 GB эзэлдэг. Blender нэг л процессоор ажиллана, зэрэг хоёрыг ажиллуулахгүй.
