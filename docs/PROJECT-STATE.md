# L'AMOUR — төслийн төлөв (2026-12-01)

Нэг сесс, нэг зохицуулагч. Шинэ ажлыг эзэмшигчийн зөвшөөрлөөр л эхлүүлнэ.

## Байнгын шаардлага
- Зөвхөн `development` салбар дээр ажиллана. `master`, production, Railway, хэрэглэгчийн өгөгдөлд хүрэхгүй. Production-д migration ажиллуулахгүй.
- Нууц түлхүүрийг хэвлэхгүй, commit хийхгүй. Төлбөртэй үйлчилгээ ашиглахгүй.
- Үнэ: 1D 4,900₮, 2D 9,900₮, 3D 14,900₮. Хүчинтэй хугацаа 90 хоног. Сунгалт: 2,500₮ / 4,900₮ / 7,500₮ (+90 хоног). Хаагдсанаас хойш 7 хоногт сунгаагүй бол зураг, бичлэг устана.
- 1D/2D-д зөвхөн одоогийн функцүүдийн чанарыг сайжруулна. Voice, бичлэг, ресторан, Portrait Date, mini-game нэмэхгүй.
- 3D: first-person камер, cinematic хос. Нийтлэгдсэн бэлэгт засварлах UI байхгүй.
- Нээлт: 12/6. Маркетингийн төсөв 0₮. Холбоо барих: Instagram @lamour.mn.

## `development` (origin, `d44586c`) — дууссан
Үүнд багтсан ажил:
- Phase 3–6: R2 медиа, аюулгүй байдал, архитектур, backend.
- Нээлтийн баримтууд (`LAUNCH`, `CONTENT-30`, `DEPLOY`, `PERF-3D`, `GLB-CONTRACT`).
- SEO, favicon.
- DB байхгүй үед харуулах ээлтэй хуудас.
- CSP: WASM зөвхөн 3D template-д.
- Slug давхцлын засвар.
- Studio-ийн 5 засвар.

Тест: typecheck, build OK. Холбогдох тестийн багцууд бүгд pass, fail 0. Staging/R2 тестүүдийг энэ удаа алгассан.

## Салбарууд — дутуу, development-д нийлүүлэхгүй
| Салбар | Хаана | Төлөв |
|---|---|---|
| `feature/character-creator` | `../lamour-chars` | Avatar config, appearance lock (migration 008), 3D-ийн хурдан засварууд, engine merge. WIP commit хийсэн. **Дутуу:** камерын state machine, SDF avatar cache, hashed Three.js |
| `engine/integration` | `../lamour-engine` | MakeHuman bone map. Room 00-ийн WIP commit хийсэн |
| `engine/core`, `engine/assets`, `engine/activities` | `.claude/worktrees/agent-a*` | Character салбарт аль хэдийн нийлсэн |
| `claude/animation-cd58db` | `.claude/worktrees/animation-cd58db` | Анимацын эх файл, `walk.glb`, retarget (WIP commit). Character салбарт нийлээгүй |
| `fix/qa-1d2d` | `.claude/worktrees/agent-adf6183cd5992f7dc` | **Давхардсан** studio засвар (WIP). `development`-д орсон засвартай давхцдаг. Ашиглахгүй, хадгалах зорилгоор л байлгана |
| `refactor/phase-5`, `perf-3d`, `deploy-ready`, `launch-v2`, `slug-fix`, `studio-fixes` | — | `development`-д аль хэдийн орсон |
| `art/` (untracked) | үндсэн хавтас | Blender-ийн master файлууд. Rotunda хэт харанхуй, master дахин build хийх үед унасан. Commit хийгдээгүй, хөндөөгүй |

## Файлын эзэмшил
- 3D template болон character файлууд → Character Creator сесс.
- Engine, анимаци → Game Engine сесс.
- Blender (`art/`) → Blender сесс.
- Studio, backend, CSP, docs → энэ сесс.

## Дутуу (12/6 хүртэл)
1. Production: migration 005→006→007 ажиллуулах, backfill хийх, R2 CORS тохируулах, env хувьсагчид (`DEPLOY.md`). **Эзэмшигчийн зөвшөөрөл шаардлагатай.**
2. Studio: slug давхцсан үед санал болгосон slug-ийг харуулах UI. Сервер одоо 409 буцааж, хувилбар slug санал болгодог.
3. QA: Firefox/WebKit ажиллуулаагүй. Бодит iPhone Safari дээр шалгаагүй.
4. 3D-ийн шинэ функцууд дуусаагүй. Нээлтэд одоогийн 3D-г ашиглахыг зөвлөж байна.

## Тэмдэглэл
- Build хийх үед `sync-templates` ажиллаж template-үүдийг дахин бичдэг тул Windows дээр зөвхөн мөрийн төгсгөлийн (CRLF/LF) ялгаа гарна.
- `.claude/worktrees/agent-a1b51ea64cc0161c9` (perf-3d) нь цэвэр төлөвтэй ч файлын түгжээнээс болж устаагүй.
