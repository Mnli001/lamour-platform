# L’AMOUR 3D — Background Music System Fix Тайлан

Огноо: 2026-12-21  
Салбар: `codex/lamour-3d-v2`  
Төсөл: `/Users/mmmmiii/code/lamour-platform`

## 1. Бодит шалтгаан

Phase 1 аудитын үр дүнд дараах 6 бодит шалтгаан илэрсэн:

1. **`ytMusic` ганц талбарын мөргөлдөөн (Studio → DB → 3D)**:
   - `StudioEditor.tsx` дээр MP3 upload хийхэд `draft.ytMusic` талбар руу дарж бичдэг байсан тул хэрэглэгчийн өмнөх YouTube линк устаж, `steps.tsx` дээр YouTube оруулах хэсэг нуугддаг байсан.
   - `3d.html` дотор `boot()` зөвхөн `data.ytMusic`-ийг шалгаж, YouTube линк байвал Jukebox-ын `#jb-yt-in` руу хийгээд орхидог (YouTube-ийг нууцаар autoplay хийхийг бодлогын хувьд зогсоосон тул хэрэглэгчийн YouTube дуу арын хөгжим болж автоматаар тоглохгүй байсан).
2. **Postgres JSONB түлхүүрийн хатуу шалгалт**:
   - `supabase/migrations/014_yt_music.sql` доторх `valid_museum_config` функц зөвшөөрөгдсөн түлхүүрийн жагсаалт (`doc - array[...] = '{}'::jsonb`) шалгадаг тул `bgMusic` болон `bgMusicName` шинэ талбарыг хадгалахад `015_bg_music.sql` миграци зайлшгүй шаардлагатай байсан.
3. **Multiplayer синхрончлолын алдаанууд (`3d.html` `EntranceSong`)**:
   - `if (Math.abs(at - performance.now()) < 5000) this.schedule(at);` нөхцөл нь 5 секундээс хойш орж ирсэн (late joiner) эсвэл reconnect хийсэн зочны `bg-start` мессежийг чимээгүй хаядаг байсан.
   - Drift шалгалт 2500ms тутамд 250ms босготой хийгддэг (`> 100ms`), `playbackRate` зөөлөн тохируулга болон host-оос тогтмол `bg-sync` илгээлт байгаагүй.
   - `prepare(url)` давтан дуудагдахад өмнөх `<audio>` instance-ийг цэвэрлэхгүйгээр шинээр үүсгэдэг байсан.
4. **Давхар хөгжим ба Audio Mixing дутуу**:
   - `enterMuseum()` дээр `setSound(true)` нь `EntranceSong.enter()`-ээс өмнө `Music.setOn(true)` дууддаг байсан тул MP3 ачаалж эсвэл MP handshake хүлээж байх зуур суурилуулсан төгөлдөр хуур/Шопен давхар эхлэх эрсдэлтэй байсан.
   - `Film.quietMusic`, `StoryGuide.duckBGM`, `letter-voice` болон `Phase12.updateVoiceVideoDucking` бүгд зөвхөн `Music.el`-ийг намсгадаг байсан ба `EntranceSong.el`-ийг намсгадаггүй байсан.
   - Settings цонхонд (`#set-modal`) дууны түвшин тохируулах slider болон mute товч байгаагүй.
5. **iPhone Safari / Android Chrome болон Background→Foreground цоорхой**:
   - `el.play()` Promise татгалзагдсан үед `this.retry = true` болгоод чимээгүй орхидог, хэрэглэгчид харагдах жижиг audio unlock товч (`#bgm-unlock-btn`) байгаагүй.
   - `visibilitychange` (background-аас буцаж орох) үед `EntranceSong`-ийг одоогийн синхрон хугацаанаас үргэлжлүүлэх логикгүй, `pagehide` үед `EntranceSong.el.pause()` дуудагддаггүй байсан.

## 2. Өөрчилсөн файлууд

| Файл | Өөрчлөлтийн агуулга |
|---|---|
| `supabase/migrations/015_bg_music.sql` *(шинэ)* | `valid_museum_config` функцэд `bgMusic` болон `bgMusicName` талбарыг нэмсэн (хуучин `ytMusic` бүрэн хэвээр). |
| `src/lib/museum-contract.mjs` | `bgMusic` (`/api/media/...(mp3\|m4a\|ogg\|wav)` + signed URL) болон `bgMusicName` (`<= 120` тэмдэгт) шалгалт нэмсэн. |
| `src/lib/schema.ts` | `MuseumData` интерфэйст `bgMusic?: string \| null`, `bgMusicName?: string \| null` нэмсэн. |
| `src/lib/db/core.ts` | `CONTRACT_KEYS` жагсаалтад `"bgMusic"`, `"bgMusicName"` нэмсэн. |
| `src/lib/media-guard.ts` | `mediaNamesIn()` функцэд `bgMusic` медиа өмчлөлийн шалгалт нэмсэн. |
| `src/app/api/museum/route.ts` | Музейн өгөгдөл буцаахдаа `m.bgMusic`-ийг `signMediaUrl()`-ээр гарын үсэг зурдаг болгосон. |
| `src/app/demo/[id]/page.tsx` | Demo хуудас дээр `m.bgMusic`-ийг `signMediaUrl()`-ээр гарын үсэг зурдаг болгосон. |
| `src/components/StudioEditor.tsx` | `uploadSong()` нь `.mp3/.m4a/.ogg/.wav` (`<= 10MB`) хүлээн авч `bgMusic` + `bgMusicName`-д хадгалдаг болсон; хадгалсан YouTube линкийг устгахгүй. |
| `src/components/studio/steps.tsx` | Studio → Та хоёр → Арын ая хэсгийг шинэчилсэн: MP3 үндсэн карт, upload progress bar (`%`), дууны нэр, үргэлжлэх хугацаа (`MM:SS`), урьдчилан сонсох `<audio controls>`, Солих/Устгах товч, хуучин `ytMusic` MP3 fallback, тусдаа YouTube линк талбар. |
| `public/templates/1d.html` | Дотоод `matchesMuseumContract` гэрээг шинэчилсэн. |
| `public/templates/2d.html` | Дотоод `matchesMuseumContract` гэрээг шинэчилсэн. |
| `public/templates/3d.html` | `EntranceSong` бүрэн шинэчлэлт (Phase 2, 4, 5, 6), `#bgm-unlock-btn` CSS/DOM, Settings volume/mute UI (`#set-vol`, `#set-mute`), MP `<100ms` sync + `bg-sync` + late-join/reconnect, олон эзэмшигчтэй 18% ducking, `visibilitychange`/`pagehide`, `boot()` эх үүсвэрийн салгалт. |
| `tests/bg-music.test.mjs` *(шинэ)* | Contract, Solo, MP `<100ms` sync, late-join/reconnect, Safari autoplay block/unlock, audio mixing/ducking, Studio болон 3D гэрлийн төсвийн автомат тестүүд (6 тест). |

## 3. Хэрэгжүүлсэн шийдэл

### Жинхэнэ Background Music (Phase 2)
- `boot()` нь `data.bgMusic` (эсвэл хуучин музейн `data.ytMusic` доторх `/api/media/...` MP3) файлыг тоглоом ачаалахтай зэрэгцэн `EntranceSong.prepare()`-ээр урьдчилан бэлдэнэ.
- `enterMuseum()` дарагдахад хэрэв арын ая бэлэн бол `Music.duck(true, 'entrance')` шууд дуудагдаж суурилуулсан хөгжмийг хаана, `EntranceSong.enter()` нь Cinematic Intro эхлэхтэй зэрэгцэн зөөлөн fade-in (550ms) хийж давтагдан (`loop = true`) тоглоно.
- Дэлгэц дээр ямар ч видео, iframe, popup гарахгүй; пянз тоглуулагч дээр очих шаардлагагүй; өрөө солих эсвэл Intro алгасахад тасрахгүй.
- YouTube линк нь зөвхөн Jukebox (`#jb-yt-in`) дотор хэрэглэгч өөрөө дарж үздэг тусдаа үйлдэл хэвээр үлдсэн.

### Studio UI ба Өгөгдлийн нийцтэй байдал (Phase 3)
- `bgMusic` болон `bgMusicName` талбаруудыг `ytMusic`-ээс бүрэн тусгаарласан.
- MP3 файл хуулахад хувийн явц (`songProgress%`) харагдаж, ачаалагдсаны дараа дууны нэр, үргэлжлэх хугацаа (`MM:SS`), урьдчилан сонсох тоглуулагч, **Солих**, **Устгах** товчууд харагдана.
- Хуучин музейд `ytMusic` дотор хадгалагдсан MP3 байвал Studio болон 3D загвар аль аль нь алдаагүй уншиж ажиллуулна; хадгалсан YouTube линк байвал MP3 нэмэх/устгахад огт хөндөгдөхгүй.

### Multiplayer синхрончлол (Phase 4)
- Хоёр төхөөрөмж аудиог урьдчилан ачаалж (`prepare`), өрөө үүсгэх/нэгдэх даралтаар `prime()` хийнэ.
- Ready handshake (`bg-ready` → `bg-start`) ашиглан нэгдсэн эхлэх цаг (`start = now + 700ms`) тохируулна.
- 5 секундийн хязгаарлалтыг авч хаяснаар хоцорч орсон эсвэл reconnect хийсэн хэрэглэгч `((now - start) / 1000) % duration` одоогийн яг тоглож буй хугацаанаас үргэлжлүүлнэ (эхнээсээ `0:00` дахин эхлэхгүй).
- Host 4 секунд тутамд `bg-sync` илгээж, 850ms тутамд circular loop-aware `syncDrift()` ажиллана: `45–220ms` зөрүүнд `playbackRate` (`0.96–1.04`) зөөлөн тохируулга, `> 220ms` зөрүүнд шууд seek хийнэ.
- Нэг хэрэглэгчийн mute (`setMuted`) зөвхөн локал `el.muted`-д үйлчилнэ, нөгөө peer рүү дамжуулахгүй.

### iPhone Safari / Android Chrome (Phase 5)
- `playsInline = true`, анхны даралтаар `Audio.ctx.resume()` + `EntranceSong.prime()` ажиллана.
- `el.play()` Promise татгалзагдсан үед л дэлгэцийн дээд хэсэгт жижиг `#bgm-unlock-btn` ("🎵 Арын ая асаах") гарч ирэх ба дарахад эсвэл дараагийн хэрэглэгчийн хүрэлтэд автоматаар алга болж тоглоно.
- `visibilitychange` үед background-аас буцаж ороход `EntranceSong.onResumeVisible()` аудио контекстийг сэргээж одоогийн синхрон хугацаанаас үргэлжлүүлнэ; `pagehide` үед цэвэр зогсооно.

### Audio Mixing & Settings (Phase 6)
- `EntranceSong.setDuck(on, who, 0.18)` нь `duckOwners` (`voice`, `media`, `story`, `film`) Map ашиглан видео, дуу хоолой, StoryGuide, Film тоглоход арын аяыг 18% (15–20% мужид) хүртэл зөөлөн намсгаж (380ms), бүх эх үүсвэр дуусахад 100% руу зөөлөн сэргээнэ (680ms).
- Орчны SFX (алхалт, салхи, ус) `Audio` сувгаар хэвийн үргэлжилнэ.
- Settings цонхонд (`#set-modal`) **Хөгжим & Дууны түвшин** slider (`#set-vol`, `localStorage`-д хадгалагдана) болон **Асаалттай/Хаалттай** (`#set-mute`) товч нэмэгдсэн.

## 4. Автомат тестийн үр дүн

Бүх шалгалтыг локал Node.js (`node --test`), TypeScript (`npx tsc --noEmit`), `vm.Script` болон embedded Postgres (`PGlite`) орчинд ажиллуулсан:

| Шалгалт | Үр дүн | Тайлбар |
|---|---|---|
| `npx tsc --noEmit` | **PASS** | 0 алдаа |
| `1d.html`, `2d.html`, `3d.html` inline JS `vm.Script` parse | **PASS** | 3/3 загвар синтакс цэвэр |
| `tests/bg-music.test.mjs` | **6/6 PASS** | Contract, Solo, MP `<100ms` sync, late-join/reconnect, Safari block/unlock, ducking, Studio & 3D wiring |
| `tests/template-contract.test.mjs` | **11/11 PASS** | 1D/2D/3D гэрээ бүрэн нийцтэй |
| `tests/3d-story.test.mjs` | **41/41 PASS** | 3D регрессгүй |
| `tests/database.test.mjs` | **18/18 PASS** | `015_bg_music.sql` орсон PGlite миграци бүрэн PASS |
| `tests/avatar.test.mjs`, `coupons.test.mjs`, `csp.test.mjs`, `security.test.mjs`, `studio-logic.test.mjs`, `slug.test.mjs`, `site.test.mjs`, `merge-pack.test.mjs`, `engine-core/loop/net/assets/activities/animation.test.mjs`, `audit-v3-status.test.mjs`, `sigv4.test.mjs`, `test-price.test.mjs` | **PASS** | Бүгд 0 алдаа |
| `PointLight` + `SpotLight` нийт тоо (`3d.html`) | **13 <= 16 (PASS)** | Гэрлийн төсөв эвдэгдээгүй |
| `git diff --check` | **PASS** | Whitespace/merge тэмдэгтгүй |
| `tests/media.test.mjs` (2 R2 socket тест) & `tests/payments.test.mjs` | **BLOCKED (Sandbox `listen EPERM`)** | Sandbox орчин localhost порт сонсохыг хориглодог тул ажиллаагүй (non-socket 8/8 media тест PASS) |
| `tests/engine-integration.test.mjs` (1 тест) | **PRE-EXISTING FAIL** | Өмнөх коммит дээр `boot()` дотор `EntranceSong.prepare` нэмэгдсэнээс хойш хуучирсан regex шалгалт (`if (ENGINE_MODE)...\n try { await Promise.race`) — энэ засвартай холбоогүй |

## 5. Browser тестийн үр дүн

- **Төлөв: `NOT RUN`**
- Шалтгаан: Агент ажиллаж буй sandbox орчин нь Chrome/Safari браузер процессыг шууд эхлүүлэхийг зөвшөөрдөггүй (`spawn EPERM`). Иймд бодит браузер дээрх аливаа шалгалтыг PASS гэж тэмдэглээгүй болно.

## 6. Multiplayer sync хэмжилт

- **VM симуляцийн хэмжилт (`tests/bg-music.test.mjs`)**:
  - Симуляцийн нөхцөл: Host ба Guest хооронд `180ms` цагийн зөрүү (`MP.off = 180`), `RTT = 40ms`, дууны урт `200s`.
  - Нэгдсэн эхлэл (`bg-ready` → `bg-start`): хоёр талын эхлэх зөрүү **`< 50ms` (`0ms` симуляцид)**.
  - Зохиомлоор `+140ms` drift үүсгэхэд: `playbackRate` (`1.04×`) автоматаар ажиллаж, 4 мөчлөг (`3.6s`) дотор зөрүү **`< 100ms`** болж буурсан.
  - Хоцорч орсон зочин (`+42.5s` дараа): `0:00` руу буцалгүй шууд **`42.5s`** орчмоос (`< 100ms` зөрүүтэй) үргэлжлүүлсэн.
- **Бодит 2 төхөөрөмжийн сүлжээний хэмжилт**: **`NOT RUN`** (бодит хоёр төхөөрөмж дээр `EntranceSong.getSyncStats()` дуудаж баталгаажуулах шаардлагатай).

## 7. Үлдсэн асуудал ба анхаарах зүйлс

1. **Supabase миграци ажиллуулах**: Production эсвэл staging Supabase бааз дээр `supabase/migrations/015_bg_music.sql` файлыг ажиллуулсны дараа л `bgMusic` болон `bgMusicName` талбарууд Postgres-д хадгалагдана (хэрэв миграци хийгдээгүй бол `valid_museum_config` шинэ түлхүүрийг татгалзана).
2. **Pre-existing тест**: `tests/engine-integration.test.mjs` дахь `boot()` regex шалгалт нь `EntranceSong.prepare`-ийн өмнөх хувилбарт бичигдсэн тул тусад нь шинэчлэх боломжтой.
3. **Бодит төхөөрөмжийн баталгаажуулалт**: Доорх `NOT RUN` жагсаалтыг Chrome болон iPhone Safari дээр бодитоор шалгах шаардлагатай.

## 8. NOT RUN шалгалтууд (Phase 8 бодит браузер / төхөөрөмж)

Дараах 15 шалгалтыг бодит браузер болон гар утас дээр хийж баталгаажуулна (`npm run dev` эсвэл staging дээр):

1. **[NOT RUN]** Studio → Та хоёр → Арын ая дээр MP3 upload хийж progress bar, нэр, `MM:SS` хугацаа, урьдчилан сонсохыг шалгах.
2. **[NOT RUN]** Хадгалаад хуудсаа дахин нээхэд `bgMusic`, `bgMusicName` болон тусдаа хадгалсан YouTube линк хэвээр байгааг шалгах.
3. **[NOT RUN]** Publish хийсэн линкээр орох.
4. **[NOT RUN]** Solo mode дээр "Музейд орох" дарахад Intro-той зэрэгцэн MP3 шууд эхэлж, давтагдаж байгааг шалгах.
5. **[NOT RUN]** Multiplayer хоёр төхөөрөмж холбогдоход зэрэг эхэлж, консол дээр `EntranceSong.getSyncStats()`-ээр `< 100ms` зөрүүг хэмжих.
6. **[NOT RUN]** Intro skip хийхэд хөгжим дахин эхлэхгүй, тасрахгүй байгааг шалгах.
7. **[NOT RUN]** Өрөө хооронд шилжихэд хөгжим тасрахгүй байгааг шалгах.
8. **[NOT RUN]** Дурсамжийн видео үзэхэд арын хөгжим ~18% руу зөөлөн намсаж, дуусахад сэргэж байгааг шалгах.
9. **[NOT RUN]** Захидлын voice болон StoryGuide voice сонсоход ducking + restore ажиллаж байгааг шалгах.
10. **[NOT RUN]** HUD mute болон Settings (`#set-vol`, `#set-mute`) ажиллаж, MP үед нөгөө хүнд нөлөөлөхгүй байгааг шалгах.
11. **[NOT RUN]** Multiplayer reconnect хийхэд дуу `0:00`-ээс дахин эхлэхгүйгээр одоогийн хугацаанаас үргэлжлэхийг шалгах.
12. **[NOT RUN]** Утас Portrait / Landscape эргүүлэхэд хөгжим тасрахгүй байгааг шалгах.
13. **[NOT RUN]** iPhone Safari болон Android Chrome дээр анхны даралт, background→foreground буцалт, autoplay хориглогдсон үед `#bgm-unlock-btn` ажиллахыг шалгах.
14. **[NOT RUN]** Хэрэглэгчийн MP3 тоглож байхад суурилуулсан төгөлдөр хуур/Шопен давхар тоглохгүй байгааг чихээр шалгах.
15. **[NOT RUN]** Тоглоомд ороход автоматаар YouTube видео popup (`#jb-yt-wrap`) гарахгүй, зөвхөн Jukebox дээр гараар дарахад л нээгдэхийг шалгах.

## Нэмэлт локал шалгалт

- 76/76 Node тест тэнцсэн. TypeScript болон git diff --check алдаагүй.
- WebKit 956×440 touch горимд 3D загварыг туршилтын музей, MP3 болон YouTube линктэй нээв. Ороход аудио 1.792 секунд, intro алгассаны дараа 3.458 секунд болсон. Дуу хаагдаагүй, YouTube iframe 0. setDuck-ийг шууд дуудахад volume 0.8 → 0.144 → 0.8 болсон.
- WebKit нэг хуудсан дахь хоёр iframe дээр EntranceSong кодыг бодит MP3-тай, сүлжээний оронд шууд мессеж болон тооцсон цагийн зөрүүгээр туршив. Таван удаагийн currentTime зөрүү 79, 16, 0, 48, 0 мс. Анхны дуу гарах мөчийг хэмжээгүй.
- Studio upload → publish, бодит хоёр төхөөрөмжийн сүлжээ, reconnect, iPhone Safari, бодит voice/video үйл явдал болон production migration шалгагдаагүй.
