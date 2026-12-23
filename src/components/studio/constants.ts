import type { Frame, Look, Sculpture, Tier } from "@/lib/schema";

/* Studio content and choices. Text is shown to customers as written. */

export const DEFAULT_LOOK: Look = {
  skinHim: 2,
  skinHer: 1,
  hairHim: 0,
  hairHer: 1,
  dress: 0,
  suit: 0,
  eyeHim: 0,
  eyeHer: 0,
  browHim: 0,
  browHer: 0,
  hairStyleHim: 0,
  hairStyleHer: 0,
  lipHer: 0,
};

export type Swatch = { hex: string; label: string };

export const SKIN_SWATCHES: Swatch[] = [
  { hex: "#f4d6c2", label: "Цайвар шаазан" },
  { hex: "#ebbf9f", label: "Дулаан цайвар" },
  { hex: "#d9a27c", label: "Алтлаг бор" },
  { hex: "#b47a55", label: "Бор хүрэн" },
  { hex: "#8a5638", label: "Гүн бор" },
];

export const HAIR_SWATCHES: Swatch[] = [
  { hex: "#17110f", label: "Гүн хар" },
  { hex: "#3a2418", label: "Хар хүрэн" },
  { hex: "#6b4326", label: "Туулайн бор" },
  { hex: "#a8784a", label: "Алтлаг шаргал" },
  { hex: "#d9b57e", label: "Цайвар шаргал" },
];

export const EYE_SWATCHES: Swatch[] = [
  { hex: "#3d2213", label: "Гүн бор" },
  { hex: "#6d4528", label: "Зөгийн бал" },
  { hex: "#2a4f78", label: "Тэнгэрийн хөх" },
  { hex: "#28543d", label: "Маргад ногоон" },
  { hex: "#525a66", label: "Мөнгөлөг саарал" },
];

export const SUIT_SWATCHES: Swatch[] = [
  { hex: "#161a26", label: "Шөнийн хөх" },
  { hex: "#0b0b0e", label: "Сонгодог хар" },
  { hex: "#2d2f35", label: "Бал саарал" },
  { hex: "#1d2950", label: "Хааны хөх" },
  { hex: "#4a1020", label: "Дарсны хүрэн" },
  { hex: "#efe8dc", label: "Ясан цагаан" },
];

export const DRESS_SWATCHES: Swatch[] = [
  { hex: "#7d1530", label: "Бургунди" },
  { hex: "#b0102e", label: "Час улаан" },
  { hex: "#e8a3b4", label: "Цэцгэн ягаан" },
  { hex: "#e9cfa4", label: "Шампань алт" },
  { hex: "#f4eee4", label: "Сүйт бүсгүйн цагаан" },
  { hex: "#0f5c46", label: "Маргад ногоон" },
  { hex: "#1c2a4f", label: "Оддын хөх" },
  { hex: "#5b2a6e", label: "Нил ягаан" },
];

export const LIP_SWATCHES: Swatch[] = [
  { hex: "#c8536a", label: "Сонгодог сарнай" },
  { hex: "#9e1c36", label: "Рубин улаан" },
  { hex: "#d47f86", label: "Зөөлөн ягаан" },
  { hex: "#6d1c34", label: "Дарсны гүн" },
];

export const BROW_OPTIONS = ["Нуман", "Шулуун", "Өтгөн тод", "Өндөр нум"];
export const HAIR_STYLE_HIM = ["Хойш самнасан", "Хажуу хагалбар", "Богино цэвэр", "Долгионтой"];
export const HAIR_STYLE_HER = ["Урт долгион", "Шуусан үс", "Богино каре", "Шулуун урт"];

export const DEFAULT_SCULPT: Sculpture[] = [
  {
    title: "Анхны харц",
    sub: "Төв танхим",
    desc: "Чамайг анх хараад л дотор минь нэг л өөр болчихсон шүү.",
  },
  {
    title: "Бид хоёрын амлалт",
    sub: "Хайрын танхим",
    desc: "Ямар ч үед гараа тавихгүй, үргэлж хамт байна аа.",
  },
  {
    title: "Сарны доорх бүжиг",
    sub: "Сарны дэнж",
    desc: "Одтой шөнө хоёулхнаа эргэлдээд бүжиглэсэн тэр үдэш.",
  },
];

export const DEFAULT_LETTER =
  "Хайрт минь, чамтай учирснаас хойш миний өдөр бүр өөр өнгөтэй, илүү гоё болсон. Энэ жижигхэн музейд бид хоёрын хамгийн гоё дурсамжуудыг цуглууллаа. Үргэлж дэргэд минь байгаарай. Хайртай шүү.";

/** What an untouched studio draft says; shown to the buyer once more before publishing. */
export const STUDIO_START = "2024-01-01";

/** What a quick demo (/try) says until the couple fills it in; checked with the buyer before payment. */
export const DEMO_DEFAULTS = { him: "Анар", her: "Хүслэн", start: "2024-02-14" };

/** Half sentences to go on from; each is added after what is already written. */
export const LETTER_STARTS = [
  "Чамайг анх харсан өдөр би ",
  "Чамд нэг юм хэлж байгаагүй юм байна. ",
  "Чамд баярлалаа гэж хэлмээр байна. Яагаад гэвэл ",
  "Уучлаарай. Би ",
  "Цаашдаа чамтай хамт ",
];

/** Whole letters to look at and change; also only added, never put in place of someone's own words. */
export const LETTER_PRESETS = [
  {
    label: "Чин сэтгэлийн үг",
    text: "Хайрт минь, чамтай хамт байхаар энгийн өдөр ч гэсэн гоё санагддаг. Бид хоёрын хамтдаа бүтээсэн бүх дурсамжийг энд хадгаллаа. Миний дэргэд байдагт баярлалаа, үргэлж хамтдаа шүү. Хайртай.",
  },
  {
    label: "Ойн өдөр, талархал",
    text: "Хамтдаа өнгөрүүлсэн өдөр хоног бүр надад үнэхээр үнэ цэнэтэй. Инээж хөхөрсөн ч, жаахан маргалдсан ч гар гараасаа бариад даваад л гардаг даа. Чамдаа маш их баярлалаа, жилд жилд улам л хайрламаар санагддаг шүү.",
  },
  {
    label: "Хол байхдаа бичсэн",
    text: "Хоёр тийшээ хол байгаа ч гэсэн миний бодолд чи минь үргэлж дэргэд байдаг шүү. Санах болгондоо орж ирээд зургуудаа харж байгаарай гэж энэ музейг хийлээ. Удахгүй тэврэлдэх өдрийг л хүлээж байна даа.",
  },
  {
    label: "Хөгжилтэй, эрх",
    text: "Дэлхийн хамгийн хөөрхөн, хааяа жаахан зөрүүд, гэхдээ яалт ч үгүй миний хамгийн хайртай хүнд! Чи байхгүй бол миний амьдрал ямар уйтгартай байх байсан бол оо. Намайг үргэлж инээлгэдэгт баярлалаа, чамдаа бөөн хайртай шүү!",
  },
];

/** What an empty frame used to say, together with the title «Дурсамж #n»; kept for the same reason as the list below. */
export const DEFAULT_FRAME_DESC = "Бид хоёрын хамгийн гоё, дулаахан өдрүүдийн нэг.";

/**
 * Sentences the studio used to put under photos by itself. Nothing adds them any more; the list stays because gifts made
 * with them are still being opened, and feel.mjs (ownFrame) and the templates leave these words out.
 */
export const FINE_ART_PRESETS = [
  { title: "Анхны харц", desc: "Чамайг анх хараад л дотор минь нэг л өөр болчихсон шүү." },
  { title: "Нар жаргах үе", desc: "Шаргал нарны доор хоёулаа суугаад баахан юм ярьсан гоё орой." },
  { title: "Шөнийн алхаа", desc: "Шөнө орой болчихсон ч явах дургүй, цаг хэд болж байгааг ч мартчихсан." },
  { title: "Дулаахан тэврэлт", desc: "Ядарсан ч, гунигласан ч чиний тэвэрт орохоор л бүх юм зүгээр болчихдог." },
  { title: "Өглөөний кофе", desc: "Жирийн нэг өглөө ч чиний инээмсэглэлийг харахаар өдөржин гоё байдаг." },
  { title: "Төгөлдөр хуурын ая", desc: "Намуухан ая шиг зөөлөн, тайван, яг л бид хоёрын хайр шиг." },
  { title: "Цэцэг шиг үе", desc: "Амьдралд минь гэнэт орж ирээд бүхнийг өнгөтэй болгочихсон чамдаа." },
  { title: "Инээд алдсан өдөр", desc: "Нүд рүү чинь хараад л өөрийн мэдэлгүй инээчихдэг тэр мэдрэмж." },
  { title: "Гараа тавихгүй", desc: "Ямар ч үед гараас чинь чанга бариад хамт алхана аа." },
  { title: "Оддын доор", desc: "Тэр орой зөвхөн бид хоёр л байгаа юм шиг санагдсан." },
  { title: "Зүрхэнд үлдсэн агшин", desc: "Үгээр хэлэхийн аргагүй гоё дурсамжаа энд хадгаллаа." },
  { title: "Цаашдаа ч хамтдаа", desc: "Өдий хүртэл ийм гоё байсан юм чинь цаашдаа бүр ч гоё байна аа." },
];

export const TIER_CARDS: { id: Tier; kind: string; name: string; blurb: string; features: string[] }[] = [
  {
    id: "1d",
    kind: "1D",
    name: "Цомог",
    blurb: "Гүйлгэдэг 4 танхимтай дурсамжийн цомог.",
    features: [
      "12 зураг, богино бичлэгээ 4 танхимд байршуулж гүйлгэж үзнэ",
      "Гацуурын гэрэл асааж, цасан бөмбөлөг сэгсэрч, шинэ оны хундага тулгана",
      "Төгөлдөр хуур, гал, борооны чимээ сольж, дэнлүү ба салют хөөргөнө",
      "Хөтөчтэй аялал асааж, 3 «Хайрын эрх» купон болон захидлаа нээнэ",
      "Story постер хадгалж авна",
    ],
  },
  {
    id: "2d",
    kind: "2D",
    name: "Музей",
    blurb: "Хамт алхаж бүжиглэх үлгэрийн галерей.",
    features: [
      "2D галерей дотор дүрээ удирдаж чөлөөтэй алхана",
      "Хайрттайгаа нэг өрөөнд хамт орж уулзана",
      "Гараас нь хөтөлж, гарыг нь үнсэж, хамтдаа вальс бүжиглэнэ",
      "12 зураг/бичлэг, 3 уран баримлаа үзэж, хөтөчтэй аялал хийнэ",
      "Муур эсвэл гөлөг сонгож илээд, нуугдсан 7 одыг цуглуулна",
      "4 улирал сольж, дэнлүү хөөргөж, салют буудуулна",
      "Пянз тоглуулагчаас сонгодог ая, эсвэл та хоёрын дууг сонсоно",
      "Хайрын захидлаа нээж, дурсгалын зураг авна",
    ],
  },
  {
    id: "3d",
    kind: "3D",
    name: "Ордон",
    blurb: "Хоёр утаснаас зэрэг орж, хамт алхдаг 3D ордон.",
    features: [
      "3D ордон, цэцэрлэгт хүрээлэн, сарны дэнжээр чөлөөтэй алхана",
      "Хайрттайгаа хоёр утаснаас зэрэг орж, хамт алхаж, бие биедээ үг бичнэ",
      "Өөрсдийн царай, үс, хувцас, галбиртай 3D дүрээ бүтээнэ",
      "Даллах, зүрх хийх, гар үнсэх, өвдөг сөгдөх зэрэг поз, царайны хувирал хийнэ",
      "Жинхэнэ 3D төгөлдөр хуур дээр өөрөө дарж тоглоно",
      "YouTube-ээс дуртай дуугаа тавьж хамтдаа сонсоно",
      "Вальсын талбай дээр бүжиглэж, лаатай ширээнд болзоно",
      "Хоорондоо цасан бөмбөлөг шидэлцэж тоглоно",
      "Гацуурын гэрэл асааж, хүслийн дэнлүү хөөргөж, салют буудуулна",
      "Цаг агаар, орчны гэрэлтүүлгээ хүссэнээрээ солино",
      "12 зураг/бичлэг, 3 уран баримал, хамтын өдрийн хөшөөгөөр аялна",
      "Захидлын хайрцагт хүсэл үлдээж, лацтай захидлаа нээнэ",
      "Хүссэн өнцгөөсөө 3D селфи авч хадгална",
    ],
  },
];

/** Asked under a photo, a different one from photo to photo. Whatever stands under a photo is written by the couple. */
const PHOTO_QUESTIONS = ["Энэ хаана билээ?", "Энэ зургийг харахаар юу санаанд ордог вэ?", "Тэр өдөр юу болсон бэ?"];
export const photoQuestion = (index: number) => PHOTO_QUESTIONS[index % PHOTO_QUESTIONS.length];

export function createDefaultFrames(): Frame[] {
  return Array.from({ length: 12 }, () => ({
    title: "",
    date: "",
    desc: "",
    mediaType: null,
    mediaUrl: "",
  }));
}

export const MEDIA_ACCEPT = "image/*,video/*,.mov,.mp4,.webm,.m4v";
export type PreviewZoom = "body" | "face" | "museum";
export const STEP_COUNT = 5;

// 16px text on phones: iOS zooms the page into anything smaller
export const input = "field !rounded-[0.875rem] min-h-12 !py-2.5 text-base [color-scheme:dark]";
