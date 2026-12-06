# BUILD PROMPT — "L'AMOUR PALACE", a romantic neoclassical palace world for the web

> Attach with this prompt: `prompt_refs/01_floor_plan.png`, `prompt_refs/02_palette.png`, and every `prompt_refs/room_XX.jpg` sheet. The renders in the sheets are the **visual target**. Match their proportions, colours, materials and mood.

---

## 0. Your task

Build a complete, walkable 3D palace in the browser using **HTML + CSS + JavaScript + three.js (r170+, ES modules)**. Do not use a game engine and do not import pre-made character or building models from other projects.

You may use:
- three.js and its addons: GLTFLoader, DRACOLoader or meshopt, KTX2Loader, RGBELoader, PMREMGenerator, `BufferGeometryUtils.mergeGeometries`, InstancedMesh, `ExtrudeGeometry`, `LatheGeometry`, `TubeGeometry`, `ShapeGeometry`, CSS2DRenderer;
- plain Canvas2D for generated textures;
- GLSL `onBeforeCompile` shader patches;
- CSS for all UI.

Build every room procedurally in code, or author it in any DCC tool and export it as glTF. Either way, **the result must look like the reference renders**: warm, cinematic, rich in detail, with no visual errors.

It is a gift experience. A couple's photos hang on the gallery walls, and visitors walk through the palace on a phone.

---

## 1. Hard constraints (non-negotiable)

1. **Phone first.** Hold a steady 60 fps on a mid-range Android phone (Adreno 610 class) and on iPhone 11 or newer. Never drop below 30 fps.
2. **Lighting costs nothing at runtime.**
   - Bake all lighting and shadows into lightmaps (second UV set, `uv1`) or into vertex colours.
   - Use at most **2 dynamic lights** on screen: one hemisphere or ambient light, plus optionally one directional light without shadows.
   - Do not use shadow maps. Do not use real-time GI.
3. **Small download.**
   - First room interactive in under 3 MB.
   - Each further room 1.5–4 MB, streamed in on demand.
   - Whole world under 40 MB.
   - Use KTX2 (ETC1S or UASTC) textures, meshopt or Draco geometry, and texture atlases.
4. **No lag.**
   - Under 150 draw calls per frame.
   - Under 300k triangles visible.
   - Use instancing for every repeated element: balusters, columns, chairs, candles, books, lamps, flowers, trees.
   - Load and unload rooms on a background step so movement never stalls.
5. **No cheap tricks.**
   - No 360° panorama mode.
   - No flat billboards standing in for architecture.
   - No mirror or real-time reflection floor. Use baked glossy highlights plus a static env-map instead.
6. **Characters are built in web tech.** Use three.js primitives, SDF or skinned meshes authored in code, or a lightweight in-house rig. Never use MakeHuman or other stock human models.
7. **Every UI string can be localised.** Mongolian Cyrillic is the primary language, English the second.

---

## 2. Global art direction

**Style.** Neoclassical / Beaux-Arts palace at **twilight**: a pink-orange sunset sky turning to deep blue, a full moon, warm interior lighting. Romantic and luxurious, like a five-star hotel or a museum, never kitsch.

**Light temperature.**
- Interiors are warm, 2700–3000 K. Use candles, sconces and chandeliers.
- The rotunda and observatory use cool moonlight as a counterpoint.

**Materials (see `02_palette.png`):**
- ivory marble;
- cream plaster with raised gilt-edged panels;
- champagne gold and gold leaf for mouldings, frames and capitals;
- dark walnut dado panelling;
- black marble skirting and plinths;
- burgundy velvet, red stage curtains and gold drapes;
- checker marble floors, honey parquet and dark parquet;
- Persian rugs;
- porcelain vases with pink, white and red rose bouquets.

**Architecture vocabulary.** Use all of these everywhere, consistently:
- semicircular arches with a gilt archivolt and keystone;
- fluted columns and pilasters with gold Corinthian capitals;
- full entablature (architrave, frieze, cornice) at the wall top;
- coffered ceilings;
- dado rail at 1.1 m and a skirting board;
- tall arched windows with a sill and keystone;
- balustrades of turned balusters.

**Post-processing**, all cheap and phone-safe:
- AgX or ACES tone mapping, exposure around 0.85;
- a mild vignette;
- warm colour grade, using a 3D LUT or simple curves;
- subtle bloom **only** on emissive pixels (candle flames, lamp shades, chandelier crystals, windows). Use a threshold so it costs one half-resolution pass;
- FXAA or SMAA when MSAA is off;
- device pixel ratio up to 2 on high-end phones and 1.25–1.5 on weak ones.

**Do not use:** depth-of-field, screen-space reflections, SSAO at runtime (bake it instead), dynamic shadows, refraction, or animated water normals heavier than one scrolling normal map.

---

## 3. World layout and coordinates

Units are **metres**. Axes are three.js: **+X east, +Y up, −Z north (toward the back), +Z south (toward the entrance)**. The floor of every room is at y = 0. The exterior ground is at y = −0.35, with front steps rising to the portico.

The palace is a **hub-and-spoke** plan around a central round rotunda (see `01_floor_plan.png`):

| Id | Room | Shape | Size (m) | Ceiling (m) | Centre (x, z) | Lighting mood |
|---|---|---|---|---|---|---|
| 00 | Exterior grounds | rect | 160 × 140 | open sky | (0, −10) | twilight sky, lamp posts, facade uplights |
| 01 | Grand Entrance | rect | 16 × 10 | 7 | (0, 29) | chandelier over a red carpet |
| 02 | Grand Rotunda | round | ⌀ 32 | 18 + dome | (0, 0) | moonlight from the oculus, warm sconces, glowing fountain |
| 03 | First Memories (gallery) | rect | 24 × 14 | 7 | (−37, 0) | skylight strip, 3000 K picture lights |
| 04 | Our Journey (gallery) | rect | 24 × 14 | 7 | (37, 0) | same as 03 (mirror twin) |
| 06 | Portrait Studio | round | ⌀ 18 | 6 (dome) | (−36, −32) | neutral key light on the dais, small chandelier |
| 07 | Grand Ballroom | rect | 28 × 20 | 11 | (0, −35) | three crystal chandeliers, stage spot |
| 08 | Restaurant | rect | 26 × 18 | 6 | (−36, 30) | dim chandeliers, a candle on every table |
| 09 | Secret Gift Room | rect | 16 × 12 | 5 | (34, 28) | narrow warm spot on the rose under glass, candle clusters |
| 10 | Lake Terrace | rect | 32 × 12 | open | (0, −58) | lamp posts, twilight, lake view |
| 11 | Secret Garden | round | ⌀ 20 | open | (−68, 0) | lamp posts, twilight garden |
| 12 | Private Cinema | round | ⌀ 18 | 6 | (36, −32) | screen spill, aisle LEDs, star ceiling |
| 13 | Star Observatory | round | ⌀ 16 | 15 + star dome | (68, 0) | single warm lamp, star-map floor |

**Corridors.** All corridors are 5 m wide and 6 m high, with a flat cream ceiling, a gilt cornice band, cream walls with a walnut dado, a checker or ivory marble floor, and a runner carpet. Wall sconces sit every 4 m. Each start and end coordinate below is a centre-line point (x, z).

| Corridor | Start | End | Length |
|---|---|---|---|
| 02 → 01 | (0, 16) | (0, 24) | 8 m |
| 02 → 03 | (−16, 0) | (−25, 0) | 9 m |
| 02 → 04 | (16, 0) | (25, 0) | 9 m |
| 02 → 07 | (0, −16) | (0, −25) | 9 m |
| 02 → 06 | (−11.96, −10.63) | (−29.27, −26.02) | 23 m, diagonal |
| 02 → 12 | (11.96, −10.63) | (29.27, −26.02) | 23 m, diagonal |
| 03 → 11 | (−49, 0) | (−58, 0) | 9 m |
| 04 → 13 | (49, 0) | (60, 0) | 11 m |
| 07 → 10 | (0, −45) | (0, −52) | 7 m |
| 01 → 08 | (−8, 29.2) | (−23, 29.6) | 15 m |
| 01 → 09 | (8, 28.8) | (26, 28.2) | 18 m |

**Doorways.** Every doorway is an **arched opening 4.4 m wide × 5.6 m high** with a gilt archivolt, keystone and marble jambs. The rotunda doorways sit on its wall at radius 15.7:
- 01 at (0, 15.7);
- 03 at (−15.7, 0);
- 04 at (15.7, 0);
- 07 at (0, −15.7);
- 06 at (−11.73, −10.43);
- 12 at (11.73, −10.43).

The six rotunda doorways get **cream-and-gold double doors** (panelled leaves, gold mouldings, gold handles) that swing open when the player approaches or taps. The wall around every opening must be properly cut. No wall may pass through a door.

**Walls.** Walls are 0.6 m thick. Every room has a closed shell: floor, walls, ceiling or sky, and full trim. There must be no gaps, no z-fighting, and no visible backfaces at seams.

---

## 4. Room-by-room specification

For every room: build the shell, the trim and the furniture listed. Bake the lighting. Place the emissive sources listed so the bake and the bloom pick them up. Match the reference sheet.

### 00 · Exterior grounds (sheet `room_00.jpg`)

- **Building.**
  - The central rotunda drum is white with a **royal-blue glass dome** (#334680), 16 gold ribs and a small gold-topped lantern.
  - A pedimented **portico**, 18 × 6 m, has 4–6 Ionic or Corinthian columns, lit soffits and a glowing double door.
  - Long single-storey **colonnaded wings** have flat roofs with a balustrade.
  - Three smaller round pavilions (06, 12, 13) have smaller blue domes.
  - All windows glow warm amber from inside (emissive #FFDBAB).
- **Front court.**
  - A 5-step stone stair leads to the portico (0.18 m risers).
  - A wide pale stone path runs south.
  - A **three-tier fountain** with a glowing basin (water as one animated normal-map surface).
  - Rose beds in white urns on plinths.
  - Clipped box hedges.
  - Two rows of **black cast-iron lamp posts** with glass lanterns (emissive), about 6 m apart.
  - Tall dark-green **cypresses**, round deciduous trees, and **pink blossom trees**.
- **Landscape.**
  - A rolling lawn with a grass texture.
  - A **lake** to the north behind the terrace, as a flat mirror-free water plane with a sky-coloured env-map and a gentle normal scroll.
  - A ring of **dark purple mountains** (a low-poly 360° silhouette mesh, or one cylindrical texture at distance 400 m).
  - The sky is a gradient from pink-orange at the horizon to violet to blue, with soft clouds, a sun glow low in the west and a full moon. Use one equirect texture of about 2048×1024 for both background and PMREM env.
- **Exterior navigation.** Walkable lawn and paths. Fence the player inside 160 × 140 m with invisible colliders.

### 01 · Grand Entrance (sheet `room_01.jpg`)

- **Shell.** 16 × 10 m, ceiling 7 m. Cream walls with raised rectangular panels edged in thin gold. Dark marble dado and skirting.
- **Ceiling.** Cream **coffered ceiling** with gold beams. One large crystal chandelier at the centre.
- **Floor.** **Black-and-white checker marble**, 0.6 m tiles with a slight gloss highlight. A **pink-red carpet runner**, 2.2 m wide, along the north–south axis.
- **North wall.** A deep arched portal with a gilt archivolt frames the corridor to the rotunda. The rotunda fountain must be visible at the end of the vista; build it as real geometry, not a picture.
- **Doors.**
  - South: the front double door to the portico.
  - East: arched door to 09.
  - West: arched door to 08.
- **Props.**
  - Two console tables with black marble tops, each with a porcelain vase of red roses.
  - Upholstered side chairs.
  - A balustrade-topped cornice.
- **Spawn point:** centre of the room, facing north.

### 02 · Grand Rotunda (sheet `room_02.jpg`), the hero space

- **Shell.** Round, ⌀ 32 m. Wall to 18 m, then an entablature ring, then the dome.
- **Dome.**
  - An inner coffered dome in deep blue (#5974B3) with glass coffers.
  - A central **oculus**, ⌀ 5.7 m, under a lantern drum.
  - Cool moonlight shaft from the oculus, as a soft additive cone mesh with low opacity.
  - 16 gold ribs.
- **Upper gallery.**
  - A ring balcony at about 9–10 m with a turned-baluster balustrade (instanced).
  - 16 small arched clerestory windows above it, showing night sky.
- **Columns.** **16 fluted ivory-marble columns**, ⌀ 2.1 m and 12 m high, with gold Corinthian capitals, standing in a ring about 2 m in from the wall.
- **Chandeliers.** Two crystal chandeliers on 19 m gold chains.
- **Floor.**
  - Ivory marble.
  - A broad **burgundy marble ring**.
  - Grey-green marble wedge inlays radiating from the centre.
  - A star-pattern inlay at the centre.
- **Fountain.** At the centre, ⌀ 8.6 m. A three-tier white marble fountain with gilt rims, glowing water and a soft emissive basin.
- **Walls.**
  - **8 large framed oil paintings**, about 2.2 × 3.8 m, set between the columns at 6–10 m height.
  - A warm wall sconce under each painting.
  - Cream wall panels with gold edges.
- **Props.**
  - 8 tall porcelain urns of pink/white/cream roses on black marble plinths.
  - 3 sculptures on plinths.
  - Potted fiddle-leaf fig trees.
  - Two seating groups, each with a red velvet Louis settee, 2 armchairs and a small table. There are 8 seat anchors in total.
  - Two Persian rugs.
- **Doorways.** 6 arched doorways with the double doors from §3, labelled for 01, 03, 04, 07, 06 and 12.

### 03 · First Memories and 04 · Our Journey (sheet `room_03.jpg`), twin galleries

- **Shell.** 24 × 14 m, ceiling 7 m. **Dusty-rose walls** (#B05A5E) above a **walnut dado** with a gold dado rail.
- **Ceiling.** Cream coffered ceiling with a **long central skylight strip** of glowing white panels (emissive, soft).
- **Floor.** **Cream/white checker marble** with gloss. A **red runner carpet** down the full length.
- **Photo slots, 10 per room.** These are the heart of the product.
  - Each slot is a picture plane of 1.9 × 1.4 m in a **gilt ornate frame** of 2.2 × 1.7 m.
  - The centre of each slot is at 2.9 m height.
  - Slots 01–05 run along the north wall from west to east. Slots 06–10 run along the south wall.
  - Each slot has a brass **picture light** above it (emissive strip plus a baked light pool on the wall).
  - When the couple has uploaded nothing, show a public-domain painting (Monet, Renoir and similar).
  - The texture can be swapped at runtime with a photo or video (`map` replacement, sRGB).
- **Props.**
  - 2 black-marble plinths with porcelain vases.
  - 2 upholstered ottoman benches (4 seat anchors).
  - A glass vitrine with an open book.
  - Potted plants by the doors.
- **Doors.** An arched door at each short end (to 02, and to 11 or 13).

### 06 · Portrait Studio (sheet `room_06.jpg`)

- **Shell.** Round, ⌀ 18 m, wall 6 m.
- **Ceiling.** Cream shallow dome with concentric gold rings and a crystal chandelier.
- **Walls and windows.**
  - Cream walls.
  - **13 tall arched windows** with ivory drapes showing a sunset sky.
  - **11 engaged columns** between the windows.
- **Floor.** Honey parquet (herringbone or strip). A large floral tapestry rug, about 5 × 7 m.
- **Centre dais.** A **round rose-pink dais**, ⌀ about 4 m and 0.3 m high, with a gold edge. It is the sitter platform.
  - Behind it: a **grey photo backdrop** of about 3 × 3 m on a stand.
  - Two or three **brass studio lamps** on tripods with large reflector bowls (emissive).
  - An **antique bellows camera** on a wooden tripod.
  - 3 wooden **easels** with canvases (the portrait painter anchors).
  - A side table with candles and brushes.
  - 7 small framed paintings on the walls.
  - Pots with plants.
- **Anchors:** portrait, model, sitter ×2, painter ×3, easel ×3.

### 07 · Grand Ballroom (sheet `room_07.jpg`)

- **Shell.** 28 × 20 m, ceiling 11 m. Cream walls with **tall gold pilasters** and panels. 4 freestanding columns.
- **Ceiling.** A deep **cream-and-gold coffered ceiling** with **3 crystal chandeliers** along the long axis.
- **Floor.** **Light honey parquet** with a round inlaid **medallion**, ⌀ about 6 m, at the centre. This is the dance floor (anchors DANCE_A, DANCE_B and DANCE_Center at (0, −35)).
- **Stage.**
  - A raised stage on the north wall, 0.8 m high.
  - **Red velvet curtains**, gathered and swagged, with a gold scalloped pelmet.
  - A stage spot pool on the stage floor.
- **Piano.** A black lacquer **grand piano**, lid open, with a bench.
- **Windows.** **10 tall arched windows**, 2.4 × 6.2 m, on the long walls, showing a twilight sky and a **full moon** in one of them.
- **Props.**
  - Red velvet Louis settees and gilt side chairs along the walls (9 seat anchors).
  - Small side tables with lamps.
- **Doors.**
  - South: a gilt arch to the rotunda corridor.
  - North: a door to the Lake Terrace.

### 08 · Restaurant (sheet `room_08.jpg`)

- **Shell.** 26 × 18 m, ceiling 6 m.
  - **Deep burgundy walls** (#6E1F2A) with thin gold-lined panels.
  - A **dark walnut dado** with **black marble skirting**.
  - 10 columns.
- **Ceiling.** A **dark wood coffered ceiling** with gold beam edges and brass chandeliers with cream shades.
- **Floor.** Glossy **dark parquet**. Two Persian rugs.
- **Windows.** **15 tall arched windows** with **gold drapes** and tie-backs, showing a sunset sky.
- **Tables.**
  - 8 round dining tables with **floor-length white linen**, gold-rim porcelain plates, crystal wine glasses, silver cutlery and folded napkins.
  - A tall candle (emissive flame) and a small rose centrepiece on each table.
  - Dark tufted leather chairs, 4 per table (40 seat anchors).
- **Couple's table.** At about (−36, 30). Larger cloth, a gold candelabra, a rose wreath, a red round rug, a warm light pool, petals and a "reserved" card. It has 2 seats.
- **Bar.** A counter with a gilt front and black marble top, 4 bar stools, and two glass-front **display cabinets** with bottles and glasses behind (backlit, emissive).
- **Walls.** Wall sconces between the windows. 4 framed Impressionist landscapes.

### 09 · Secret Gift Room (sheet `room_09.jpg`)

- **Shell.** 16 × 12 m, ceiling 5 m. **All four walls hung floor-to-ceiling with red velvet curtains**: vertical folds, with a slight sine displacement baked into the geometry or normal map.
- **Ceiling.** A warm **terracotta stepped ceiling** (#976159) with a gold ring moulding and a small chandelier.
- **Floor.** Deep wine carpet (#531C29). A round ornate red/gold rug, ⌀ 6.6 m.
- **Centre piece.** **A single red rose under a glass bell jar** on a tall white-marble pedestal with gold bands.
  - A narrow warm spot pool from above.
  - The glass is a cheap fresnel-alpha shader, not real refraction.
- **Props.**
  - **Candle clusters** on the floor around the room: 30–50 instanced candles with flickering emissive flames, animated with a vertex shader.
  - 2 gold candelabras.
  - A **lectern with a letter** (letter anchor; tap to read a personal message as an HTML overlay).
  - Wrapped gift boxes in ivory and red paper with ribbons.
  - 2 urns of roses.
  - Rose petals scattered on the rug.
- **Mood.** Very warm, dim and intimate.

### 10 · Lake Terrace (open air, no render; follow the art direction)

- A 32 × 12 m stone terrace north of the ballroom, raised above the lawn.
- A **turned-baluster balustrade** on three sides, overlooking the **lake** and the mountains at sunset.
- **4 urns of roses** on the balustrade corners.
- Iron lamp posts with glowing lanterns.
- **6 seat anchors**, as stone or iron benches facing the lake.
- Pale stone paving with a border.

### 11 · Secret Garden (open air, no render)

- A round garden, ⌀ 20 m, reached through the west gallery.
- A circular gravel path ring with a small fountain or sundial at the centre.
- Flower beds full of pink, white and red roses (instanced).
- Blossom trees and cypresses around the edge.
- A low hedge ring.
- 4 benches (seat anchors).
- Iron lamp posts with lanterns.
- Twilight sky above.

### 12 · Private Cinema (sheet `room_12.jpg`)

- **Shell.** Round, ⌀ 18 m, wall 6 m.
  - **Burgundy walls** (#6B2936) with thin gold-lined panels.
  - Walnut pilasters and dado.
  - A **warm LED cove strip** (emissive line) under the ceiling edge.
- **Ceiling.** A **black star-field ceiling**: tiny emissive points that twinkle slowly through a shader.
- **Screen.** At the front, framed by **red velvet curtains** and a pelmet. The screen shows a title card "L'Amour — Our Story" and can play the couple's video as a `VideoTexture`.
- **Seats.**
  - **12 deep burgundy velvet recliners** in 2–3 tiers.
  - The rear tier is raised 0.7 m behind a **walnut rail with brass posts**.
  - Small walnut side tables with **brass table lamps with cream shades** (emissive) between seat pairs.
- **Floor.** Burgundy carpet with a **gold-edged runner** down the aisle and **glowing step lights** (emissive) on the steps.
- **Lounge corner.** A Persian rug, a red Louis settee, a round tea table with a porcelain tea set, and a potted plant.

### 13 · Star Observatory (sheet `room_13.jpg`)

- **Shell.** Round, ⌀ 16 m, wall to 15 m.
- **Dome.** A **hemispherical deep-blue star dome** (#253368) with **12 thin gold ribs** meeting at a gold central boss, a nebula texture and twinkling stars.
- **Walls and windows.**
  - **Navy walls** with thin gold panel lines.
  - Black marble dado.
  - **10 tall arched windows** filled with star-field glass, each an emissive night-sky texture.
- **Floor.** Polished **black marble** with a **gold compass rose / star-map inlay**.
- **Centre dais.** A round raised **wooden dais** with a brass rim. On it, a **brass refracting telescope** on a walnut pedestal (telescope anchor; tap to look through it, which fades to a star-map overlay).
- **Props.**
  - Two walnut **bookcases** full of books (instanced spines in red, green, blue and brown).
  - A desk with a brass lamp (the single warm light) and open star charts.
  - A velvet armchair (2 seat anchors).
  - Brass wall sconces.

---

## 5. Characters (web-built)

- **The couple.** Two stylised but elegant avatars, a man in a tuxedo and a woman in a long gown.
  - Build them in three.js from code: smooth primitive or lathe bodies, or one skinned mesh authored procedurally.
  - About 3–5k triangles each, with 1 material and a 256–512 px atlas.
  - Hair colour, skin tone, outfit colour and dress style can be customised from the Studio editor.
- **Animation set:** idle, walk, sit, dance (paired, on the DANCE anchors), hold hands, look at painting, read letter, look through telescope. Drive them with simple procedural IK or keyframes in code.
- **Shadows.** A **soft blob shadow** decal under each character. No shadow maps.
- **Camera.** The camera never clips into a character. Third-person follow with a spring arm that pulls in when a wall is near.

---

## 6. Interaction and UI (HTML/CSS overlay)

**Movement.**
- **Phone:** left-thumb virtual joystick, right-side drag to look, tap the floor to walk there.
- **Desktop:** WASD or arrows plus mouse drag.
- Walking speed about 1.6 m/s; hold to run at about 3 m/s.
- Collide against walls, columns and furniture with simple OBB/AABB colliders (a manifest of boxes per room). No physics engine.

**Points of interest.** Show a small gold prompt pill such as "Орох — Бүжгийн танхим" (Enter — Ballroom) near doors, frames, the letter, the telescope, seats and the piano. Activate with a tap or the E key.

**Travel.**
- Moving between rooms fades through a **cream veil** showing the room name in elegant serif type and a thin gold progress line while the next room streams in.
- A **minimap** button opens the floor plan (as in `01_floor_plan.png`, but styled), with tappable rooms for quick travel.

**Typography.** One classical serif for titles (Cormorant Garamond or similar, with Cyrillic support) and one clean sans for UI.

**Colours.** Ivory #F6F0E3 panels at 85 % opacity, gold #C9A24A accents, deep text #2A1A10.

**Accessibility and settings.**
- 44 px minimum tap targets.
- Respect `prefers-reduced-motion`.
- A quality toggle: Auto, Low or High.

**Audio** (optional and light): soft piano in the ballroom, a fountain loop in the rotunda, crickets outside. Start audio only after a user gesture.

---

## 7. Lighting and bake pipeline

1. Build or author every room with a **second UV set** for lightmaps: non-overlapping, about 4 px padding, roughly uniform texel density.
2. **Bake GI, AO and soft shadows** per room into one lightmap atlas per room.
   - 1024² is the default; 2048² for 02 and 07.
   - Store as HDR-ish: RGBM or a half-float EXR converted to KTX2 UASTC.
   - Denoise lightly. Detail must stay crisp; never smear wall panels into blotches.
3. At runtime, use `MeshBasicMaterial` or `MeshLambertMaterial` with `map` (albedo, tiling) and `lightMap` (`uv1`).
   - For glossy floors, metals and gold, use `MeshStandardMaterial` with the `lightMap`, a low `envMapIntensity` and the static PMREM env-map. That gives highlights with no real-time lights.
4. **Emissives.** These are separate cheap materials, so bloom picks them up:
   - candle flames, with vertex-shader flicker;
   - lamp shades;
   - chandelier crystals, with a sparkle texture;
   - windows and skylights;
   - cove LEDs and step lights;
   - the cinema screen.
5. Keep **floor patterns** (checker, parquet, inlays), **wall colours**, **ceiling colours** and **prop colours** exactly as in the palette. The bake must not wash them out or tint them.

---

## 8. Performance architecture

- **Stream rooms.** Load the current room, its directly linked neighbours and the corridor between them. Unload anything two or more links away.
  - Open-air rooms (10, 11) and the exterior see far, so show a **low-LOD exterior shell** of the whole palace from outside.
  - Interior rooms cull everything not linked.
- **LODs.**
  - LOD0 for the current room.
  - LOD1 at 50 % triangles for rooms seen through doors.
  - Impostor cards only for distant trees and mountains.
- **Instancing:** balusters (more than 1,000), columns, chairs, tables, candles, books, flowers (more than 400), trees (more than 270), lamp posts.
- **Draw calls.** Merge static geometry per room by material.
- **Textures.** One shared tiling set at 512–1024 px: marble, parquet, checker, plaster, velvet, wood. Use per-room lightmaps and atlas the props.
- **Adaptive quality.** Measure the frame time over 2 s. Step DPR, bloom and LOD bias down when slow, and back up when there is headroom.
- **Memory.** Under 300 MB GPU memory on a phone. Dispose geometry and textures of unloaded rooms.

---

## 9. Data contract (keep this API)

Expose `window.__world` with:
- `view(name)`;
- `camera`;
- `groups` (a Map of room id to Group);
- `stats`;
- `travel.go(roomId, {spawn})`;
- `manifest`.

The manifest JSON lists, per room: id, name, shape, centre, size, ceiling, `open_air`, colliders (OBB), anchors (spawn, seat, dance, table, portrait, gift, letter, telescope, doorway with position, yaw, facing and approach), photo slots (id, position, facing, size, `default_art`) and corridors (from, to, start, end, width, height). Photos and videos for the slots are swapped at runtime from the couple's uploads.

---

## 10. Acceptance criteria (every item must pass)

1. **Each reference sheet matches.** From the same camera position, the web room shows the same layout, colours, materials, trim, furniture and lighting mood as its Blender render. Nothing is missing, and nothing is grey or washed out.
2. **Architecture is correct.**
   - Arches are true semicircles.
   - Windows have round tops with sills and keystones.
   - Window frames sit flush in the wall.
   - Curtains hang from rods and never block screens or doors.
   - Leaves are attached to stems.
   - Nothing floats, intersects or z-fights.
3. **Floors keep their patterns:** checker, parquet, inlays and star map. Ceilings keep their colours (cream and gold coffers, dark wood in 08, terracotta in 09, stars in 12 and 13).
4. **Lights read as lit.** Sconces, candles, lamp shades and chandeliers glow, with a visible warm pool on the wall or table beneath them.
5. **The exterior** shows the sky, sunset, moon, mountains, lake, lawn, trees, lit windows, gold dome ribs and lamp posts.
6. **Performance:** 60 fps on the target phones, under 150 draw calls, first room in under 3 s on 4G, and no hitches when changing rooms.
7. **Image quality:** sharp textures (anisotropy 8 where supported), no shimmering edges, and no muddy blur.
8. **Doors** cut cleanly into the walls and match the cream-and-gold palette.
9. **The camera** never shows a character's inside, and the player never walks through walls.
