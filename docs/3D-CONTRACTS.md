# L'AMOUR 3D — гэрээнүүд (2026-12-02)

**Эзэмшигч:** Claude (engine тал). Art тал (ChatGPT) энэ файлыг засахгүй. Өөрчлөлт хэрэгтэй бол `docs/CHANGE-REQUESTS-ART.md`-д санал бичнэ.
Эх кодыг энд хуулахгүй, зөвхөн байршлыг заана.

## Нэг файл, нэг эзэн
| Хэсэг | Эзэн | Нөгөө тал |
|---|---|---|
| `art/blender/**` (скрипт, asset, master `.blend`, `out/world_manifest.json`, `out/web/*.glb`) | **ChatGPT** | уншина |
| `art/blender/out/web/walk.html` (тестийн хуудас) | **Claude** | уншина, ажиллуулна |
| Дүрийн эх: `lamour-chars/art-src/characters/**` | **ChatGPT** | уншина |
| Анимэйшний эх: `art-src/animations/**`, `public/assets/anim/*.glb` (салбар `claude/animation-cd58db`) | **ChatGPT** | уншина |
| Engine: `public/templates/engine/**`, `public/templates/3d*.html`, `src/**`, camera, gameplay, multiplayer | **Claude** | уншина |
| `docs/3D-STATE.md`, `docs/CHANGE-REQUESTS-ART.md`, `docs/HANDOFF.md`, `art/blender/PIPELINE.md` | **ChatGPT** | уншина |
| `docs/3D-CONTRACTS.md`, `docs/GLB-CONTRACT.md`, `docs/CHANGE-REQUESTS-ENGINE.md`, `docs/PROJECT-STATE.md` | **Claude** | уншина |
| `docs/3D-REQUIREMENTS.md` | **Эзэмшигч (хүн)** | хоёулаа уншина |

Нөгөө талын файлд хэрэгтэй өөрчлөлтийг `CHANGE-REQUESTS-*.md`-д бичнэ. Хүсэлт бүр ID, шалтгаан, хүлээж буй үр дүн, байдал (open/done)-ыг агуулна.

## Өгөгдлийн гэрээ
| Гэрээ | Эх | Дүрэм |
|---|---|---|
| World manifest **v1.3** | `art/blender/out/world_manifest.json` (`export_manifest.py` үүсгэж, `stage7_gameplay.py` шинэчилнэ) | 13 өрөө, 162 anchor, 22 хаалга, өрөө бүрийн `collision` (wall + furniture OBB), `nav.raised` (тавцан, гишгүүр) |
| Blender → three координат | manifest `to_threejs`, `engine/contracts/blender-world.js` (`toThree`) | `(x, y, z) → (x, z, -y)`. Yaw нь +Y тэнхлэгийг тойрно. `*_three` талбарыг илүүд үзнэ. Нэгж нь метр. Гадна газрын түвшин -0.3 |
| Anchor ID | manifest `anchors[].id` | **ID-г устгах, нэрийг солихгүй.** Байрлал, чиглэл өөрчилж болно. Шинэ ID нэмэх нь additive. Engine-д шинэ төрөл (`kind`) хэрэгтэй бол хүсэлтээр оруулна |
| Суудал | `kind: seat`, `approach_three`, `contact.hips_three/hands_three` | Anchor нь суудлын гадаргуугаас 0–0.05 м дээр, хүний нүүр харах чиглэлтэй |
| Дурсамж → жааз | `MEMORY_SLOT_MAP` (`blender-world.js`) | `frames[0..5]` → `PHOTO_SLOT_03_01..06`, `frames[6..11]` → `PHOTO_SLOT_04_01..06`. **Хэзээ ч өөрчлөхгүй** |
| Баримал, захидал | `SCULPTURE_01..03`, `LOVE_LETTER`, `LOVE_LETTER_Reader` | `sculpt[0..2]` |
| Portrait Date | `PORTRAIT_Sitter_A/B`, `PORTRAIT_Painter_1/2`, `PORTRAIT_Easel_1/2` (+`_3` нь үзмэрийн мольберт) | Хоёр станц 3 м зайтай, бие бие рүүгээ харсан |
| Web build | `out/web/room_<id>_lod<0\|1>.glb`, `props_shared.glb`, `web_manifest.json` | Draco + WebP. LOD0 ≤ 150k гурвалжин, текстур ≤ 2048. Library prop-ыг `web_manifest.rooms[id].props` дахь instance-аар байрлуулна |
| Lightmap (шинэ) | `output/lightmaps/room_<id>_lm.{glb,json}`, `room_<id>_lightmap.png` | `TEXCOORD_1`, three.js `material.lightMap` (`channel 1`). Нэгтгэх журам `docs/HANDOFF.md`-д |
| Дүрийн morph | `src/lib/museum-contract.mjs` `AVATAR_MORPHS` | Shape key-ийн нэрийг өөрчлөхгүй. `_neg` залгавар хэвээр |
| CSP | `src/lib/csp.ts` | `'wasm-unsafe-eval'` зөвхөн `/templates/3d*` дээр. Production-д CDN ашиглахгүй |
| Blender collection-ий дүрэм | `art/blender/PIPELINE.md` | `00_BLUEPRINT_REFERENCES` нь render болон export-д орохгүй |
