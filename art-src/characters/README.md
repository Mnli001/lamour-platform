# L'AMOUR суурь дүрүүд (эрэгтэй `m1`, эмэгтэй `f1`)

## Эх сурвалж ба лиценз
- Анатомийн суурь mesh, морф target, араг (163 яс) болон түүний weight нь **MakeHuman 1.1**-ийн өгөгдөл:
  https://github.com/makehumancommunity/makehuman, commit `a8bc2d5`. Хөрөнгийн лиценз нь **CC0**
  (репогийн `LICENSE.ASSETS.md`), арилжааны зориулалтаар ашиглаж болно.
- MakeHuman-ийн код ажиллуулдаггүй. `build_mh.py` зөвхөн өгөгдлийн файлуудыг (`base.obj`, `.target`, `default.mhskel`, `default_weights.mhw`) уншина.
- Үс, хувцас, материал, нүдний алимны морф, нүүрний маск, T-pose хөрвүүлэлт, anchor-ууд болон L'AMOUR-ын морфын зураглал нь энэ төслийн өөрийн бүтээл.

## Дахин үүсгэх
```powershell
git clone --depth 1 --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman.git ..\lamour-mh-data
git -C ..\lamour-mh-data sparse-checkout set makehuman/data/3dobjs makehuman/data/targets makehuman/data/rigs
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python art-src/characters/build_mh.py -- m ..\lamour-mh-data\makehuman\data art-src/characters/build
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b art-src/characters/build/male_m1.blend --python art-src/characters/render_views.py -- <renders_dir> male
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b art-src/characters/build/male_m1.blend --python art-src/characters/render_extras.py -- <renders_dir> male
```
Эмэгтэй дүрийг үүсгэхдээ `m` → `f`, `male` → `female` гэж солино.

## Юу агуулдаг вэ (`build/*.blend`, `build/*.glb`)
| Объект | Тайлбар |
|---|---|
| `Body` | 13,380 орой, бүгд дөрвөлжин нүүр. Хуруу тус бүр, хумсны хэлбэр, чих, хөлийн хуруутай. `mask` өнгөний атрибут: R уруул, G хөмсөг, B хумс |
| `Eye.L`, `Eye.R` | нүдний алим (UV-ээр зурсан солонгон бүрхүүл). Нүүрний морф бүрт алим зовхиныхоо хамт хөдөлнө |
| `Teeth`, `Tongue` | амны дотор тал |
| `Hair` | толгойн араг ястай холбогдсон, first-person-д тусад нь нуух боломжтой |
| `Outfit` | эрэгтэй: биед наалдсан костюмны суурь; эмэгтэй: мөргүй урт даашинз |
| `Rig` | MakeHuman default араг: нүүрний яс, хуруу тус бүрийн 3 үе |
| `anchor_*` | `eyes` (first-person камер), `lips`, `hand_L/R`, `waist`, `seat` |

Shape key-ийн нэр нь `src/lib/museum-contract.mjs` дахь `AVATAR_MORPHS`-тэй ижил: `faceWidth`, `jaw`, `cheek`, `eyeSize`,
`eyeTilt`, `eyeGap`, `noseWidth`, `noseLength`, `lipFull`, `browHeight`, `head`, `build`. Сөрөг чиглэл нь `_neg` залгавартай.
Мөн `lid_mono`, `lid_hooded`, `smile` key-ууд бий. `height`-ийг хөдөлгүүр дотор жигд масштабаар хийнэ.

## Мэдэгдэж буй дутагдал (заавал засах)
Дэлгэрэнгүйг `docs/CHARACTER_RTM.md`-ээс үзнэ үү. Товчхондоо:
- үс бол хуйхны бүрхүүл: ирмэг нь шүдлэг, ширхэг/hair card байхгүй;
- хөмсөг, уруулын өнгө vertex-mask-аар хийгдсэн тул бүдэг, тодорхой бус. Арьсны UV текстур хараахан байхгүй;
- хувцас fitting proxy дээр суурилсан энгийн хэлбэр: оёдол, зах, ханцуйны нарийн хийц байхгүй;
- viseme/lip-sync shape key болон нүд анивчих key байхгүй (`jaw` яс байгаа);
- LOD, KTX2 текстур, Three.js-д холбох ажил хийгдээгүй.
