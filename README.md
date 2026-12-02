# L’AMOUR — Хайрын Дурсамжийн Музей

## Ажиллуулах

Node.js 22.13 буюу түүнээс хойших хувилбарт төслийн хавтсаас ажиллуулна.

```sh
npm install
npm run dev
```

Хөтчөөр http://localhost:3000 хаягийг нээнэ. Нүүр хуудсанд багцын харьцуулалт, асуулт хариулт, утас болон компьютерын харагдац бий. Багц бүрийн жишээ жинхэнэ музейг нээнэ. Демо цонхыг хаахад түүний iframe бүрэн сална.

## Загварууд

| Загвар | Эх файл | Демо |
| --- | --- | --- |
| 1D · 4,900₮ | l_amour_1d.html | /templates/1d.html?demo=1 |
| 2D · 9,900₮ | LAMOUR-2D-ShineJil.html | /templates/2d.html?demo=1 |
| 3D · 14,900₮ | LAMOUR-3D-ShineJil-v2.html | /templates/3d.html?demo=1 |

Үнэ зөвхөн төлбөрийн алхамд (QPayCheckout) харагдана. Нүүр хуудсанд үнэ бичихгүй.

Анхны нүүр хуудас `reference/l_amour.html` дотор бий. `public/landing.html` нь түүнээс холбосон хувилбар. Бүх загвар `public/templates` дотор байрлана.

## Өгөгдөл холбох

Studio нь iframe-ийг `/templates/2d.html?preview=1` гэх мэт хаягаар нээнэ. Ижил origin бүхий iframe-ээс `{type:"lamour-ready",tier:"2d"}` ирэхэд event.source-ийг iframe.contentWindow-той тулгаж, `iframe.contentWindow.postMessage({type:"lamour-data",data:draft},location.origin)` гэж илгээнэ. Өөрчлөлт бүрд бүтэн v2 өгөгдлийг илгээнэ. Талбаруудыг `src/lib/schema.ts` тодорхойлно. Хоосон жаазанд mediaType нь null, mediaUrl нь хоосон мөр эсвэл null байна. Гадаад медиа сервер нь 2D Canvas болон 3D текстурт зориулж сайтын origin-д CORS унших эрх өгөх ёстой.

`?slug=bat-saraa` горим нь `GET /api/museum?slug=bat-saraa` хүсэлтэд шууд v2 JSON хүлээнэ. Хариу буруу эсвэл олдохгүй үед алдааг харуулна. Энгийн дан HTML горимд IndexedDB болон хавсаргасан lamour-data ажиллана. Демо болон хүлээн авагчийн музей нь төхөөрөмжийн нооргийг уншихгүй.

## Төлбөр ба webhook

Орчны хувьсагчдыг `.env.example`-ээс хуулж `.env.local`-д бөглөнө. Wire.mn самбарт webhook URL-ыг `https://<домэйн>/api/webhooks/wire` гэж бүртгээд, гарсан `whsec_…` нууцыг `WIRE_WEBHOOK_SECRET`-д хийнэ. Хүсэлт бүрийн `WirePayment-Signature` (HMAC-SHA256, 5 минутын хүлцэл) шалгагдана; нууцгүй бол webhook 503 буцаана.

Төлбөрийн урсгал: худалдан авалт бүрд эхлээд сан дотор төлбөрийн оролдлого (`begin_payment_attempt`) бичигдэж, түүний ID нь Wire-ийн `Idempotency-Key` ба `metadata.invoice_id` болно. Давхар товшилт, refresh, timeout бүгд нэг Wire төлбөр рүү очно. Төлбөрийг зөвхөн сервер Wire-ээс өөрөө татаж (дүн, валют, нэхэмжлэх шалгаад) `confirm_payment()` нэг транзакцаар баталгаажуулна. Симуляц production-д байхгүй. Алдагдсан төлбөрийг `node --env-file=<нууц> scripts/reconcile-pending.mjs https://<сайт>` олж баталгаажуулна.

## Сан ба шалгалт

Шинэ Supabase төслийн SQL Editor-т `supabase/schema.sql`, дараа нь `supabase/migrations/003_payment_attempts.sql`, `004_confirm_attach_race.sql`-ийг дарааллаар нь нэг удаа ажиллуулна. JSON сангаас шилжүүлэхдээ `node scripts/migrate-json-to-postgres.mjs <db.json>` (dry run), дараа нь `--out <хавтас>` нэмж `migrate.sql`, `rollback.sql` үүсгэнэ. Production нь Supabase-гүй бол `LAMOUR_STORAGE=json` тохируулаагүй тохиолдолд өгөгдөл үйлчлэхээс татгалзана. Төлбөр баталгаажуулалт ба сунгалт `confirm_payment()` функцээр нэг транзакцид явна. Ноорог, нэхэмжлэл, нийтэлсэн хувилбар тусдаа хадгалагдана. Төлбөр баталгаажсан ижил багцын нэхэмжлэлээр л бэлгийг нийтэлнэ.

```sh
npm test
LAMOUR_TEST_URL=http://localhost:3000 npm test   # concurrency шалгалт, ажиллаж буй сервер дээр
npm run typecheck
npm run build
```

`npm run assets` нь сүлжээтэй үед Three.js r128, PeerJS 1.5.4 болон лицензүүдийг татаж, хэшийг шалгаад local замтай холбоно. Build үед CDN нөөц зам ашиглах боломжтой. Анхны хөгжмийн бичлэгүүд сүлжээнээс тоглох бөгөөд холболтгүй үед загварын доторх төгөлдөр хуурын аялгуу ашиглагдана.

## Одоогийн байдал

Студи (/create), нийтлэх API, хүлээн авагчийн хуудас (/s/<slug>), QPay төлбөр, QR карт бүгд холбогдсон, Railway дээр ажиллаж байна. Production нь Supabase биш, Railway-ийн volume (`LAMOUR_DATA_DIR=/data`) дээрх `db.json` болон `uploads/`-ийг ашиглана. Медиа хадгалалт, хандалт, цэвэрлэгээ, R2 руу шилжүүлэлт: [docs/MEDIA.md](docs/MEDIA.md).

- Музей нийтлэгдсэнээс хойш 30 хоног нээлттэй (`src/lib/site.ts` → `STORAGE_DAYS`). Хугацаа дууссан музей болон түүний зураг, бичлэг хаагдана.
- Файл оруулахад музейн ID, засварлах токен шаардана. Музей тус бүрт 60 файл, IP тус бүрт өдөрт 200 файл. Диск 50MB-аас бага сул зайтай бол хүлээж авахгүй (Railway volume одоогоор 500MB).
- Нөхцөл, нууцлал, буцаалтын журам: /terms.
- Сунгалт: /renew/<slug> — 30 хоног, анхны үнийн тал (`RENEW_PRICES_MNT`). Хаагдахаас 5 хоногийн өмнө музей дотор сануулга гарна.
- Админ: /admin. Railway дээр `ADMIN_KEY` (12+ тэмдэгт) тохируулна. Музей, төлбөр, гацсан нэхэмжлэх, алдаа, нөөц хуулбар харагдана.
- Нөөц: `db.json` өдөр бүр `.lamour-data/backups/`-д хуулагдаж, 14 хоног хадгалагдана (ижил диск). Дискний эвдрэлээс хамгаалахын тулд Railway volume backup-ыг асааж, админаас долоо хоног тутам татаж авна.
- Хяналт: `GET /api/health` → 200/503. UptimeRobot зэрэг үйлчилгээнд холбоно.
