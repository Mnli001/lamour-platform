# L'AMOUR 3D — гэрээнүүд

Эх кодыг энд хуулахгүй, зөвхөн хаана байгааг заана.

| Гэрээ | Эх | Тайлбар |
|---|---|---|
| Blender world manifest v1.2 | `art/blender/out/world_manifest.json`, бүтээгч нь `art/blender/export_manifest.py` | 12 өрөө, 134 anchor, 20 photo slot, 11 коридор, 42 камер |
| Blender → three координат | manifest `to_threejs`, `engine/contracts/blender-world.js` (`toThree`) | `(x, y, z) → (x, z, -y)`. yaw нь three-ийн +Y тэнхлэгийг тойрно. `*_three` талбарыг илүүд үзнэ. Нэгж нь метр. Газрын түвшин -0.35 |
| Дурсамж → жааз | `MEMORY_SLOT_MAP` (`blender-world.js`, салбар `engine/integration`) | `frames[0..5]` → `PHOTO_SLOT_03_01..06`, `frames[6..11]` → `PHOTO_SLOT_04_01..06`. `07..10` нь чимэглэлийн урлаг. **Хэзээ ч өөрчлөхгүй** |
| Баримал, захидал | anchor-ын төрөл `sculpture` (3 ширхэг), `letter`, `letter_reader` | `sculpt[0..2]` |
| Anchor-ын төрөл | `ANCHOR_KIND` (`blender-world.js`) | Жагсаалтад ороогүй төрөл adapter-ийн алдаа болно |
| Web build | manifest `web_build`: `room_<id>_lod<0\|1>.glb`, `props_shared.glb` | Гар утсанд LOD0 ≤ 150k гурвалжин, текстур ≤ 2048. meshopt + KTX2 (`docs/GLB-CONTRACT.md`) |
| CSP | `src/lib/csp.ts` | `'wasm-unsafe-eval'` зөвхөн `/templates/3d*` дээр. `unsafe-eval` хэрэглэхгүй |
| Гадаад төрхийн түгжээ | migration 008 (салбар `feature/character-creator`) | Төлсөн бэлгийн зөвхөн `look.*`/`avatar` түгжигдэнэ |
| Blender collection-ий дүрэм | `art/blender/PIPELINE.md` | `ROOM_`, `STATIC_`, `INTERACT_`, `FRAME_`, `COL_`, `NAV_`, `ENTRY_`. `00_BLUEPRINT_REFERENCES` нь render болон export-д орохгүй |
