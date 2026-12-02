# L'AMOUR: Character Creator ба дүрийн анимацийг шилжүүлэх багц (CHARACTER-HANDOFF)

Огноо: 2026-12-02 · Хүлээн авагч: ChatGPT Work (RTX 4060 компьютер) · Илгээгч: Claude Code («character-creator» сесс)

Энэ баримт нь дүр болон анимацийн ажлыг үргэлжлүүлэхэд хэрэгтэй бүх мэдээллийг агуулна. Багцад хамааралтай файлууд л орсон.
`.env`, staging-ийн түлхүүр, үйлчлүүлэгчийн өгөгдөл, `node_modules` орсонгүй.

---

## 0. Хамгийн түрүүнд унш

1. **Төсөл.** L'AMOUR бол Монголд зарагддаг романтик 3D «дурсамжийн музей» бэлэг. Next.js 16 апп, 3D орчин нь
   `public/templates/3d.html`. Хос (эрэгтэй ба эмэгтэй) музейгээр хамт алхана. Камер нь анхдагчаар **first-person**,
   хосын үйлдлийн үед cinematic камер руу шилждэг.
2. **Таны үүрэг.** Эрэгтэй (`m1`), эмэгтэй (`f1`) дүрийн **харагдах чанар** болон **анимац**.
   Үс, хувцас, гутал, аксессуарын модуль, Studio-гийн Character Creator-ийн GLB-тэй холбогдох хэсэг мөн танд хамаарна.
3. **Эзэмшлийн хил.** Дүр болон анимацийн файлуудыг зөвхөн та засна. Claude-ийн талд Blender орчин, Game Engine,
   камер, gameplay, multiplayer үлдэнэ. Хоёр тал нэг файлыг зэрэг засахгүй (§9).
4. **Хэрэглэгчийн сүүлд сонгосон уран сайхны чиглэл** (§1). Одоогийн m1/f1 рендерүүдийг хэрэглэгч **татгалзсан**.

---

## 1. Уран сайхны чиглэл: Premium Stylized Realism (semi-realistic)

Хэрэглэгчийн шаардлага (хураангуй, утгыг нь өөрчлөөгүй):

- **Хориотой:** хэт хүүхэлдэйн, Pixar-style, chibi, cartoon, том толгой, хэт том нүд.
- **Анатоми:** насанд хүрсэн хүний бодит анатоми, биеийн пропорц.
- **Нүүр:** Монгол болон Зүүн Азийн олон янзын нүүрний төрх. Уран сайхны боловсруулалттай, үзэсгэлэнтэй, дэгжин, романтик.
- **Визуал чанар:**
  - байгалийн нүүрний анатоми;
  - зөв байрлалтай нүд, зовхи, **сормуус**;
  - **нарийн хийцтэй хөмсөг**;
  - цэвэрхэн уруул, хамар, эрүү;
  - зөөлөн боловч хуванцар шиг биш арьс;
  - **байгалийн hairline**, чиглэлтэй үсний багцууд (web-д оновчилсон hair cards эсвэл stylized hair geometry);
  - хувцасны бодит бүтэц: зах, ханцуй, оёдол, нугалаас;
  - зөв анатомитой гар, хуруу, хумс.
- **Техникийн нөхцөл:**
  - skeleton болон rig-ийн гэрээг хадгална;
  - morph target-ийн нийцлийг эвдэхгүй;
  - customization-ий өмнөх бүх шаардлага хүчинтэй хэвээр;
  - үс, хувцас, гутал, аксессуарын модуль систем үргэлжилнэ;
  - animation болон IK-тай нийцэнэ;
  - first-person болон cinematic камерт тохирно;
  - Blender **болон** Three.js дээр хоёуланд нь шалгана;
  - гар утсанд оновчилсон материал, текстур ашиглана.
- **Заавал биш:** 4K текстур, өндөр өртөгтэй shader, SSS. Шийдвэрийг бодит харагдах чанар ба хөтчийн гүйцэтгэлд үндэслэн гаргана.
- **Дараалал:** эхлээд эрэгтэй, эмэгтэй үндсэн дүрийн визуал чанарыг баталгаажуулна. Дараа нь каталогоо өргөжүүлнэ.
- **Нөхцөл:** 0₮ төсөв. Stylized Realism сонгосон нь өмнөх шаардлагыг багасгах зөвшөөрөл биш.

**Одоогийн рендерийн юу нь буруу байсан бэ** (`character/renders/`):
- арьс нэг хавтгай өнгөтэй, текстургүй;
- хөмсөг, уруулыг vertex-mask-аар өнгөлсөн тул бүдэг толбо шиг;
- сормуус байхгүй;
- үс нь хуйхны бүрхүүл, ирмэг нь шүдлэг;
- даашинз хоолой шиг хэлбэртэй;
- уруулын өнгө зарим хувилбарт тэгш хэмгүй эсвэл судал шиг гарсан.

---

## 2. Багцын агуулга

| Хавтас | Агуулга |
|---|---|
| `character/build_mh.py` | m1/f1-ийг MakeHuman CC0 өгөгдлөөс угсардаг үндсэн скрипт (Blender 5.3, `-b` горим) |
| `character/render_views.py`, `render_extras.py` | Рендерийн скрипт: T-pose 3 тал, нүүр, гар, wireframe, нүүрний хувилбар, rig pose |
| `character/build/male_m1.blend`, `female_f1.blend` | Засварлах боломжтой Blender эх файл |
| `character/build/male_m1.glb`, `female_f1.glb` | Draco GLB (2.75 / 2.83 MB). Анимацгүй, T-pose |
| `character/renders/*.jpg` | Өмнөх 28 рендер (хэрэглэгч татгалзсан) |
| `character/README.md` | Дахин үүсгэх заавар, объектын жагсаалт |
| `character/CHARACTER_RTM.md` | Шаардлагын мөрдөх матриц (ID, төлөв, шалгалт, дутагдал) |
| `animation/art-src/animations/author_clips.py` | Анимацийн клипийг Blender дээр тэгээс зохиодог скрипт (гуравдагч талын motion data ашиглаагүй) |
| `animation/art-src/animations/inspect_rig.py`, `rig_*.json` | Хоёр дүрийн ясны rest өгөгдөл (нэр, эцэг яс, rotation) |
| `animation/public/assets/anim/walk.glb` | Одоогоор бэлэн цорын ганц клип (`walk`, зөвхөн яс + анимац) |
| `animation/public/templates/engine/animation/retarget.js` | Retarget код (дэлгэрэнгүйг §6-аас) |
| `creator-source/` | Studio-гийн Character Creator, схем, сервер ба SQL түгжээ, тест (§3) |
| `engine-contract/contracts/*.js`, `docs/*.md` | Game Engine-ийн гэрээ: character manifest, bone map, слот, клипийн нэрс |
| `makehuman/data/` | `build_mh.py`-ийн уншдаг MakeHuman өгөгдлийн дэд хэсэг (base.obj, target, rig) |
| `makehuman/LICENSE.ASSETS.md`, `SOURCE.txt` | CC0 лиценз, эх commit |

---

## 3. Салбар ба commit-ууд (git: `C:\Users\lenovo\Desktop\lamour-platform` репо)

| Салбар | Commit | Агуулга |
|---|---|---|
| `feature/character-creator` (worktree `Desktop/lamour-chars`) | `5597d88` | Аватарын схем v1, хуучин `look`-ийн адаптер, нийтэлсний дараах түгжээ (route 409 + SQL trigger) |
| 〃 | `b8e2f64`, `dd3507e` | 3D ачааллын хурд (Three.js тусдаа файл, PeerJS lazy, compileAsync) |
| 〃 | `2e1c3cd` | m1/f1 суурь дүр, рендер, RTM |
| 〃 | `19536ec`, `0bb23cd` | `engine/integration` нэгтгэл, first-person камер 3d.html-д (WIP commit) |
| `claude/animation-cd58db` | `08da25f` | Анимацийн эх: `author_clips.py`, `walk.glb`, `retarget.js` (WIP commit) |
| `engine/integration` (worktree `Desktop/lamour-engine`) | `a0ed2f8` | Engine: камер, тоглогч, мөргөлдөөн, contracts, activities |
| `development` | `2e3002a` | Үндсэн хөгжүүлэлтийн салбар. Дээрх ажлууд **хараахан нэгтгэгдээгүй** |

Push хийгдээгүй, `master` болон production-д хүрээгүй.

---

## 4. Character Creator-ийн өгөгдлийн гэрээ (`creator-source/`)

**Схем:** `src/lib/museum-contract.mjs` (клиент ба сервер хоёулаа ашиглана, `scripts/sync-templates.mjs` 3D template руу хуулна).
Музейн config дээрх нэмэлт талбар нь `avatar`:

```
avatar = { v: 1, him: Character, her: Character }
Character = { base: "m1"|"f1", asset: 1, preset 0–11, skin 0–4, hairStyle 0–3, hairColor 0–4, eye 0–4,
              lid 0–2 (0 нэг давхар, 1 давхар, 2 унжуу), brow 0–3, lip 0–3, beard 0–3 (her=0), blush 0–3,
              outfit (him 0–5, her 0–7), morph: { 13 түлхүүр, тус бүр −1…1 } }
AVATAR_MORPHS = height, build, head, faceWidth, jaw, cheek, eyeSize, eyeTilt, eyeGap, noseWidth, noseLength, lipFull, browHeight
```

- **Хуучин `look`-тэй уялдаа.** Хуучин `look` талбарууд (`skinHim`, `dress` …) `avatar`-тай **ижил утгатай** байх ёстой.
  `avatarWithLook(look, avatar)` функц тэдгээрийг тааруулна.
- **Гадаад төрхийн түлхүүр.** `appearanceKey(data)` нь гадаад төрхийн тогтмол дараалалтай түлхүүр буцаана.
- **Сервер.**
  - `008_character_avatar.sql` дахь `valid_avatar` нь JS шалгалттай яг ижил шалгалт хийнэ.
  - `keep_published_appearance` trigger: төлбөр төлсөн бэлгийн гадаад төрхийг өөрчлөхийг хориглоно (`appearance_locked`).
  - `route.ts` ийм оролдлогод монгол мессежтэй 409 буцаана.
- **Тест.** `tests/avatar.test.mjs`: JS↔SQL нийцэл, адаптер, түгжээ.
- **UI.** `CharacterCreator.tsx`: монгол хэлтэй Хурдан/Нарийвчилсан горим, 12+12 нүүрний preset, 8 ангилал,
  буцаах/дахих, санамсаргүй, анхны байдал. Нийтэлсний дараа түгжигдэнэ. `CharacterCustomizer.tsx` нь Studio-д холбогдсон.
- **Анхаар:** UI одоогоор **хуучин процедур дүрийг** удирддаг (3d.html дахь `applyLook`). GLB дүр хараахан холбогдоогүй.

**Схемийг өөрчлөх бол** (жишээ нь шинэ үс, гутал, аксессуарын id) дараах дөрвийг **нэг дор** шинэчилнэ:
1. `museum-contract.mjs`
2. шинэ SQL migration (`009_…`), 008-ыг засахгүй
3. `src/lib/schema.ts`
4. `tests/avatar.test.mjs`

Нийтлэгдсэн config-ийг чимээгүй дахин бичихгүй.

---

## 5. Дүрийн гэрээ (Game Engine-тэй тохирсон, **өөрчлөхгүй**)

Эх сурвалж: `engine-contract/contracts/character.js` ба `docs/CONTRACTS.md`.

- **Файл.** `male_m1.glb`, `female_f1.glb`. Нэгж нь метр, +Y дээш (glTF). Draco шахалттай.
  Хөтөч дээр Draco декодлохын тулд `'wasm-unsafe-eval'` хэрэгтэй. Үүнийг `development` салбарын `src/lib/csp.ts` дээр
  `/templates/3d*`-д аль хэдийн нээсэн.
- **Яс.** MakeHuman default rig, **163 яс**: нүүрний яс, хуруу тус бүрийн 3 үе.
  - Нэрс: `root`, `spine05`…`spine01` (05 хамгийн доод), `neck01–03`, `head`, `jaw`, `eye.L/R`, `clavicle.L/R`,
    `shoulder01`, `upperarm01/02`, `lowerarm01/02`, `wrist`, `finger1-1…finger5-3`, `metacarpal1–4`, `pelvis.L/R`,
    `upperleg01/02`, `lowerleg01/02`, `foot`, `toe*`, мөн нүүрний `levator*`, `oculi*`, `orbicularis*`, `oris*`, `risorius*`, `temporalis*`, `tongue*`.
  - three.js нь ачаалахдаа нэрээс цэгийг хасдаг (`upperarm01.L` → `upperarm01L`). `retarget.js`-ийн `sanitizeBoneName` үүнийг тооцдог.
  - VRM канон нэр рүү буулгалт: `MAKEHUMAN_BONE_MAP` (character.js). `REQUIRED_BONES` бүгд буулгагдсан байх ёстой.
- **Rest pose.** T-pose: MakeHuman-ийн A-pose-ыг хөрвүүлсэн, shape key бүрийг хадгалсан.
- **Morph target.**
  - Нэрс: `MESH_MORPHS` 12 ширхэг, тус бүр `name` ба `name_neg` хос, нийт 24. Нэмэлт нь `lid_mono`, `lid_hooded`, `smile`.
  - `height` нь morph биш, root-ийн жигд масштаб (±6%). Ингэснээр суудал болон IK тохирсон хэвээр үлдэнэ.
  - Нүдний алим (`Eye.L/R`) нь бүх нүүрний key-г дагадаг тусдаа key-тэй.
  - Engine нэг нэртэй morph-ийг тэр нэртэй бүх mesh-д тавина.
- **Anchor (empty).**
  - `anchor_eyes` (head): first-person камерын байрлал;
  - `anchor_lips` (head);
  - `anchor_hand_L/R` (wrist);
  - `anchor_waist` (spine03);
  - `anchor_seat` (root).
- **Объект.** `Body`, `Eye.L`, `Eye.R`, `Teeth`, `Tongue`, `Hair`, `Outfit`, `Rig`.
  - First-person горимд өөрийн толгой, үсийг **layer 1**-ээр зөвхөн өөрийн камераас нууна.
  - Тиймээс шинэ үс ба толгойн аксессуарыг тусдаа mesh болгож `head` ясанд холбоно.
- **Слот.** `hair`, `brows`, `facialHair`, `clothing`, `shoes`, `accessories` (`SLOTS`).
  Слотын item бүр `{ id, slot, file, bases, hides? }` бүтэцтэй (character.js-ийн `SlotItem`).
- **Анимацийн клипийн нэрс** (`ANIMATION_CLIPS`, 30 клип): idle, walk, run, turn_left, turn_right, sit_down, sit_idle, stand_up,
  hold_hand_walk, waltz_lead/follow, twirl_lead/follow, dip_lead/follow, kneel_hand_kiss, receive_hand_kiss, tiptoe_kiss,
  receive_kiss, selfie_hold, pose_peace, pose_heart, wave, cheers, eat, drink, play_piano, release_lantern, make_wish, talk.
  Байхгүй клипийн оронд gameplay процедур pose-оо ашиглана.
- **Шалгалт.** `engine-contract/engine-assets.test.mjs` нь GLB-ийн ясны нэр, morph нэр, anchor-ыг гэрээтэй тулгана.
  `LAMOUR_CHARS=<лавлах>` тохируулбал бодит GLB-г шалгана.

**Дүрмүүд:**
- Ясны нэр, rest pose, anchor-ыг өөрчлөх шаардлагатай бол **эхлээд** engine-ийн гэрээ, тест болон Claude-ийн тал руу мэдэгдэнэ.
- Хэрэглэгч шийдсэн: **T-pose-оор зогсож буй GLB дүрийг нийтлэгдсэн ертөнцөд гаргахгүй.**
  Клип бэлэн болох хүртэл ертөнц процедур дүрээ ашиглана.

---

## 6. Анимаци (`animation/`)

- `author_clips.py`:
  - m1/f1 `.blend`-ийг зөвхөн уншиж, Rig-ээс бусдыг устгана;
  - FK pose ба IK хөлийн байрлалаар клип зохиож, FK болгон bake хийнэ;
  - зөвхөн ястай, mesh-гүй GLB экспортлоно;
  - 30 fps; клипүүд байрандаа (in place), харин waltz нь давталт бүрт эхлэлдээ буцдаг box step;
  - ажиллуулах: `blender -b male_m1.blend --python author_clips.py -- <clip> <out.glb>`.
- `walk.glb`: одоогоор бэлэн цорын ганц клип.
- `retarget.js`:
  - three.js-гүй цэвэр математик, node тест болон хөтөч хоёуланд ажиллана;
  - pose-ыг яс бүрийн world-space delta-аар илэрхийлж, өөр rest roll-той араг руу шилжүүлнэ.
    Жишээ нь m1-ийн `spine05` 20°, f1-ийнх 33° налуутай;
  - эх сурвалжгүй яс rest байрлалдаа үлдэнэ.
- **Анимацийн сессийн эцсийн тэмдэглэл** (`08da25f`-ээс хойш commit хийгдээгүй ажил байхгүй):
  - зөвхөн `walk.glb` экспортлогдсон;
  - `idle`, `run`, `hold_hand_walk` (`_l`), `sit_idle`, `waltz_lead`/`waltz_follow` клипийн generator `author_clips.py`-д бий,
    гэхдээ **ажиллуулаагүй**;
  - хөтөч дээр юу ч шалгаагүй;
  - `retarget.js`-д тест байхгүй, `AnimationMixer`-тэй холбогдоогүй;
  - m1 ба f1-ийн rest roll ялгаатай тул клипийг local quaternion-оор шууд хуулж болохгүй, заавал world-space delta-аар retarget хийнэ;
  - three.js ясны нэрээс цэгийг хасдаг тул `MAKEHUMAN_BONE_MAP`-ыг ашиглахдаа `sanitizeBoneName`-тай адил хувиргана.
- **Дутуу:** үлдсэн 29 клип, `retarget.js`-ийн тест, three.js-ийн `AnimationMixer`-тэй холбох, хөл гулсалтын шалгалт.

---

## 7. Дахин бүтээх, шалгах

- **Програм:** Blender 5.3, Node 22.13+, `npm ci` (репогийн lockfile). Шинэ хамаарал болон төлбөртэй үйлчилгээ нэмэхгүй.
- **Дүрийг дахин үүсгэх:**
  `blender -b --factory-startup --python character/build_mh.py -- m makehuman/data character/build`.
  Эмэгтэйд нь `m`-ийн оронд `f`.
- **Рендер:** `blender -b character/build/male_m1.blend --python character/render_views.py -- <out> male`,
  мөн `render_extras.py`.
- **Тест:** репо дотор `node --test tests/*.test.mjs`, мөн `npm run typecheck` ба `npm run build`.
  Сүүлийн үр дүн: 127 тэнцсэн, 0 унасан, 34 алгассан (staging тохиргоогүй).
- **Three.js-ийн шалгалт:**
  - three r170 нь `public/assets/three.r170.lamour.js` дээр;
  - Engine-ийн demo: `/templates/engine/demo.html`;
  - GLTFLoader + DRACOLoader-ийг репод (vendor) хараахан оруулаагүй. Нэмбэл шинэ CDN биш, `public/assets/` доор, CSP-тэй нийцүүлнэ.

---

## 8. Мэдэгдэж буй алдаа ба дутуу шаардлага (дэлгэрэнгүйг `character/CHARACTER_RTM.md`-ээс)

**Хэрэглэгч татгалзсан тул заавал засах:**
- арьсны UV текстур (албедо, нүүрний өнгөний ялгаа);
- сормуус, нарийн зурсан хөмсөг ба уруул;
- hair card үс, байгалийн hairline;
- оёдол, зах, ханцуйтай хувцас.

**Хийгдээгүй:**
- гутал, аксессуар, монгол дээл;
- чихний морф;
- viseme ба lip-sync, анивчих key;
- LOD, KTX2;
- GLB-г Three.js ба Studio-д холбох;
- 12+12 preset-ийг GLB морфоор дахин тохируулах;
- 29 анимацийн клип;
- FPS ба санах ойн профайл (desktop + гар утас).

**Мэдэгдэж буй жижиг алдаа:**
- уруулын маск тэгш хэмгүй;
- хамгийн их/бага морфын үед нүүр хэт гаждаг (эвдрэхгүй ч муухай);
- MakeHuman-ийн нүдний алим 72 оройтой, бага нарийвчлалтай.

**Шийдэгдсэн:** офлайн «бэлэг файл» нь процедур дүрээ хадгална (3 MB GLB шингээхгүй).

---

## 9. Ажлын хуваарь ба буцааж өгөх

- **Таны тал (ChatGPT):**
  - `art-src/characters/**`, `art-src/animations/**`, `public/assets/anim/**`, `public/templates/engine/animation/**`;
  - шинэ GLB, текстур, слотын item;
  - `src/components/CharacterCreator.tsx`, `studio/CharacterCustomizer.tsx`;
  - схем дэх дүрийн талбарууд (§4-ийн дүрмээр).
- **Claude-ийн тал:**
  - `public/templates/3d.html` (камер, gameplay, multiplayer, GLB-г ертөнцөд холбох ажил);
  - `public/templates/engine/**` (animation хавтаснаас бусад);
  - Blender орчин (`art/blender/**`);
  - backend, `src/lib/csp.ts`.
- **Буцааж өгөхдөө:**
  - `feature/character-creator`-оос шинэ салбар (жишээ нь `character/premium-v2`) үүсгэнэ;
  - commit бүрт юу өөрчилснөө ба шалгалтын үр дүнгээ бичнэ;
  - GLB-ийн ясны нэр, morph нэр, anchor гэрээтэй тохирч байгааг `engine-assets.test.mjs`-ээр баталгаажуулна;
  - Blender ба Three.js дээрх шинэ рендерийг хавсаргана.
- **Хориотой:** нууц мэдээлэл, `.env`, үйлчлүүлэгчийн өгөгдөл, production ба `master` салбарт хүрэх;
  гуравдагч талын лицензгүй asset (зөвхөн CC0 эсвэл шалгасан арилжааны лиценз).

---

## 10. Лиценз

- MakeHuman 1.1-ийн хөрөнгө (`base.obj`, target, default skeleton, weight) нь CC0
  (`makehuman/LICENSE.ASSETS.md`, эх нь `makehuman/SOURCE.txt`).
- MakeHuman-ийн код ашиглаагүй.
- Үс, хувцас, материал, анимац, скрипт нь L'AMOUR-ийн өөрийн бүтээл.
