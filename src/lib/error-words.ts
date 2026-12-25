/*
 * An error of the server in the owner's own words: where it happened, what the visitor saw, why, and what
 * to do about it. Read by the Telegram messages and the list on /admin. The technical line is kept beside
 * the words, for whoever repairs it.
 */
import type { Bond, Tier } from "./schema";

/** What is known of the moment, and nothing about the person: no name, address, link or token. */
export interface ErrorAbout {
  /** first part of the page's address: "/try", "/create" */
  page?: string;
  tier?: Tier;
  bond?: Bond;
  /** the action asked of the payment route */
  doing?: string;
}

/** red: visitors are stopped; orange: something they asked for did not happen; yellow: visitors notice nothing */
export type Weight = "red" | "orange" | "yellow";
export interface ErrorWords { weight: Weight; title: string; place: string; effect: string; cause: string; todo: string }

const PAGES: Record<string, string> = {
  "/": "Нүүр хуудас",
  "/try": "Үнэгүй туршиж хийх хуудас",
  "/demo": "Хийсэн бэлгээ үнэгүй үзэх хуудас",
  "/create": "Студи (бэлэг хийх, төлөх хуудас)",
  "/s": "Бэлэг хүлээн авагчийн нээдэг хуудас",
  "/renew": "Хугацаа сунгах хуудас",
  "/naiz": "Найзуудын өрөө",
  "/admin": "Админ хуудас",
};
const TIERS: Record<Tier, string> = { "1d": "1D Цомог", "2d": "2D Музей", "3d": "3D Ордон" };

/** The page a request came from, as one of the names above. The rest of the address can hold a gift's link, so it is dropped. */
export function pageOf(req: Request): string | undefined {
  try {
    return knownPage(new URL(req.headers.get("referer") || "").pathname);
  } catch {
    return undefined;
  }
}
export function knownPage(pathname: string): string | undefined {
  const first = `/${pathname.split("/")[1] ?? ""}`;
  return Object.hasOwn(PAGES, first) ? first : undefined;
}

type Place = Pick<ErrorWords, "weight" | "title" | "place" | "effect">;
const place = (weight: Weight, title: string, where: string, effect: string): Place => ({ weight, title, place: where, effect });

// the names the code gives to logError
const PLACES: Record<string, Place> = {
  "Museum API POST error": place("red", "Бэлэг хадгалагдсангүй", "Бэлэг хадгалах үед", "Бэлэг хийж байсан хүнд «Хадгалахад алдаа гарлаа» гэж гарсан. Хадгалагдаагүй бэлгийг үзэх, төлөх боломжгүй."),
  "Museum API GET error": place("red", "Бэлэг нээгдсэнгүй", "Хийсэн бэлгээ эргэж нээх эсвэл холбоосын нэр шалгах үед", "Хүн бэлгээ нээх гэхэд алдаа гарсан."),
  "Owner cookie not set": place("orange", "Эзэнд нь зураг харагдахгүй байж магадгүй", "Бэлэг хадгалсны дараа", "Бэлэг хадгалагдсан, гэхдээ эзэн нь үзэхэд зураг нь гарахгүй байж болно."),
  "QPay / Wire API error": place("red", "Төлбөрийн алдаа", "Төлбөрийн хэсэг", "Төлбөр төлөх гэж байсан хүнд алдаа гарсан."),
  "Return-page payment verification failed": place("red", "Төлбөр баталгаажсангүй", "Банкнаас буцаж ирэх үед", "Хүн мөнгөө төлсөн байж магадгүй, гэтэл бэлэг нь нээгдээгүй байна."),
  "Wire webhook error": place("red", "Төлбөр баталгаажсангүй", "Банкнаас «төлөгдлөө» гэсэн мэдээ ирэх үед", "Хүн мөнгөө төлсөн байж магадгүй, гэтэл бэлэг нь нээгдээгүй байна."),
  "Wire webhook refused": place("red", "Банкны мэдээг хүлээж авахгүй байна", "Банкнаас «төлөгдлөө» гэсэн мэдээ ирэх үед", "Төлсөн хүний бэлэг өөрөө нээгдэхгүй, удаж магадгүй."),
  "Upload refused": place("red", "Зураг хүлээж авахгүй байна", "Зураг, бичлэг, дуу оруулах үед", "Хүн зургаа оруулж чадахгүй байна."),
  "Upload route error": place("red", "Зураг орсонгүй", "Зураг, бичлэг, дуу оруулах үед", "Хүний оруулсан зураг, бичлэг эсвэл дуу хадгалагдаагүй."),
  "Upload presign error": place("red", "Зураг орсонгүй", "Зураг, бичлэг, дуу оруулж эхлэх үед", "Хүний зураг, бичлэг эсвэл дуу орж эхлээгүй."),
  "Upload confirm error": place("red", "Зураг орсонгүй", "Оруулсан зураг, бичлэг, дууг шалгах үед", "Хүний оруулсан зураг, бичлэг эсвэл дуу бэлэгт нь нэмэгдээгүй."),
  "Media route error": place("red", "Зураг харагдсангүй", "Бэлэг доторх зураг, бичлэг, дуу нээх үед", "Бэлэг үзэж байсан хүнд нэг зураг, бичлэг эсвэл дуу гараагүй."),
  "Friends' room, looking for its gift": place("yellow", "Найзуудын өрөө бэлгээ олсонгүй", "3D найзуудын өрөө нээх үед", "Хүмүүс өрөөндөө орж чадна. Зөвхөн хэний ордон болохыг таниагүй."),
  "Feedback failed": place("orange", "Санал хүсэлт илгээгдсэнгүй", "Санал хүсэлтийн цонх", "Хүний бичсэн санал танд ирээгүй. Түүнд «Дахиад оролдоорой» гэж гарсан."),
  "Health check failed": place("red", "Сайт бүрэн ажиллахгүй байж магадгүй", "Сайт өөрийгөө шалгах үед", "Сан, тохиргоо эсвэл дискний аль нэг нь болохгүй байна."),
  "Gmail Script send error": place("orange", "Имэйл илгээгдсэнгүй", "Имэйл илгээх үед", "Хүнд очих ёстой имэйл очоогүй. Бэлэг, төлбөрт нь нөлөөлөхгүй."),
  "Gmail SMTP send error": place("orange", "Имэйл илгээгдсэнгүй", "Имэйл илгээх үед", "Хүнд очих ёстой имэйл очоогүй. Бэлэг, төлбөрт нь нөлөөлөхгүй."),
  "Media cleanup error": place("yellow", "Хуучин зургийн цэвэрлэгээ болсонгүй", "Админ хуудас", "Хэрэглэгчид мэдэгдэхгүй."),
  "Daily media cleanup error": place("yellow", "Хуучин зургийн цэвэрлэгээ болсонгүй", "Өдөр тутмын цэвэрлэгээ", "Хэрэглэгчид мэдэгдэхгүй. Маргааш өөрөө дахин оролдоно."),
  "Daily backup failed": place("yellow", "Нөөц хуулбар хийгдсэнгүй", "Өдөр тутмын нөөц хуулбар", "Хэрэглэгчид мэдэгдэхгүй."),
  "Shared rate limit unavailable": place("yellow", "Хамгаалалтын тоолуур түр ажилласангүй", "Хэт олон хүсэлтээс хамгаалдаг хэсэг", "Хэрэглэгчид мэдэгдэхгүй. Нөөц тоолуур нь ажиллаж байгаа."),
  "Admin coupons GET error": place("orange", "Купоны жагсаалт нээгдсэнгүй", "Админ хуудасны купон", "Зөвхөн танд нөлөөлнө."),
  "Admin coupons POST error": place("orange", "Купон үүссэнгүй", "Админ хуудасны купон", "Зөвхөн танд нөлөөлнө."),
  "Admin coupons PATCH error": place("orange", "Купон өөрчлөгдсөнгүй", "Админ хуудасны купон", "Зөвхөн танд нөлөөлнө."),
  "Admin coupons DELETE error": place("orange", "Купон устсангүй", "Админ хуудасны купон", "Зөвхөн танд нөлөөлнө."),
};

const PAYING: Record<string, Place> = {
  validate_coupon: place("orange", "Купон шалгаж чадсангүй", "Купоны код оруулах үед", "Хүний оруулсан купон ажиллаагүй."),
  create_invoice: place("red", "Төлбөрийн QR үүссэнгүй", "«Төлөх» дарах үед", "Худалдаж авах гэж байсан хүн төлж чадаагүй."),
  create_upgrade: place("red", "3D болгох төлбөр үүссэнгүй", "Авсан бэлгээ 3D болгох үед", "Зөрүүгээ төлөх гэж байсан хүн төлж чадаагүй. Бэлэг нь хэвээрээ байгаа."),
  create_renewal: place("red", "Сунгах төлбөр үүссэнгүй", "Хугацаа сунгах үед", "Бэлгээ сунгах гэж байсан хүн төлж чадаагүй."),
  check_payment: place("red", "Төлбөр баталгаажсангүй", "Төлбөр орсон эсэхийг шалгах үед", "Хүн мөнгөө төлсөн байж магадгүй, гэтэл бэлэг нь нээгдээгүй байна."),
};

/** Where the money may already have been taken. */
const MONEY_MAY_BE_IN = new Set(["Return-page payment verification failed", "Wire webhook error", "Wire webhook refused"]);

const ASK_CLAUDE = "Энэ мэдэгдлийг Claude-д явуулаарай. Засах хүртэл давтагдана.";
const WAIT = "Ихэвчлэн өөрөө арилдаг. 10 минутын дараа дахин ирвэл Claude-д явуулаарай.";

/** The first that fits says why. */
const CAUSES: [RegExp, string, string][] = [
  [/violates check constraint|schema cache|(column|function|relation) .*does not exist/i, "Сайт шинэчлэгдсэн, гэхдээ өгөгдлийн сан нь шинэчлэгдээгүй үлдсэн байж магадгүй.", `Яаралтай. ${ASK_CLAUDE}`],
  [/less than 50MB|ENOSPC|no space left/i, "Серверийн диск дүүрсэн байна.", `Яаралтай. ${ASK_CLAUDE}`],
  [/is not set|configuration incomplete|тохируулагдаагүй|тохируулна уу|not_configured/i, "Railway дээрх нэг тохиргоо дутуу байна.", ASK_CLAUDE],
  [/Wire\.mn (401|403)/, "Төлбөрийн систем (Wire.mn) манай түлхүүрийг зөвшөөрөхгүй байна.", `Яаралтай. ${ASK_CLAUDE}`],
  [/Wire\.mn (unreachable|408|409|424|429|5\d\d)/, "Төлбөрийн систем (Wire.mn) хариу өгөхгүй байна. Манай сайтын алдаа биш байж магадгүй.", WAIT],
  [/Wire\.mn/, "Төлбөрийн систем (Wire.mn) хүсэлтийг хүлээж аваагүй.", ASK_CLAUDE],
  [/R2 .*(unreachable|429|5\d\d)|R2 upload failed$/, "Зураг хадгалдаг газар (Cloudflare) хариу өгөхгүй байна.", WAIT],
  [/\bR2 /, "Зураг хадгалдаг газар (Cloudflare) хүсэлтийг хүлээж аваагүй.", ASK_CLAUDE],
  [/535|Username and Password not accepted/i, "Gmail-ийн нууц үг буруу эсвэл хүчингүй болсон.", ASK_CLAUDE],
  [/SMTP|Gmail|Apps Script/i, "Gmail имэйлийг явуулаагүй.", WAIT],
  [/Өгөгдлийн сангийн алдаа/, "Өгөгдлийн сан хүсэлтийг биелүүлээгүй, шалтгаанаа хэлээгүй.", ASK_CLAUDE],
  [/paused after a failure|fetch failed|timed? ?out|timeout|aborted|ECONN|ENOTFOUND|EAI_AGAIN|socket|network|connection|HTTP 5\d\d|\b50[234]\b/i, "Сервер өөр үйлчилгээтэй (өгөгдлийн сан, зургийн хадгалалт) түр холбогдож чадаагүй.", WAIT],
];

/** `where` and `msg` as logError received them. */
export function errorWords(where: string, msg: string, about: ErrorAbout = {}): ErrorWords {
  const name = where.replace(/:\s*$/, "");
  const at: Place = (name === "QPay / Wire API error" && about.doing && Object.hasOwn(PAYING, about.doing) && PAYING[about.doing])
    || (Object.hasOwn(PLACES, name) && PLACES[name])
    || (name === "Page failed" && about.page === "/s"
      ? place("red", "Бэлгийн хуудас нээгдсэнгүй", "Бэлгийн холбоос нээх үед", "Бэлгээ нээсэн хүнд «Нээгдсэнгүй» гэж гарсан. Зураг, захидал нь байрандаа байгаа.")
      : place("red", name === "Page failed" ? "Хуудас нээгдсэнгүй" : "Сайтад алдаа гарлаа", name === "Page failed" ? "Хуудас нээх үед" : "Аль хэсэг нь тодорхойгүй", "Хуудас нээсэн хүнд алдаа харагдсан байж магадгүй."));

  const known = CAUSES.find(([re]) => re.test(msg));
  let cause = known?.[1] ?? "Урьд тааралдаагүй алдаа.";
  let todo = known?.[2] ?? ASK_CLAUDE;
  let weight = at.weight;
  // a refusal is written in our own words already: the rules said no, nothing is broken
  const ours = !known && /[а-яөүё]{3}/i.test(msg);
  if (ours) { cause = msg.slice(0, 200); todo = "Сайт эвдрээгүй, дүрмээрээ татгалзсан. Олон удаа ирвэл Claude-д явуулаарай."; }

  if (MONEY_MAY_BE_IN.has(name) || about.doing === "check_payment") {
    todo = `Админ хуудасны «Музей & Захиалга» хэсгээс төлөөгүй орхисон захиалга байгаа эсэхийг шалгаарай. ${ours ? "Байвал Claude-д явуулаарай." : todo}`;
  } else if (ours && weight === "red") weight = "yellow";

  const page = about.page && Object.hasOwn(PAGES, about.page) ? PAGES[about.page] : "";
  const details = [page, about.tier && TIERS[about.tier], about.bond === "friends" ? "Найзууд" : about.bond === "couple" ? "Хосууд" : ""].filter(Boolean);
  return { ...at, weight, place: [at.place, ...details].join(" · "), cause, todo };
}
