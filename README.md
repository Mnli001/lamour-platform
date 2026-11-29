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

Анхны нүүр хуудас `reference/l_amour.html` дотор бий. `public/landing.html` нь түүнээс холбосон хувилбар. Бүх загвар `public/templates` дотор байрлана.

## Өгөгдөл холбох

Studio нь iframe-ийг `/templates/2d.html?preview=1` гэх мэт хаягаар нээнэ. Ижил origin бүхий iframe-ээс `{type:"lamour-ready",tier:"2d"}` ирэхэд event.source-ийг iframe.contentWindow-той тулгаж, `iframe.contentWindow.postMessage({type:"lamour-data",data:draft},location.origin)` гэж илгээнэ. Өөрчлөлт бүрд бүтэн v2 өгөгдлийг илгээнэ. Талбаруудыг `src/lib/schema.ts` тодорхойлно. Хоосон жаазанд mediaType нь null, mediaUrl нь хоосон мөр эсвэл null байна. Гадаад медиа сервер нь 2D Canvas болон 3D текстурт зориулж сайтын origin-д CORS унших эрх өгөх ёстой.

`?slug=bat-saraa` горим нь `GET /api/museum?slug=bat-saraa` хүсэлтэд шууд v2 JSON хүлээнэ. Хариу буруу эсвэл олдохгүй үед алдааг харуулна. Энгийн дан HTML горимд IndexedDB болон хавсаргасан lamour-data ажиллана. Демо болон хүлээн авагчийн музей нь төхөөрөмжийн нооргийг уншихгүй.

## Төлбөр ба webhook

Орчны хувьсагчдыг `.env.example`-ээс хуулж `.env.local`-д бөглөнө. Wire.mn самбарт webhook URL-ыг `https://<домэйн>/api/webhooks/wire?secret=<WIRE_WEBHOOK_SECRET>` гэж бүртгэнэ. Webhook-ийн агуулгад шууд итгэдэггүй: payment intent-ийг Wire.mn-ээс нууц түлхүүрээр дахин шалгаж, дүн нь багцын үнэтэй тэнцүү үед л нийтэлнэ. Төлбөрийн дараах буцах хуудас (`/s/<slug>?pi=…`) болон студийн 3 секунд тутмын шалгалт ч мөн ижил шалгалтаар явна. "Simulate Paid" товч зөвхөн хөгжүүлэлтийн горимд ажиллана.

## Сан ба шалгалт

Шинэ Supabase төслийн SQL Editor-т `supabase/schema.sql`-ийг нэг удаа ажиллуулна. Хуучин схемээр үүсгэсэн сантай бол `supabase/migrations/002_security_fixes.sql`-ийг нэг удаа ажиллуулна. Ноорог, нэхэмжлэл, нийтэлсэн хувилбар тусдаа хадгалагдана. Төлбөр баталгаажсан ижил багцын нэхэмжлэлээр л бэлгийг нийтэлнэ.

```sh
npm test
npm run typecheck
npm run build
```

`npm run assets` нь сүлжээтэй үед Three.js r128, PeerJS 1.5.4 болон лицензүүдийг татаж, хэшийг шалгаад local замтай холбоно. Build үед CDN нөөц зам ашиглах боломжтой. Анхны хөгжмийн бичлэгүүд сүлжээнээс тоглох бөгөөд холболтгүй үед загварын доторх төгөлдөр хуурын аялгуу ашиглагдана.

Энэ багц I–II үе шатыг хамарна. /create студи III үе шатанд, нийтлэх API, хүлээн авагчийн хуудас, QPay болон QR карт IV үе шатанд холбогдоно.
