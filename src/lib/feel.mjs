/* L'AMOUR — the moments every gift shares: the first touch, the sealed letter, the last light and the answer.
   No network and nothing to install. scripts/sync-templates.mjs copies this file into 1d/2d/3d.html right after the star
   names (without `import` and `export`), so every helper lives inside an exported function: no name here can meet a
   template's own. The template draws its palace and its rooms; the words, their order and the seconds are kept here. */
import { createStarNames, starLabel } from "./star-names.mjs";

/* iPhones on iOS 15.0–15.3 have no Array.at. */
if (![].at) Object.defineProperty(Array.prototype, "at", { configurable: true, writable: true, value(i) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; } });

/** Who gives and who receives. flipped is for gifts that were sent with the wrong giver.
 * @param {{ him?: string, her?: string, creatorRole?: string } | null | undefined} data
 * @returns {{ to: string, from: string, toRole: "him" | "her" }} a missing name is "" and never an invented one */
export function giftPeople(data, flipped = false) {
  const toRole = (data?.creatorRole === "her") !== Boolean(flipped) ? "him" : "her";
  const name = role => String(data?.[role] || "").trim();
  return { to: name(toRole), from: name(toRole === "him" ? "her" : "him"), toRole };
}

/** Two friends, not a couple. A gift without a bond is a couple's: that is what every gift was before.
 * @param {{ bond?: string } | null | undefined} data */
export function arePals(data) { return data?.bond === "friends"; }

/** The first line of a letter that greets nobody by itself.
 * @param {string} to @param {boolean} [pals] */
export function dearLine(to, pals = false) { return pals ? `Миний найз ${to},` : `Хайрт ${to} минь,`; }

/** Our own words for a couple, said for two friends. Only for what we wrote: never for a letter, a title or a message of theirs.
 * @param {string} text */
export function palWords(text) {
  const like = (from, to) => from.length > 1 && from === from.toUpperCase() ? to.toUpperCase() : from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to, end = "(?![а-яёөү])";
  const rules = [
    [/хайрын баярын мэнд/gi, "баярын мэнд"], [/хайрын 3 эрх/gi, "найзын 3 эрх"], [/кино ба тэврэлт/gi, "кино ба попкорн"], [/нэг хөнжил дор чиний дуртай киног үзнэ/gi, "чиний дуртай киног хамт үзнэ"], [/хайрын аялгуу/gi, "дотно аялгуу"], [/хайрын музей/gi, "дурсамжийн музей"], [/хайрын үндсэн ордон/gi, "дурсамжийн ордон"],
    [/хайрын (?=захид|дурсамж|ахиц)/gi, ""], [/хайрын ордон/gi, "дурсамжийн ордон"], [/хайрын/gi, "нөхөрлөлийн"], [/бидний хайр(?![а-яёөү])/gi, "бидний нөхөрлөл"],
    [/чамдаа маш их хайртай шүү/gi, "чам шиг найзтай болохоор мундаг байна"], [/(би ч бас чамдаа|чамд дэндүү|би чамд) хайртай/gi, "чи миний хамгийн сайн найз"], [/хайртай шүү/gi, "мундаг найз шүү"],
    [/хайрт(?!ай(?:[^а-яёөү]|$))/gi, "найз"], [new RegExp("хайраа" + end, "gi"), "найзаа"],
    [/хосын төрх/gi, "хоёрын төрх"], [/хосын нэрээр/gi, "хоёрын нэрээр"], [/хосын/gi, "хамтын"], [/хос —/gi, "хоёр найз —"], [/хос (?=хөдөлгөөн)/gi, "хамтын "],
    [/онцгой болзооны/gi, "онцгой уулзалтын"], [/болзооны/gi, "зугаалгын"], [/болзоогоо/gi, "зугаалгаа"], [/болзоо/gi, "зугаалга"], [/болзох/gi, "зугаалах"],
    [/вальс бүжиглэ/gi, "бүжиглэ"], [/вальс эргэ/gi, "хамт бүжиглэ"], [/вальс/gi, "бүжиг"], [/романтик (?=цэцэрлэг)/gi, "гэрэлт "], [/романтик (?=оройн зоог|хөгжмийн)/gi, "хамтын "], [/романтик/gi, "хөгжилтэй"], [/улаан сарнай/gi, "шар сарнай"],
    [new RegExp("(?:өвдөг сөхрөн гар|өлмий дээр|гарыг (?:нь|минь)|өндийж|гар) үнсэх" + end, "gi"), "алга цохих"], [/тэврэх, хөтлөх, үнсэх/gi, "алга цохих, мөрөөр нь тэврэх, хамт инээх"], [new RegExp("үнсэх" + end, "gi"), "алга цохих"], [/үнсэлт/gi, "алга цохилт"],
    [/зүрх зур/gi, "од зур"], [/гэрлээр нэхсэн сарнайн баглаа/gi, "гэрлээр нэхсэн алтанзул цэцгийн баглаа"], [/гараас нь атгах/gi, "хамт алхах"], [/гар гараасаа хөтлөөд/gi, "зэрэгцээд"], [/гар хөтлөлцөн/gi, "гараа барилцан"], [/тэврэлтийн онцгой/gi, "хөгжилтэй онцгой"], [/тэврэлдэнэ/gi, "инээлдэнэ"],
    [/хөтлөлцөөд|хөтлөлцөж/gi, "зэрэгцээд"], [/хөтлөлцөн[өэ]/gi, "зэрэгцэнэ"],
    [/хоёулхнаа/gi, "хоёулаа"], [/бид хоёрын хайр(?![а-яёөү])/gi, "бид хоёрын нөхөрлөл"], [/бие биедээ мөнхийн амлалтаа өгсөн/gi, "үүрд найзууд байна гэж амласан"], [/мөнхийн тэврэлт/gi, "мөнхийн нөхөрлөл"], [/дулаахан тэврэлт/gi, "дулаахан үдэш"], [/тэврэлдсэн/gi, "инээлдсэн"],
    [/сэтгэлийн сүүдрэвч/gi, "найзуудын сүүдрэвч"], [/сарнайн/gi, "цэцгийн"], [/сарнайгаа/gi, "цэцгээ"], [/сарнайг/gi, "цэцгийг"], [new RegExp("сарнай" + end, "gi"), "цэцэг"],
    [/хоёр зүрх (?=нэгэн)/gi, "хоёр найз "], [/зүрхэн (?=салют|шал)/gi, "одтой "], [/зүрхэн/gi, "одон"], [/зүрх(?= чинь мөсөн)/gi, "зураг"], [/зүрх(?= (?:минь|чинь)(?![а-яёөү]))/gi, "сэтгэл"], [/зүрх(?= рүү)/gi, "дэргэд"], [/зүрхний/gi, "одны"], [new RegExp("зүрх" + end, "gi"), "од"]
  ];
  let out = String(text ?? "");
  for (const [find, say] of rules) out = out.replace(find, (hit, ...rest) => {
    if (say) return like(hit, say);
    const next = rest.at(-1)[rest.at(-2) + hit.length] || ""; // the word that is left takes the capital letter
    return hit[0] === hit[0].toUpperCase() && next ? "\u0001" : "";
  }).replace(/\u0001(.)/g, (_, c) => c.toUpperCase());
  return out;
}

/** The words that stand in the page itself. Read once, before anything of the two people is written into it; then said either way.
 * @param {ParentNode} root */
export function createPalPage(root) {
  const found = [], look = (at, own, words) => { if (/[а-яёөү]/i.test(words)) { const said = palWords(words); if (said !== words) found.push({ at, own, words, said }); } };
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let el = walk.nextNode(); el; el = walk.nextNode()) {
    if (el.nodeType === 3) { if (!/^(SCRIPT|STYLE|TEXTAREA)$/.test(el.parentElement?.tagName || "")) look(el, "", el.data); }
    else for (const name of ["aria-label", "title", "placeholder"]) if (el.hasAttribute(name)) look(el, name, el.getAttribute(name));
  }
  return { /** @param {boolean} pals */ set(pals) {
    for (const { at, own, words, said } of found) { // a line that says something else by now is left alone
      const now = own ? at.getAttribute(own) : at.data, next = pals ? said : words;
      if (now !== (pals ? words : said)) continue;
      if (own) at.setAttribute(own, next); else at.data = next;
    }
  } };
}

/** Whole calendar days since the first day, counted by the phone's own midnight. null: no day, a wrong one, or one still ahead.
 * @param {string} start "2024-12-01" @returns {number | null} */
export function dayCount(start, now = new Date()) {
  const [, y, m, d] = (/^(\d{4})-(\d{2})-(\d{2})$/.exec(start || "") || []).map(Number);
  if (!y) return null;
  const first = new Date(Date.UTC(y, m - 1, d));
  if (first.getUTCMonth() !== m - 1 || first.getUTCDate() !== d) return null;
  const days = (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - first.getTime()) / 86400000;
  return days >= 0 ? days : null;
}

/** The one line about the days: a round day or a yearly date if it is one, otherwise what tomorrow is.
 * @param {string} start @returns {{ days: number, special: boolean, line: string } | null} */
export function dayWords(start, now = new Date()) {
  const days = dayCount(start, now);
  if (days === null || days < 2) return null;
  const [y0, m0, d0] = start.split("-").map(Number), num = n => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
  const years = day => { // how many years are full on that day; 29 February is kept on the 28th when there is no 29th
    const y = day.getFullYear(), last = new Date(y, m0, 0).getDate();
    return day.getMonth() + 1 === m0 && day.getDate() === Math.min(d0, last) ? y - y0 : 0;
  };
  const today = years(now), next = years(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  if (today) return { days, special: true, line: `Өнөөдөр яг ${num(today)} жил боллоо.` };
  if ([100, 200, 300].includes(days) || days % 500 === 0) return { days, special: true, line: `Өнөөдөр яг ${num(days)} өдөр.` };
  if (next) return { days, special: false, line: `Маргааш яг ${num(next)} жил болно.` };
  return { days, special: false, line: `Маргааш ${num(days + 1)} өдөр болно.` };
}

/** Only the words somebody wrote. Ready-made titles and texts of the studio, old and new, come back as "".
 * @param {{ title?: string, desc?: string, date?: string } | null | undefined} frame
 * @param {string[]} [stock] the template's own sample texts (and their dates) */
export function ownFrame(frame, stock = []) {
  const ready = new Set([
    "Бид хоёрын хамгийн гоё, дулаахан өдрүүдийн нэг.", "Энэ өдөр бидний хувьд хамгийн нандин, дулаахан өдрүүдийн нэг байсан юм.",
    "Анхны харц", "Чамайг анх хараад л дотор минь нэг л өөр болчихсон шүү.",
    "Нар жаргах үе", "Шаргал нарны доор хоёулаа суугаад баахан юм ярьсан гоё орой.",
    "Шөнийн алхаа", "Шөнө орой болчихсон ч явах дургүй, цаг хэд болж байгааг ч мартчихсан.",
    "Дулаахан тэврэлт", "Ядарсан ч, гунигласан ч чиний тэвэрт орохоор л бүх юм зүгээр болчихдог.",
    "Өглөөний кофе", "Жирийн нэг өглөө ч чиний инээмсэглэлийг харахаар өдөржин гоё байдаг.",
    "Төгөлдөр хуурын ая", "Намуухан ая шиг зөөлөн, тайван, яг л бид хоёрын хайр шиг.",
    "Цэцэг шиг үе", "Амьдралд минь гэнэт орж ирээд бүхнийг өнгөтэй болгочихсон чамдаа.",
    "Инээд алдсан өдөр", "Нүд рүү чинь хараад л өөрийн мэдэлгүй инээчихдэг тэр мэдрэмж.",
    "Гараа тавихгүй", "Ямар ч үед гараас чинь чанга бариад хамт алхана аа.",
    "Оддын доор", "Тэр орой зөвхөн бид хоёр л байгаа юм шиг санагдсан.",
    "Зүрхэнд үлдсэн агшин", "Үгээр хэлэхийн аргагүй гоё дурсамжаа энд хадгаллаа.",
    "Цаашдаа ч хамтдаа", "Өдий хүртэл ийм гоё байсан юм чинь цаашдаа бүр ч гоё байна аа.",
    // the first version of the same list: gifts that were already sent carry it
    "Хоёр биеэ анх олж харсан тэр л мөчөөс бидний үлгэр эхэлсэн билээ.",
    "Нар жаргах мөч", "Алтан шаргал туяанд хоёулхнаа сууж, ирээдүйгээ ярилцсан дулаахан орой.",
    "Сарны гэрэлт болзоо", "Одод түгсэн шөнийн тэнгэрийн дор цаг хугацааг мартан алхсан нандин мөч.",
    "Мөнхийн тэврэлт", "Ямар ч салхи шуургатай өдөр байсан чиний тэвэрт амар амгаланг олдог.",
    "Хамтдаа уусан кофе", "Энгийн нэгэн өглөө ч чиний инээмсэглэлээр дэлхий ертөнц гэрэлтдэг.",
    "Зүрхний эгшиг", "Төгөлдөр хуурын намуухан ая шиг зөөлөн, үнэнч бидний хайр.",
    "Цэцгэн дундах дурсамж", "Амьдралын минь замд хамгийн үзэсгэлэнтэй цэцэг болон дэлбээлсэн чамдаа.",
    "Инээд дүүрэн хором", "Нүд рүү чинь хараад өөрийн эрхгүй инээмсэглэдэг тэр л мэдрэмж.",
    "Хамтын амлалт", "Хэзээ ч бие биенээ орхихгүй, үргэлж гараас чинь чанга атгах чин сэтгэлийн амлалт.",
    "Оддын доорх вальс", "Хоёр зүрх нэгэн хэмнэлээр цохилох тэр л ид шидийн агшин.",
    "Сэтгэлийн аялгуу", "Үгээр илэрхийлэмгүй нандин бүхнийг дурсамжийн хананд сийлэв.",
    "Бидний түүх үргэлжилнэ", "Өнгөрсөн бүхэн сайхан байсан бол ирээдүй маань түүнээс ч илүү гайхалтай байх болно.",
    ...stock
  ]);
  const own = text => { const s = String(text || "").trim(); return ready.has(s) || /^Дурсамж ?#\d+$/.test(s) ? "" : s; };
  const title = own(frame?.title), desc = own(frame?.desc), date = String(frame?.date || "").trim();
  return { title, desc, date: !title && !desc && (date === "2024-01-01" || ready.has(date)) ? "" : date };
}

/** Which parts the page may add around a letter: nothing the giver has already written.
 * @param {string} letter @param {string} to @param {string} from */
export function letterParts(letter, to, from) {
  const text = String(letter || "").trim().toLowerCase();
  const has = (part, name) => { // the name as a word of its own, also with an ending (Батаас, Сараадаа), but «Од» is not in «одоо»
    const who = String(name).trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const end = "(?:г?[аэоө]{2}(?:с\\p{L}{0,3})?|г?ийн|ын|ны?|ний|[дт](?:[аэоө]{2})?|т[аэоө]й|х[аэоө]н)?";
    return new RegExp(`(?:^|[^\\p{L}])${who}${end}(?!\\p{L})`, "u").test(part.replace(/(^|[^\p{L}])одоо(?!\p{L})/gu, "$1 ")); // no look-behind: an iPhone before iOS 16.4 could not read the page at all
  };
  const greeted = /^[^\p{L}]*(хайрт|найз|миний|сайн уу|сайн байна уу|(hi|hello)(?!\p{L}))|^(?:.{0,30}?[^\p{L}])?минь\s*[,!.…:\n]/su.test(text);
  return {
    greet: Boolean(text && to && !greeted && !has(text.slice(0, 30), to)),
    sign: Boolean(text && from && !has(text.slice(-40), from))
  };
}

/** What this phone has already seen of one gift. Four words, kept here only; without storage every visit is the first.
 * @param {string} id */
export function giftMarks(id) {
  const key = "lamour-seen-" + id, words = ["opened", "letter", "ended", "flip"];
  const read = () => { try { const list = JSON.parse(localStorage.getItem(key) || "[]"); return words.filter(w => list.includes(w)); } catch { return []; } };
  const save = list => { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* private window: nothing is remembered */ } };
  return {
    /** @param {string} name */
    has: name => read().includes(name),
    /** @param {string} name */
    add(name) { if (words.includes(name) && !read().includes(name)) save([...read(), name]); },
    /** @param {string} name */
    remove(name) { save(read().filter(w => w !== name)); }
  };
}

/**
 * @typedef {{ ctx: BaseAudioContext, out: AudioNode, shift?: number, gain?: number, note: (midi: number, when: number, dur: number, vel: number) => void }} FeelAudio
 * @typedef {{ calm?: boolean, audio?: () => FeelAudio | null, unlock?: () => void, hush?: (level: number, ms: number) => void,
 *   busy?: () => boolean, pals?: () => boolean, serif?: string, palace?: string, hint?: string, touch?: string }} FeelAdapter
 * serif: the template's lettering family. palace: address of the tall picture of this gift's world, opened, for the reply.
 * hint, touch: what the hand is asked to do, written under the light and read aloud.
 * unlock() can be called twice for one touch and must keep a sound the visitor has switched off, off.
 */

/** @param {FeelAdapter} [adapter] */
export function createFeel(adapter = {}) {
  const app = {
    calm: false, audio: () => null, unlock() {}, hush() {}, busy: () => false, pals: () => false,
    serif: 'Georgia, "Times New Roman", serif', palace: "/hero/palace-tall-lit.webp?v=1", hint: "Гэрлийг нь чи асаагаарай.", touch: "Гэрэл асаах", ...adapter
  };
  const calm = app.calm, alive = new Set(), fading = new WeakMap(), latest = {};
  let gone = new AbortController(); // for what may outlive a scene, but not destroy()
  const between = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  if (!document.getElementById("feel-css")) {
    const css = document.createElement("style"); css.id = "feel-css";
    css.textContent = `
.fl{color:#fff3da;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.fl,.fl *{box-sizing:border-box}
.fl p,.fl h2{margin:0;font-weight:400}
.fl button{font:inherit;color:inherit;letter-spacing:inherit;background:none;border:0;margin:0;padding:0;cursor:pointer;touch-action:manipulation}
.fl :focus-visible,.fl-wax:focus-visible{outline:1.5px solid rgba(255,226,170,.75);outline-offset:4px}
.fl-off{display:none!important}
.fl-sr{-webkit-user-select:none;user-select:none;position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.fl-hold{touch-action:none!important;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;min-width:88px;min-height:88px;will-change:transform}
.fl .fl-cta{min-height:50px;padding:12px 28px;border-radius:25px;font-size:16px;line-height:1.3;color:#fff3da;background:rgba(20,11,32,.62);border:1px solid rgba(232,195,142,.62)}
.fl .fl-small{min-height:44px;padding:6px 10px;font-size:14px;line-height:1.3;color:rgba(248,236,220,.78)}
.fl-shade{position:absolute;left:0;right:0;bottom:0;height:64%;pointer-events:none;background:linear-gradient(transparent,rgba(8,4,22,.3) 34%,rgba(8,4,22,.72))}
.fl-open{position:fixed;inset:0;z-index:3;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;text-align:center;padding:0 22px max(6px,env(safe-area-inset-bottom))}
.fl-words,.fl-side,.fl-again,.fl-open .fl-seal{position:relative}
.fl-words{display:flex;flex-direction:column;align-items:center}
.fl .fl-to{font:600 clamp(26px,8vw,54px)/1.14 var(--fl-serif);max-width:13em;overflow-wrap:anywhere;text-wrap:balance}
.fl .fl-to.fl-long{font-size:clamp(22px,6vw,36px);max-width:15em}
.fl .fl-to.fl-longer{font-size:clamp(17px,4.9vw,32px);max-width:92vw}
.fl .fl-line{font:500 clamp(20px,5.6vw,27px)/1.34 var(--fl-serif);margin-top:4px;max-width:22em;overflow-wrap:anywhere;text-wrap:balance}
.fl .fl-hint{font-size:15px;line-height:1.4;color:rgba(248,236,220,.78)}
.fl .fl-seal{width:92px;height:92px;border-radius:50%;margin:clamp(12px,3.2vh,30px) 0 clamp(6px,1.4vh,14px);flex:none}
.fl-seal i{position:absolute;inset:0;display:block;border-radius:50%;pointer-events:none}
.fl-breath{animation:fl-breath 3.2s ease-in-out infinite}
.fl-halo{inset:-60px!important;background:radial-gradient(circle closest-side,rgba(255,206,128,.55),rgba(255,190,108,.24) 38%,rgba(255,180,96,.07) 68%,transparent)}
.fl-core{background:radial-gradient(circle closest-side,#fffdf6 0,#fff4d8 30%,rgba(255,222,156,.96) 52%,rgba(250,196,118,.6) 74%,rgba(240,180,104,.18) 91%,rgba(240,180,104,0))}
.fl-still .fl-breath{animation-play-state:paused}
@keyframes fl-breath{50%{transform:scale(1.04)}}
.fl-links{display:flex;justify-content:center;gap:10px 26px;min-height:44px;margin-top:2px}
.fl .fl-links button{min-height:44px;padding:0 10px;font-size:13px;line-height:1.3;color:rgba(255,243,218,.68)}
.fl-links button+button{flex:none}
.fl-again{display:flex;flex-wrap:wrap;justify-content:center;gap:12px;max-width:440px;padding-bottom:clamp(10px,5vh,46px)}
.fl .fl-again .fl-cta{min-width:148px}
.fl .fl-again .fl-small{flex-basis:100%;color:#fff3da}
.fl-back .fl-shade{background:linear-gradient(transparent,rgba(8,4,22,.34) 34%,rgba(8,4,22,.84))}
@media (max-height:500px) and (min-width:560px){
.fl-open:not(.fl-back){display:grid;grid-template-columns:1fr 128px 1fr;align-items:center;align-content:end;column-gap:18px;padding-bottom:max(12px,env(safe-area-inset-bottom))}
.fl-open .fl-words{text-align:right;justify-self:end;align-items:flex-end}
.fl-open .fl-side{text-align:left;justify-self:start}
.fl .fl-to{font-size:clamp(24px,8.4vh,34px);max-width:9em}
.fl .fl-to.fl-long{font-size:22px;max-width:14em}
.fl .fl-to.fl-longer{font-size:19px;max-width:20em}
.fl .fl-again .fl-small{flex-basis:auto}
.fl .fl-line{font-size:clamp(17px,5.2vh,21px);max-width:14em}
.fl .fl-seal{margin:0 auto}
.fl-links{justify-content:flex-start;margin-left:-10px;min-height:36px}
}
.fl-wax{position:relative;display:block;width:112px;height:112px;margin:0 auto;padding:0;border:0;background:none;color:inherit;cursor:pointer;border-radius:50%}
.fl-wax svg{display:block;width:100%;height:100%;overflow:visible;pointer-events:none}
.fl-sealed{text-align:center}
.fl-sealed .fl-over{margin:0 0 26px;font-family:var(--fl-serif);font-size:clamp(22px,6vw,28px);line-height:1.3}
.fl-sealed .fl-under{margin:20px 0 0;font-size:15px;line-height:1.5;opacity:.8}
.fl-letter{white-space:pre-wrap;overflow-wrap:break-word;line-height:1.7!important;max-width:34em;margin-left:auto;margin-right:auto}
.fl-word,.fl-lay{opacity:0}
.fl-reveal{position:sticky;bottom:10px;z-index:1;display:block;width:max-content;min-height:44px;margin:10px auto -54px!important;padding:0 18px;border-radius:22px;font-size:14px;color:inherit;background:rgba(255,249,238,.94);border:1px solid rgba(158,106,70,.32);cursor:pointer}
.fl-end{position:fixed;inset:0;overflow:hidden;text-align:center;outline:none}
.fl-veil{position:absolute;inset:0;opacity:var(--fl-veil,1);background:linear-gradient(rgba(7,5,26,.46),rgba(7,5,26,.4) 46%,rgba(9,6,32,.68) 70%,rgba(7,4,24,.88))}
.fl-sky{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.fl-photo{position:absolute;left:0;top:0;border-radius:5px;box-shadow:0 0 0 1px rgba(255,240,212,.5),0 0 34px rgba(255,196,118,.28);will-change:transform,opacity;pointer-events:none}
.fl-foot{position:absolute;left:0;right:0;bottom:0;padding:90px 24px max(18px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;pointer-events:none}
.fl .fl-days{position:relative;font:500 clamp(23px,6.2vw,31px)/1.35 var(--fl-serif);font-variant-numeric:lining-nums;max-width:20em;text-wrap:balance}
.fl-acts{position:relative;display:flex;flex-direction:column;align-items:center;margin-top:clamp(16px,4vh,34px);pointer-events:auto}
.fl-acts div{display:flex;flex-wrap:wrap;justify-content:center;gap:0 18px;margin-top:8px;min-height:44px}
@media (max-height:500px){.fl-acts{flex-direction:row;gap:18px;margin-top:10px}.fl-acts div{margin-top:0}.fl .fl-days{font-size:23px}.fl-foot{padding-bottom:max(12px,env(safe-area-inset-bottom))}}
.fl-reply{position:fixed;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;background:rgba(12,5,10,.66)}
.fl-shot{flex:1 1 0;min-height:0;width:100%;padding:max(18px,env(safe-area-inset-top)) 20px 16px;display:flex;align-items:center;justify-content:center}
.fl-shot img{max-width:100%;max-height:100%;border-radius:10px;box-shadow:0 14px 50px rgba(0,0,0,.5);-webkit-user-select:auto;user-select:auto;-webkit-touch-callout:default}
.fl-sheet{flex:none;width:min(100%,540px);max-height:100%;overflow-y:auto;padding:22px 20px max(12px,env(safe-area-inset-bottom));border-radius:26px 26px 0 0;background:linear-gradient(#241019,#150a10);box-shadow:0 -1px 0 rgba(232,195,142,.28)}
.fl .fl-sheet h2{font:600 24px/1.25 var(--fl-serif);text-align:center;margin-bottom:10px}
.fl .fl-pick{display:flex;align-items:center;gap:12px;width:100%;min-height:46px;padding:8px 6px;text-align:left;font-size:16px;line-height:1.35;border-bottom:1px solid rgba(232,195,142,.14)}
.fl-pick:before{content:"";flex:none;width:9px;height:9px;border-radius:50%;box-shadow:0 0 0 1px rgba(232,195,142,.6)}
.fl-pick[aria-checked=true]:before{background:#ffe2a6;box-shadow:0 0 12px 3px rgba(255,204,124,.6)}
.fl .fl-own{display:block;width:100%;height:112px;outline:none;margin-top:10px;padding:10px 12px;font:inherit;font-size:16px;line-height:1.4;color:#fff3da;background:rgba(255,243,218,.07);border:1px solid rgba(232,195,142,.34);border-radius:12px;resize:none;-webkit-user-select:text;user-select:text}
.fl .fl-own:focus{border-color:rgba(255,226,170,.8)}
.fl-made h2{display:none}
.fl .fl-note{margin-top:12px;font-size:14px;line-height:1.45;text-align:center;color:rgba(248,236,220,.74)}
.fl-send{display:flex;justify-content:center;gap:12px;margin-top:12px}
.fl .fl-send .fl-cta{min-width:148px;background:#e8c38e;border-color:#e8c38e;color:#26142a;font-weight:600}
.fl .fl-send .fl-cta:disabled{opacity:.4;cursor:default}
.fl .fl-send .fl-small{min-width:88px;font-size:15px}
@media (max-height:760px) and (max-width:700px){.fl-reply:not(.fl-made) .fl-shot{display:none}}
@media (max-height:500px) and (min-width:560px){.fl-reply{flex-direction:row;align-items:flex-end}.fl-shot{height:100%;padding:14px}.fl-sheet{flex:0 0 58%;padding-top:14px}.fl .fl-sheet h2{font-size:20px;margin-bottom:2px}.fl .fl-pick{min-height:38px;padding:3px 6px;font-size:15px}.fl .fl-own{height:58px;margin-top:6px;padding:6px 10px}.fl .fl-note{margin-top:8px}.fl-send{margin-top:8px}}
`;
    document.head.append(css);
  }

  const tag = (name, cls, text) => {
    const el = document.createElement(name);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    if (name === "button") el.type = "button";
    return el;
  };
  const layer = (root, name) => {
    const el = tag("div", "fl " + name); el.style.setProperty("--fl-serif", app.serif);
    (root || document.body).append(el); return el;
  };

  /* Shows or hides by opacity alone. What is hidden cannot be touched, focused or read out. */
  function fade(el, on, ms = 0) {
    const from = el.style.visibility === "hidden" ? 0 : Number(getComputedStyle(el).opacity);
    fading.get(el)?.cancel();
    el.style.visibility = ""; el.style.opacity = on ? "" : "0";
    if (!ms) { if (!on) el.style.visibility = "hidden"; return; }
    const move = el.animate([{ opacity: from }, { opacity: on ? Number(getComputedStyle(el).opacity) : 0 }], { duration: ms, easing: "ease-in-out" });
    move.onfinish = () => { if (!on) el.style.visibility = "hidden"; };
    fading.set(el, move);
  }

  /* setTimeout that stands still while the page is hidden or the scene is paused. */
  function timeline() {
    const jobs = new Set(); let held = false, over = false;
    const run = j => { if (j.id || held || document.hidden) return; j.from = performance.now(); j.id = setTimeout(() => { jobs.delete(j); j.fn(); }, j.left); };
    const rest = j => { if (!j.id) return; clearTimeout(j.id); j.id = 0; j.left -= performance.now() - j.from; };
    const turn = () => jobs.forEach(held || document.hidden ? rest : run);
    const line = {
      after(ms, fn) { if (over) return; const j = { left: ms, fn, id: 0, from: 0 }; jobs.add(j); run(j); },
      hold(on) { held = on; turn(); },
      clear() { jobs.forEach(rest); jobs.clear(); },
      end() { over = true; line.clear(); document.removeEventListener("visibilitychange", turn); }
    };
    document.addEventListener("visibilitychange", turn);
    return line;
  }

  /* One opening, one letter, one ending at a time: a second call takes the place of the first. */
  const begin = (kind, stop) => { latest[kind]?.(); latest[kind] = stop; alive.add(stop); };
  /* A double tap means one tap. */
  const single = fn => { let last = -1e9; return () => { const now = performance.now(); if (now - last < 700) return; last = now; fn(); }; };

  /* ---------- touch and sound ---------- */
  let buzzed = -1e9, toned = -1e9;
  const sound = () => { const a = app.audio(); return a && a.ctx.state === "running" ? a : null; }; // asleep, it would play late and all at once
  const crowded = () => { const now = performance.now(); if (now - toned < 120) return true; toned = now; return false; };

  function buzz(pattern) {
    const now = performance.now();
    if (now - buzzed < 250 || navigator.userActivation?.hasBeenActive === false) return;
    buzzed = now; try { navigator.vibrate?.(pattern); } catch { /* not allowed here */ }
  }

  /** One heartbeat: two soft falling tones and, on a phone that can, two touches. */
  function beat(strength = 1) {
    buzz([28, 150, 18]);
    const a = sound(); if (!a) return;
    const tone = (wait, f0, f1, loud, ms) => {
      const at = a.ctx.currentTime + 0.005 + wait / 1000, end = at + ms / 1000, o = a.ctx.createOscillator(), g = a.ctx.createGain();
      o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + ms / 1700);
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(loud * strength * (a.gain ?? 1), at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g); g.connect(a.out); o.start(at); o.stop(end + 0.02);
    };
    tone(0, 96, 64, 0.26, 170); tone(0, 240, 160, 0.26, 136); tone(0, 403, 218, 0.08, 60); // the upper ones are what a phone can play
    tone(180, 118, 78, 0.17, 130); tone(180, 295, 195, 0.17, 104); tone(180, 495, 265, 0.05, 46);
  }

  /** The piano note of memory k of n. Together they are a melody, and the last one always comes home. */
  function note(k, n) {
    const a = sound(); if (!a || app.busy() || crowded()) return;
    const melody = [66, 69, 71, 69, 74, 71, 69, 66, 64, 69, 76, 74];
    a.note((k >= n - 1 ? 74 : melody[k % 12]) + (a.shift || 0), a.ctx.currentTime + 0.01, 1.6, 0.3);
  }

  /** A sheet of paper being opened. */
  function paper() {
    const a = sound(); if (!a || crowded()) return;
    const { ctx } = a, at = ctx.currentTime + 0.005, buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.34), ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; band.type = "bandpass"; band.Q.value = 0.8;
    band.frequency.setValueAtTime(1800, at); band.frequency.linearRampToValueAtTime(5200, at + 0.14); band.frequency.linearRampToValueAtTime(2400, at + 0.34);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.1 * (a.gain ?? 1), at + 0.07); g.gain.linearRampToValueAtTime(0.045 * (a.gain ?? 1), at + 0.18); g.gain.linearRampToValueAtTime(0.0001, at + 0.34);
    src.connect(band); band.connect(g); g.connect(a.out); src.start(at);
  }

  /** A finger on something opens it. Letting go early never fails: the rest then runs in at most 700 ms. */
  function hold(button, { ms, beats = [], onProgress, onDone }) {
    const off = new AbortController(), at = { signal: off.signal };
    let going = false, spent = 0, speed = 1, last = 0, raf = 0, next = 0, beaten = -1e9, down = null, finger = null;
    button.classList.add("fl-hold");
    const swell = () => {
      const base = down ? "scale(.97)" : "scale(1)";
      if (!calm) button.animate([{ transform: base }, { transform: "scale(1.06)" }, { transform: base }], { duration: 240, easing: "ease-out" });
    };
    function step(now) {
      spent += Math.min(250, Math.max(0, now - last)) * speed; last = now;
      const p = calm ? 1 : Math.min(1, spent / ms);
      for (; next < beats.length && beats[next] <= p * ms; next++) if (now - beaten >= 420) { beaten = now; beat(); swell(); } // a short tap must not make the heart race
      onProgress?.(p);
      if (p < 1) raf = requestAnimationFrame(step); else onDone?.();
    }
    const go = () => { if (!going) { going = true; last = performance.now(); step(last); } };
    const hurry = (within = 700) => { go(); speed = Math.max(1, (ms - spent) / within); };
    /* The click that follows a lift belongs to this touch. By then something else may lie under the finger (the letter would
       show itself whole, the silence after the names would end), so it goes no further. */
    const spare = e => { if (!e.isTrusted) return; removeEventListener("click", spare, true); e.stopPropagation(); e.preventDefault(); app.unlock(); };
    const lift = e => {
      if (e.pointerId !== finger) return;
      finger = null; removeEventListener("pointerup", lift, true); removeEventListener("pointercancel", lift, true);
      if (e.type === "pointerup") {
        app.unlock(); // phones allow sound only now, when the finger lifts
        addEventListener("click", spare, { capture: true, signal: gone.signal }); setTimeout(() => removeEventListener("click", spare, true), 400);
      }
      if (down) { button.animate([{ transform: "scale(.97)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" }); down.cancel(); down = null; }
      if (going) hurry();
    };
    button.addEventListener("pointerdown", e => {
      if (e.button) return; // any finger counts: a thumb may already rest on the edge of the phone
      finger = e.pointerId; try { button.setPointerCapture(e.pointerId); } catch { /* already gone */ }
      // on the window: the finger may lift long after this scene is over, and the sound still waits for it
      const wide = { capture: true, signal: gone.signal }; addEventListener("pointerup", lift, wide); addEventListener("pointercancel", lift, wide);
      down = button.animate([{ transform: "scale(1)" }, { transform: "scale(.97)" }], { duration: 90, fill: "forwards" });
      go();
    }, at);
    button.addEventListener("click", () => { app.unlock(); hurry(); }, at); // screen readers
    button.addEventListener("keydown", e => { if (e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); if (e.repeat) return; app.unlock(); hurry(); }, at);
    button.addEventListener("contextmenu", e => e.preventDefault(), at);
    const destroy = () => { alive.delete(destroy); off.abort(); cancelAnimationFrame(raf); };
    alive.add(destroy); return { finish: hurry, destroy };
  }

  /* ---------- the first touch ---------- */
  /** Name, one sentence, a light to touch. The template lights its palace in onLight and onLit and says done() when the names stand. */
  function opening({ root, to = "", from = "", duo, auto = 0, again, onFlip, onLight, onLit, onEnd }) {
    const t = timeline(), el = layer(root, "fl-open"), off = new AbortController(), shade = tag("i", "fl-shade");
    const listen = (node, type, fn) => node.addEventListener(type, fn, { signal: off.signal });
    let press = null;
    const close = () => { if (!alive.delete(close)) return; t.end(); off.abort(); press?.destroy(); el.remove(); };
    begin("opening", close); el.append(shade);

    if (again) { // a later visit: the palace is lit, nothing has to be opened
      const box = tag("div", "fl-again"); el.classList.add("fl-back");
      let chosen = false; const choice = then => () => { if (chosen) return; chosen = true; app.unlock(); fade(el, false, 400); t.after(400, close); latest.opening = null; then(); };
      for (const { label, small, onClick } of again) {
        const b = tag("button", small ? "fl-small" : "fl-cta", label);
        listen(b, "click", choice(onClick));
        box.append(b);
      }
      el.append(box); fade(el, false); fade(el, true, 700);
      return { close, rename() {} };
    }

    const words = tag("div", "fl-words"), one = tag("p", "fl-to"), two = tag("p", "fl-line"), side = tag("div", "fl-side");
    const seal = tag("button", "fl-seal"), breath = tag("i", "fl-breath"), halo = tag("i", "fl-halo"), core = tag("i", "fl-core");
    let ready = false, touched = false, armed = 0;
    const hint = tag("p", "fl-hint", app.hint), links = tag("div", "fl-links"), flip = tag("button"), parts = [one, two, seal, hint, links];
    const say = () => {
      const name = [...to].length > 40 ? [...to].slice(0, 39).join("") + "…" : to;
      one.textContent = name && !name.endsWith("…") ? name + "," : name; one.classList.toggle("fl-long", [...name].length > 16); one.classList.toggle("fl-longer", [...name].length > 20); one.classList.toggle("fl-off", !name);
      two.textContent = from ? `${from} чамд нэг юм бэлджээ.` : "Чамд нэг юм бэлджээ.";
      flip.textContent = `Би ${from}`; flip.classList.toggle("fl-off", !(to && from));
    };
    const rename = (a, b) => {
      if (a === to && b === from) return;
      to = a; from = b; if (touched) { say(); return; } // once the light goes on, the words do not come back
      fade(words, false, 240); t.after(240, () => { say(); if (!touched) fade(words, true, 260); });
    };
    words.setAttribute("aria-live", "polite"); seal.setAttribute("aria-label", app.touch);
    breath.append(halo, core); seal.append(breath); words.append(one, two); links.append(flip); side.append(hint, links); el.append(words, seal, side); say();
    if (duo) { const b = tag("button", "", "Хоёулаа орох"); listen(b, "click", single(() => { app.unlock(); duo(); })); links.append(b); }

    // the light runs out of the door along cubic-bezier(.45,.05,.3,1)
    const ease = x => { let lo = 0, hi = 1, s = x; const at = (a, b) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s; for (let i = 0; i < 18; i++) { if (at(0.45, 0.3) < x) lo = s; else hi = s; s = (lo + hi) / 2; } return x >= 1 ? 1 : at(0.05, 1); };
    const arm = () => { const mine = ++armed; if (auto) t.after(auto, () => { if (mine === armed && !touched) { start(); press.finish(1600); } }); };
    const start = () => { if (ready) return; ready = true; parts.forEach(p => fade(p, true, 300)); }; // everything stands there at once
    const come = (ms, el, long, more) => t.after(ms, () => { if (ready) return; fade(el, true, long); more?.(); });
    const light = p => {
      touched = true; const e = ease(p);
      words.style.opacity = String(1 - e); side.style.opacity = String(Math.max(0, 1 - 2.5 * p)); shade.style.opacity = String(1 - 0.6 * e);
      halo.style.transform = `scale(${1 + 0.8 * e})`;
      if (!calm) onLight?.(e);
    };
    const lit = () => {
      buzz(18); el.classList.add("fl-still"); words.style.visibility = side.style.visibility = "hidden";
      t.after(calm ? 60 : 420, () => {
        let formed = false, over = false;
        const end = () => { if (over) return; over = true; close(); onEnd?.(); };
        const skip = () => { app.unlock(); t.after(0, end); }; // in the demo this can be the first touch
        fade(seal, false, 900); fade(shade, false, 1600);
        t.after(7000, () => { if (!formed) end(); });
        t.after(3000, () => { listen(el, "click", skip); listen(document, "keydown", e => { if (["Enter", " ", "Escape"].includes(e.key)) skip(); }); });
        onLit?.(() => { if (formed) return; formed = true; t.after(2500, end); });
      });
    };
    press = hold(seal, { ms: 1600, onProgress: light, onDone: lit });
    listen(flip, "click", single(() => { if (touched) return; rename(from, to); arm(); onFlip?.(to, from); }));
    listen(el, "pointerdown", e => { // a touch beside the light: the light answers, so it is clear where to touch
      if (!ready) start(); else if (!touched && !calm && !e.target.closest?.("button")) seal.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 700, easing: "ease-in-out" });
    });
    listen(document, "keydown", e => {
      if (touched || (e.key !== "Enter" && e.key !== " ") || (document.activeElement && document.activeElement !== document.body)) return;
      e.preventDefault(); if (!ready) start(); else { app.unlock(); press.finish(); }
    });

    parts.forEach(p => fade(p, false)); arm();
    if (calm) t.after(300, start);
    come(800, one, 700); come(2200, two, 900);
    come(3900, seal, 700, () => seal.animate([{ transform: "scale(.9)" }, { transform: "scale(1)" }], { duration: 700, easing: "ease-out" }));
    come(4600, hint, 600, () => { ready = true; fade(links, true, 600); });
    return { close, rename };
  }

  /* ---------- the letter ---------- */
  /** The whole text stands there from the start, unseen, so no line ever jumps. Its words appear at the speed of a voice. */
  function tell(el, text, { scroller, reveal, paper: sheet = el, onDone } = {}) {
    const t = timeline(), off = new AbortController(), whole = String(text || "").replace(/\r\n?/g, "\n").trim();
    const copy = tag("span", "fl-sr", whole), told = tag("span"), parts = [[]];
    told.setAttribute("aria-hidden", "true");
    for (const bit of whole.split(/(\s+)/)) {
      if (!bit) continue;
      const lines = bit.split("\n").length - 1, prev = parts.at(-1).at(-1);
      if (!bit.trim()) { // a space, a new line or an empty line
        told.append(bit);
        if (lines && prev) { prev.wait += lines > 1 ? 900 : 450; parts.push([]); }
        continue;
      }
      const span = tag("span", "fl-word", bit), letters = Math.min(24, (bit.match(/[\p{L}\p{N}]/gu) || []).length); // «Хайртаааааа» is no reason to wait
      const pause = /[.!?…]["»”')]*$/.test(bit) ? 520 : /[,;:–—]["»”')]*$/.test(bit) ? 230 : 0;
      told.append(span); parts.at(-1).push({ span, wait: 110 + 38 * letters + pause, stop: pause === 520 });
    }
    el.replaceChildren(copy, told);
    const words = parts.flat(), long = list => list.reduce((sum, w) => sum + w.wait, 0), pace = ms => between(ms / 45000, 1, 1.8);
    let queue = words, rate = pace(long(words)), later = [], i = 0, over = false, eye = null;
    if (words.length > 1500) { queue = []; later = parts; }
    else if (long(words) / rate > 75000) { // too long to wait for: the first paragraph by word, then each one when it is reached
      queue = parts[0]; rate = pace(long(queue)); later = parts.slice(1);
      let spent = 0; const cut = queue.findIndex(w => (spent += w.wait / rate) > 75000);
      if (cut > 0) { let n = cut; while (n > 1 && !queue[n - 1].stop) n--; if (n < 2) n = cut; later.unshift(queue.slice(n)); queue = queue.slice(0, n); }
    }
    const bloom = (list, ms) => { for (const { span } of list) { span.style.opacity = "1"; span.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: "ease-out" }); } };

    /* The page follows the last word until the reader touches it, then never again. */
    const page = document.scrollingElement, box = scroller || page; let led = !calm, goal = 0, mine = -1, raf = 0, then = 0;
    const leave = () => { led = false; cancelAnimationFrame(raf); };
    const glide = now => {
      if (Math.abs(box.scrollTop - mine) > 3) { leave(); return; } // someone else moved it
      mine += (goal - mine) * (1 - Math.exp(-Math.min(60, now - then) / 380)); then = now; box.scrollTo({ top: mine, behavior: "instant" });
      raf = goal - mine > 0.6 ? requestAnimationFrame(glide) : 0;
    };
    const follow = span => {
      if (!led) return;
      const view = box === page ? { top: 0, height: innerHeight } : box.getBoundingClientRect(), low = span.getBoundingClientRect().bottom - view.top;
      if (low < view.height * 0.74) return;
      goal = Math.min(box.scrollHeight - box.clientHeight, box.scrollTop + low - view.height * 0.6);
      if (!raf && goal - box.scrollTop > 1) { mine = box.scrollTop; then = performance.now(); raf = requestAnimationFrame(glide); }
    };

    const rest = () => { over = true; t.clear(); off.abort(); eye?.disconnect(); leave(); if (reveal) fade(reveal, false, 300); };
    const stop = () => { if (!alive.delete(stop)) return; rest(); t.end(); };
    const done = (ms, followed = led) => { if (over) return; rest(); t.after(ms, () => { stop(); onDone?.(followed); }); };
    const finish = () => { if (over) return; bloom(words.filter(w => !w.seen), 300); done(300, false); }; // whoever asks for it all reads on from where they are
    const byPart = () => { // paragraphs fade in when they are reached
      later = later.filter(part => part.length);
      if (!later.length) { done(0); return; }
      const first = new Map(later.map(part => [part[0].span, part])); let left = later.length, free = 0;
      const reach = seen => {
        const edge = box === page ? 0 : box.getBoundingClientRect().top, now = performance.now();
        for (const e of seen) {
          if (!e.isIntersecting) continue;
          eye.unobserve(e.target); const part = first.get(e.target), passed = part.at(-1).span.getBoundingClientRect().bottom < edge, wait = passed ? 0 : Math.max(0, free - now);
          if (!passed) free = now + wait + 700;
          t.after(wait, () => { part.forEach(w => { w.seen = true; }); bloom(part, 900); if (!--left) t.after(900, () => done(0)); });
        }
      };
      // the wide margin above: whoever jumps ahead never meets an empty page. Inside a frame it only counts from the document.
      const watch = root => new IntersectionObserver(reach, { root, rootMargin: "1000000px 0px -8% 0px" });
      try { eye = watch(box === page ? document : box); } catch { eye = watch(null); }
      later.forEach(part => eye.observe(part[0].span));
    };
    const next = () => {
      const w = queue[i++]; if (!w) { byPart(); return; }
      w.seen = true; bloom([w], 420); follow(w.span);
      if (i === queue.length && !later.length) done(0); else t.after(w.wait / rate, next);
    };
    alive.add(stop);
    if (reveal) { fade(reveal, false); reveal.addEventListener("click", finish, { signal: off.signal }); }
    if (calm || !words.length) { bloom(words, 400); done(400); return { finish, stop }; }
    for (const type of ["wheel", "touchstart", "mousedown", "keydown"]) addEventListener(type, leave, { signal: off.signal, passive: true });
    sheet.addEventListener("click", finish, { signal: off.signal });
    if (reveal) t.after(3000, () => fade(reveal, true, 400));
    next();
    return { finish, stop };
  }

  /* The seal, when the template gives an empty box for it. */
  function wax(box) {
    const edge = Array.from({ length: 60 }, (_, i) => { const a = i / 60 * Math.PI * 2, r = 46 + 1.7 * Math.sin(3 * a + 1) + 1.3 * Math.sin(5 * a + 2.4) + 0.7 * Math.sin(9 * a); return `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`; }).join("L");
    const heart = app.pals() ? "M50 31L55.2 43.9L69 44.8L58.4 53.7L61.8 67.2L50 59.8L38.2 67.2L41.6 53.7L31 44.8L44.8 43.9Z" : "M50 68C36 58 31 50 31 43.5C31 37 36 33 41 33C45 33 48.3 35.4 50 39C51.700 35.400 55 33 59 33C64 33 69 37 69 43.500C69 50 64 58 50 68Z";
    const over = tag("p", "fl-over", "Чамд бичсэн захидал"), seal = tag("button", "fl-wax"), under = tag("p", "fl-under", "Лацан дээр хуруугаа тавиарай.");
    seal.setAttribute("aria-label", "Захидлыг нээх");
    seal.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="fl-wax" cx=".36" cy=".28" r=".85"><stop offset="0" stop-color="#c2455c"/><stop offset=".42" stop-color="#8e1f34"/><stop offset="1" stop-color="#560d1d"/></radialGradient><radialGradient id="fl-dip" cx=".6" cy=".7" r=".8"><stop offset="0" stop-color="#9d2a40"/><stop offset="1" stop-color="#6d1426"/></radialGradient></defs><path d="M${edge}Z" fill="#1c0410" opacity=".45" transform="translate(0 4)"/><path d="M${edge}Z" fill="url(#fl-wax)"/><circle cx="50" cy="50" r="34.500" fill="url(#fl-dip)"/><circle cx="50" cy="50" r="34.500" fill="none" stroke="#4c0a18" stroke-opacity=".55" stroke-width="1.600"/><circle cx="50.400" cy="50.700" r="35.300" fill="none" stroke="#e88b9b" stroke-opacity=".35" stroke-width=".8"/><path d="${heart}" fill="#4c0a18" opacity=".6" transform="translate(-.7 -.9)"/><path d="${heart}" fill="#e88b9b" opacity=".5" transform="translate(.8 1)"/><path d="${heart}" fill="#93233a"/></svg>`;
    box.classList.add("fl-sealed"); box.style.setProperty("--fl-serif", app.serif); box.replaceChildren(over, seal, under);
    return seal;
  }

  /** Drives the template's own seal and paper. Without seal, one is made inside sealBox together with its words. */
  function letter({ seal, sealBox, card, greet, body, sign, close, reveal, people, text = "", scroller, again = false, onOpen, onClosed }) {
    const t = timeline(), off = new AbortController(), { to = "", from = "" } = people || {}, parts = letterParts(text, to, from);
    let press = null, voice = null, opened = false, closed = false;
    const put = (el, words, on) => { if (!el) return; el.textContent = words; el.classList.toggle("fl-off", !on); };
    put(greet, dearLine(to, app.pals()), parts.greet); put(sign, from, parts.sign); put(close, text.trim() ? "Уншлаа" : "Сонслоо", true); put(reveal, "Бүгдийг харах", true); reveal?.classList.add("fl-reveal");
    body.replaceChildren(); body.classList.add("fl-letter"); if (reveal) fade(reveal, false);
    const stop = () => { if (!alive.delete(stop)) return; t.end(); off.abort(); press?.destroy(); voice?.stop(); if (opened && !closed) app.hush(1, 600); };
    begin("letter", stop);
    const rest = followed => {
      t.after(900, () => {
        if (!sign) return;
        fade(sign, true, 900);
        const left = scroller ? scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop : 0; // the name must not stay hidden under the button; the paper moves for it only while it still follows the voice
        if (followed && parts.sign && left > 1 && left < scroller.clientHeight * 0.5) scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
      });
      t.after(parts.sign ? 2400 : 1500, () => fade(close, true, 600));
    };
    const unfold = () => {
      opened = true; app.hush(0.22, 500); onOpen?.();
      if (sealBox && !again) fade(sealBox, false, 260);
      t.after(again ? 0 : 260, () => {
        if (!again) { const lay = tag("span", "fl-lay", text.trim()); lay.setAttribute("aria-hidden", "true"); body.replaceChildren(lay); } // the paper unfolds at its full size
        sealBox?.classList.add("fl-off"); card.classList.remove("fl-off"); fade(card, true); paper();
        card.animate([{ opacity: 0, transform: calm ? "none" : "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: again ? 400 : 620, easing: "cubic-bezier(.2,.7,.3,1)" });
        if (parseFloat(getComputedStyle(body).fontSize) < 17) body.style.fontSize = "17px";
        card.tabIndex = -1; card.focus({ preventScroll: true }); card.style.outline = "none";
        if (again) { body.textContent = text.trim(); [greet, sign, close].forEach(x => x && fade(x, true)); return; }
        if (greet) t.after(500, () => fade(greet, true, 600));
        t.after(parts.greet ? 1000 : 500, () => { voice = tell(body, text, { scroller, reveal, paper: card, onDone: rest }); });
      });
    };
    close.addEventListener("click", () => {
      if (closed) return;
      closed = true; app.unlock(); app.hush(1, 2400); voice?.stop(); fade(card, false, 420);
      t.after(420, () => { card.classList.add("fl-off"); stop(); onClosed?.(); });
    }, { signal: off.signal });
    if (!again) { if (greet) fade(greet, false); if (sign) fade(sign, false); fade(close, false); card.classList.add("fl-off"); }
    if (again || !(seal || sealBox)) { unfold(); return { stop }; }
    sealBox?.classList.remove("fl-off"); if (sealBox) fade(sealBox, true);
    press = hold(seal || wax(sealBox), { ms: 1400, beats: [0, 560, 1000], onDone: unfold });
    return { stop };
  }

  /* ---------- the last light ---------- */
  /** Every photo rises and becomes stars, the stars a heart, the heart two names. Then silence, and one line.
   *  The night over the template's own scene is as dark as --fl-veil (0..1, set on root) says. */
  function ending({ root, photos = [], him = "", her = "", start = "", actions = [], main, centerY = 0.36, namesY = 0.21, aside = false, onReply, onShown }) {
    const t = timeline(), el = layer(root, "fl-end"), off = new AbortController(), W = el.clientWidth || innerWidth, H = el.clientHeight || innerHeight;
    const veil = tag("i", "fl-veil"), sky = tag("canvas", "fl-sky"), foot = tag("div", "fl-foot"), shade = tag("i", "fl-shade"), days = tag("p", "fl-days"), acts = tag("div", "fl-acts"), row = tag("div");
    const line = dayWords(start)?.line || "", label = starLabel(him, her);
    const wide = p => p && p.complete !== false && (p.readyState ?? 4) > 1 && (p.naturalWidth ?? p.videoWidth ?? p.width) || 0; // half a picture is no picture
    const shots = photos.filter(p => wide(p) > 0).slice(0, 12), n = shots.length, step = Math.min(520, 4000 / n), climb = 1400 + 200 * Math.max(0, 5 - n), P = n ? 600 + (n - 1) * step + climb : 900; // a few photos take their time
    const low = H < 500, size = Math.min(W * 0.52, H * 0.34), phone = W < 640;
    const look = { font: app.serif, centerY: namesY, maxSize: phone ? Math.min(78, W * 0.2) : low ? H * 0.2 : Math.min(138, W * 0.1) }; // the names stand where the opening wrote them
    let shown = false, early = true, resting = null, stars = null; const skies = new Set();
    days.setAttribute("role", "status"); acts.append(row); foot.append(shade, days, acts); el.append(veil, sky, foot);
    [days, shade, acts].forEach(x => fade(x, false)); fade(veil, false); fade(veil, true, 900);
    const makeStars = (canvas, reduced) => { try { const made = createStarNames(canvas, { ...look, reduced, star: () => app.pals() }); skies.add(made); return made; } catch { return null; } };
    const stop = () => { if (!alive.delete(stop)) return; t.end(); off.abort(); skies.forEach(x => x.destroy()); el.remove(); };
    const leave = then => { fade(el, false, 500); t.after(500, stop); latest.ending = null; then?.(); };
    const button = (cls, text, fn) => { const b = tag("button", cls, text); b.addEventListener("click", single(fn), { signal: off.signal }); return b; };
    if (main) acts.prepend(button("fl-cta", main.label, () => main.onClick()));
    else if (onReply) acts.prepend(button("fl-cta", "Хариу бичих", () => onReply()));
    for (const a of actions) row.append(button("fl-small", a.label, () => leave(a.onClick)));

    const say = ms => {
      if (shown) return;
      shown = true; days.textContent = line; if (line) { fade(shade, true, ms); fade(days, true, ms); }
      onShown?.();
      t.after(!line ? 0 : calm ? 1200 : 4500, () => { fade(shade, true, 900); fade(acts, true, 900); });
    };
    /* A picture is copied small before it moves; its pixels are never read. */
    const rise = (photo, k) => {
      const w0 = photo.naturalWidth || photo.videoWidth || photo.width, h0 = photo.naturalHeight || photo.videoHeight || photo.height, c = tag("canvas", "fl-photo");
      const w = Math.min(phone ? 160 : 190, W * (aside ? 0.27 : 0.4), H * (aside ? 0.26 : 0.34) * w0 / h0), h = w * h0 / w0;
      const dx = aside ? (k % 2 ? 1 : -1) * (phone ? 0.345 : 0.28 + (k % 3) * 0.05) : n < 2 ? 0 : (((k + 1) * 0.618 % 1) - 0.5) * 0.56; // aside: two people stand in the middle, no picture crosses their faces
      c.width = Math.round(w * 2); c.height = Math.round(h * 2); c.style.width = w + "px"; c.style.height = h + "px";
      try { c.getContext("2d").drawImage(photo, 0, 0, c.width, c.height); } catch { return; }
      const x0 = W * (0.5 + dx) - w / 2, x1 = W * (0.5 + dx * (aside ? 0.8 : 0.62)) - w / 2, y0 = H * (low ? 0.72 : 0.78) - h / 2, y1 = H * (centerY + (k % 3 - 1) * 0.06) - h / 2, tilt = n < 2 ? 0 : (k * 37 % 9) - 4;
      const at = (x, y, s, r) => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r}deg) scale(${s})`;
      c.style.opacity = "0"; el.insertBefore(c, foot);
      t.after(600 + k * (step - 45), () => {
        note(k, n);
        c.animate([{ transform: at(x0, y0, 1, tilt) }, { transform: at(x1, y1, 0.35, 0) }], { duration: climb, easing: "cubic-bezier(.4,.05,.35,1)", fill: "both" });
        c.animate([{ opacity: 0 }, { opacity: 1, offset: 0.16 }, { opacity: 1, offset: 1 - 400 / climb }, { opacity: 0 }], { duration: climb, fill: "both" });
        t.after(climb - 340, () => stars?.seed((x1 + w / 2) / W, (y1 + h / 2) / H, 46));
        t.after(climb + 20, () => c.remove());
      });
    };
    const settle = ms => { // the names stand finished on a second canvas, the running one goes
      const still = tag("canvas", "fl-sky"), next = (el.insertBefore(still, foot), makeStars(still, true)), old = stars;
      if (label) next?.write(label); else next?.heart({ centerY, size });
      fade(still, false); fade(still, true, ms); fade(sky, false, ms); el.querySelectorAll(".fl-photo").forEach(p => fade(p, false, ms));
      stars = next; t.after(ms, () => old?.destroy());
    };
    const jump = () => { if (shown || calm || early) return; t.clear(); app.hush(0, 600); settle(400); say(400); };

    const swell = () => { beat(); if (!calm) { sky.style.transformOrigin = `50% ${centerY * 100}%`; sky.animate([{ transform: "scale(1)" }, { transform: "scale(1.045)" }, { transform: "scale(1)" }, { transform: "scale(1.02)" }, { transform: "scale(1)" }], { duration: 620, easing: "ease-in-out" }); } };
    try { document.fonts?.load(`600 80px ${app.serif}`, label || "L").catch(() => {}); } catch { /* the names then use the next family */ }
    app.hush(calm ? 0 : 0.6, calm ? 1000 : 600); begin("ending", stop); stars = makeStars(sky, calm);
    el.setAttribute("role", "group"); if (label) el.setAttribute("aria-label", [him, her].filter(Boolean).join(", ")); // names in stars can only be seen
    el.tabIndex = -1; el.focus({ preventScroll: true }); // the Tab key goes on from here
    if (calm) { // heart and names stand there, finished
      const under = tag("canvas", "fl-sky"), names = (el.insertBefore(under, foot), makeStars(under, true));
      stars?.heart({ centerY: label ? centerY + 0.05 : centerY, size: label ? size * 0.7 : size }); names?.write(label);
      swell(); t.after(1200, () => say(400));
      return { stop, pause() { t.hold(true); }, resume() { t.hold(false); } };
    }
    t.after(1200, () => { early = false; }); // the second half of a double tap on «Уншлаа» is not a wish to skip this
    shots.forEach((photo, k) => t.after(k * 45, () => rise(photo, k))); // copied one by one, so no frame carries all of them
    t.after(P, () => stars?.heart({ centerY, size }));
    t.after(P + 1900, swell);
    t.after(P + 3200, () => { if (label) stars?.write(label); });
    t.after(P + 5600, () => stars?.launch(0.5, centerY + 0.05, { scale: phone ? 1.15 : low ? 0.9 : 1.6 }));
    t.after(P + 6600, () => app.hush(0, 2500));
    t.after(P + 9300, () => stars?.pause()); // even the stars hold still before the line
    t.after(P + 11500, () => say(1200));
    t.after(P + 12700, () => stars?.resume());
    el.addEventListener("click", jump, { signal: off.signal });
    document.addEventListener("keydown", e => { if (!e.repeat && ["Enter", " ", "Escape"].includes(e.key)) jump(); }, { signal: off.signal });
    return {
      stop,
      pause() { if (resting) return; t.hold(true); stars?.pause(); resting = el.getAnimations({ subtree: true }).filter(a => a.playState === "running"); resting.forEach(a => a.pause()); },
      resume() { if (!resting) return; t.hold(false); stars?.resume(); resting.forEach(a => a.play()); resting = null; }
    };
  }

  /* ---------- the answer ---------- */
  /** One line back, drawn on a picture of the lit palace. `to` received the gift, so `to` writes it. Nothing is stored or sent from here. */
  function reply({ root, to = "" }) {
    if (alive.has(latest.reply)) return { close: latest.reply }; // it is open already
    const el = layer(root, "fl-reply"), off = new AbortController(), before = document.activeElement;
    const listen = (node, type, fn) => node.addEventListener(type, fn, { signal: off.signal });
    const shot = tag("div", "fl-shot"), img = tag("img"), sheet = tag("div", "fl-sheet"), list = tag("div"), own = tag("textarea", "fl-own fl-off"), small = tag("p", "fl-note", "Дэргэд чинь байвал шууд л хэлчихээрэй.");
    const send = tag("div", "fl-send"), later = tag("button", "fl-small", "Дараа"), go = tag("button", "fl-cta"), copy = tag("button", "fl-cta fl-off", "Үгийг нь хуулах");
    const canShare = (() => { try { return Boolean(navigator.share && navigator.canShare?.({ files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] })); } catch { return false; } })();
    let words = "", file = null, turn = 0, typing = 0, palace = null, sharing = false;
    const close = () => { if (!alive.delete(close)) return; off.abort(); clearTimeout(typing); fade(el, false, 300); setTimeout(() => el.remove(), 320); before?.focus?.({ preventScroll: true }); };

    const picture = () => palace ||= new Promise(done => {
      if (location.origin === "null") { done(null); return; } // an exported file may not draw it
      const p = new Image(); p.onload = () => done(p); p.onerror = () => done(null); setTimeout(() => done(null), 4000); p.src = typeof app.palace === "function" ? app.palace() : app.palace; // friends have a table of their own
    });
    async function draw(text) {
      const back = await picture(), c = tag("canvas"), W = c.width = 1080, H = c.height = 1350, x = c.getContext("2d"), pad = 100;
      try { await Promise.race([document.fonts.load(`500 60px ${app.serif}`, text), new Promise(r => setTimeout(r, 1500))]); } catch { /* the next family */ }
      const paint = withPalace => {
        const sky = x.createLinearGradient(0, 0, 0, H); [[0, "#070418"], [0.5, "#1a1036"], [0.78, "#33193f"], [1, "#140a26"]].forEach(([at, colour]) => sky.addColorStop(at, colour));
        x.fillStyle = sky; x.fillRect(0, 0, W, H);
        if (withPalace) { const h = W * back.naturalHeight / back.naturalWidth; x.drawImage(back, 0, -h * 0.168, W, h); }
        else for (let i = 0; i < 90; i++) { x.globalAlpha = 0.25 + (i * 7 % 10) / 14; x.fillStyle = "#ffe9c4"; x.beginPath(); x.arc((i * 397) % W, (i * 211) % 760, 0.8 + (i % 4) * 0.55, 0, 7); x.fill(); }
        x.globalAlpha = 1; const dusk = x.createLinearGradient(0, 640, 0, H); [[0, 0], [0.24, 0.72], [0.45, 0.92], [1, 0.97]].forEach(([at, a]) => dusk.addColorStop(at, `rgba(10,5,26,${a})`));
        x.fillStyle = dusk; x.fillRect(0, 640, W, H - 640);
        let px = 78, rows = [];
        for (; px > 40; px -= 2) { // the largest letters that still fit
          x.font = `500 ${px}px ${app.serif}`; rows = [""];
          for (const w of text.split(/\s+/)) {
            const longer = (rows.at(-1) + " " + w).trim(); if (!rows.at(-1) || x.measureText(longer).width <= W - pad * 2) rows[rows.length - 1] = longer; else rows.push(w);
            if (px < 46) while (x.measureText(rows.at(-1)).width > W - pad * 2) { // one endless word is broken, not squeezed
              const all = [...rows.at(-1)]; let n = all.length - 1; while (n > 1 && x.measureText(all.slice(0, n).join("")).width > W - pad * 2) n--;
              rows.splice(-1, 1, all.slice(0, n).join(""), all.slice(n).join(""));
            }
          }
          if (rows.length * px * 1.28 < 300 && rows.every(r => x.measureText(r).width <= W - pad * 2)) break;
        }
        x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff3da";
        const mid = 1020; rows.forEach((r, i) => x.fillText(r, W / 2, mid + (i - (rows.length - 1) / 2) * px * 1.28, W - pad));
        const now = new Date(), date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join(".");
        x.fillStyle = "#e8c38e"; x.font = `600 42px ${app.serif}`; x.font = `600 ${between(42 * (W - pad) / x.measureText(to || " ").width, 26, 42)}px ${app.serif}`; if (to) x.fillText(to, W / 2, 1222, W - pad);
        x.fillStyle = "rgba(248,236,220,.7)"; x.font = `500 30px ${app.serif}`; x.fillText(date, W / 2, to ? 1274 : 1236);
      };
      const save = () => new Promise(done => c.toBlob(done, "image/jpeg", 0.9));
      paint(back); let blob, url;
      try { url = c.toDataURL("image/jpeg", 0.9); blob = await save(); } catch { c.width = W; paint(null); url = c.toDataURL("image/jpeg", 0.9); blob = await save(); }
      return { url, file: blob && new File([blob], "hariu.jpg", { type: "image/jpeg" }) };
    }

    const choose = text => { // the picture is ready before the button is, so sharing stays inside the tap
      const mine = ++turn; words = text.trim(); file = null; go.disabled = true;
      if (!words) { fade(img, false, 200); return; }
      draw(words).then(made => {
        if (mine !== turn || off.signal.aborted) return;
        file = made.file; img.src = made.url; img.alt = words; go.disabled = false; fade(img, true, 300);
      });
    };
    const keep = "Зураг дээр удаан дараад хадгалаарай.";
    const show = () => { // no share sheet here: the picture itself, to be kept by hand
      el.classList.add("fl-made"); [list, own, go].forEach(x => x.classList.add("fl-off")); copy.classList.remove("fl-off");
      small.textContent = keep; copy.focus({ preventScroll: true });
    };
    const picks = ["Баярлалаа. Бүгдийг нь үзлээ.", "Юу гэж хэлэхээ мэдэхгүй байна.", "Уншлаа. Уулзаад ярья.", "Санаж байна.", "Өөрөө бичих"].map((text, i, all) => {
      const b = tag("button", "fl-pick", text), free = i === all.length - 1; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false");
      listen(b, "click", () => {
        picks.forEach(p => p.setAttribute("aria-checked", String(p === b))); own.classList.toggle("fl-off", !free);
        clearTimeout(typing); choose(free ? own.value : text); if (free) own.focus();
      });
      list.append(b); return b;
    });
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Хариуд нь нэг үг хэлэх үү?");
    list.setAttribute("role", "radiogroup"); own.maxLength = 140; own.setAttribute("aria-label", "Өөрөө бичих"); go.textContent = canShare ? "Илгээх" : "Зураг болгох"; go.disabled = true;
    listen(own, "input", () => { clearTimeout(typing); go.disabled = true; typing = setTimeout(() => choose(own.value), 350); });
    listen(go, "click", () => {
      if (!file || sharing) return;
      if (!canShare) { show(); return; }
      sharing = true; navigator.share({ files: [file] }).then(close, e => { sharing = false; if (e?.name !== "AbortError") show(); });
    });
    listen(copy, "click", async () => {
      try { await navigator.clipboard.writeText(words); small.textContent = "Хуулчихлаа. Одоо илгээхэд бэлэн."; }
      catch { small.textContent = keep; own.value = words; own.readOnly = true; own.classList.remove("fl-off"); own.focus(); own.select(); }
    });
    listen(later, "click", close); listen(shot, "click", e => { if (e.target === shot && !el.classList.contains("fl-made")) close(); });
    listen(el, "keydown", e => { // the keys stay inside the sheet; up and down go through the lines
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], at = picks.indexOf(document.activeElement);
      if (step && at >= 0) { e.preventDefault(); picks[(at + step + picks.length) % picks.length].focus(); }
      if (e.key !== "Tab") return;
      const stops = [...picks, own, later, go, copy].filter(x => !x.disabled && x.getClientRects().length), edge = e.shiftKey ? stops[0] : stops.at(-1);
      if (document.activeElement === edge || !stops.includes(document.activeElement)) { e.preventDefault(); (e.shiftKey ? stops.at(-1) : stops[0])?.focus(); }
    });
    listen(document, "keydown", e => { if (e.key === "Escape") close(); });
    sheet.style.pointerEvents = shot.style.pointerEvents = "none"; setTimeout(() => { sheet.style.pointerEvents = shot.style.pointerEvents = ""; }, 420); // a double tap on «Хариу бичих» must not choose a line
    shot.append(img); fade(img, false); send.append(later, go, copy); sheet.append(tag("h2", "", "Хариуд нь нэг үг хэлэх үү?"), list, own, small, send); el.append(shot, sheet);
    begin("reply", close); fade(el, false); fade(el, true, 300);
    if (!calm) sheet.animate([{ transform: "translateY(40px)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.7,.3,1)" });
    picks[0].focus({ preventScroll: true }); picture();
    return { close };
  }

  /* ---------- the film of a world opening ---------- */
  /**
   * A short silent film between two still pictures. touch(p) lets a resting finger carry it to `hold` seconds, play(done) runs it to its end.
   * A phone that will not play it, reduced motion and an exported file all get done() at once: the still pictures then dissolve into each other.
   */
  function film(video, name, hold = 0.7) {
    let ready = false, dead = calm || !video?.play, playing = false, want = 0, woken = false, over = null, late = 0;
    const end = () => { clearTimeout(late); const then = over; over = null; playing = false; then?.(); };
    const seek = () => { if (ready && !playing && !video.seeking && Math.abs(video.currentTime - want) > 0.03) video.currentTime = want; };
    if (!dead) {
      video.muted = true; video.playsInline = true; video.preload = "auto";
      video.addEventListener("loadeddata", () => { ready = true; seek(); });
      video.addEventListener("seeked", seek); video.addEventListener("ended", end);
      video.addEventListener("error", () => { dead = true; video.style.visibility = "hidden"; end(); });
      video.src = `/videos/${name}-${innerWidth / innerHeight <= 0.8 ? "tall" : "wide"}.mp4`;
    }
    /** Some phones load nothing before the first touch: a play that is stopped at once wakes them. */
    const wake = () => { if (woken || dead) return; woken = true; video.play().then(() => { if (!playing) { video.pause(); seek(); } }, () => {}); };
    return {
      touch(p) { if (dead || playing) return; want = p * hold; wake(); seek(); },
      play(done) {
        over = done; if (dead) { end(); return; }
        playing = true; const from = video.currentTime;
        video.play().catch(() => { dead = true; end(); });
        late = setTimeout(() => { if (video.currentTime <= from + 0.02) { dead = true; video.pause(); end(); } else late = setTimeout(end, 6000); }, 900);
      },
      rewind() { over = null; clearTimeout(late); playing = false; want = 0; if (!dead) { video.pause(); if (ready) video.currentTime = 0; } }
    };
  }

  return { film, beat, note, paper, hold, opening, letter, tell, ending, reply, destroy() { [...alive].forEach(stop => stop()); alive.clear(); gone.abort(); gone = new AbortController(); } };
}

/**
 * The sound of the clips: one level for all of them, kept on this device. A clip starts well below full, and a slider makes it louder or softer.
 * iPhone and iPad ignore video.volume, so there a clip goes through a gain of its own audio context, but only once it is known to be readable
 * (a clip from another address without CORS would fall silent). `muted` stays the on/off switch everywhere.
 */
export function createFilmSound({ start = 0.6, key = "lamour-film-volume" } = {}) {
  let level = start, ctx = null;
  try { const kept = parseFloat(localStorage.getItem(key)); if (kept > 0 && kept <= 1) level = kept; } catch { /* private window */ }
  const probe = document.createElement("video"); probe.volume = 0.5;
  const fixed = probe.volume !== 0.5, clips = new WeakMap(), sliders = [];
  const wake = () => { if (ctx && ctx.state !== "running") ctx.resume().catch(() => {}); };
  if (fixed) {
    for (const name of ["touchend", "pointerup", "click"]) addEventListener(name, wake, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
  }
  if (!document.getElementById("film-vol-css")) {
    const css = document.createElement("style"), dot = "box-sizing:border-box;width:18px;height:18px;border:0;border-radius:50%;background:#f7e6b8;box-shadow:0 1px 6px rgba(8,3,10,.7)"; css.id = "film-vol-css";
    const line = "height:4px;border-radius:2px;background:linear-gradient(90deg,#f2dca6 calc(9px + (100% - 18px)*var(--v,.6)),rgba(248,236,220,.34) 0);box-shadow:0 0 5px rgba(8,3,10,.55)";
    css.textContent = `.film-vol{-webkit-appearance:none;appearance:none;box-sizing:border-box;flex:0 1 124px;width:124px;min-width:60px;height:44px;margin:0;padding:0;border:0;background:none;cursor:pointer;touch-action:none;pointer-events:auto}
.film-vol::-webkit-slider-runnable-track{${line}}.film-vol::-moz-range-track{${line}}
.film-vol::-webkit-slider-thumb{-webkit-appearance:none;margin-top:-7px;${dot}}.film-vol::-moz-range-thumb{${dot}}
.film-vol:focus{outline:none}.film-vol:focus-visible{outline:2px solid #f2dca6;outline-offset:-6px;border-radius:12px}
.film-vol:disabled{opacity:.4}:is(.hidden,[hidden])+.film-vol{display:none}`;
    document.head.append(css);
  }
  const readable = el => el.readyState > 0 && (el.crossOrigin === "anonymous" || /^(blob|data):/.test(el.currentSrc || el.src));
  /** The loudness of one clip, 0 to 1. */
  function put(el, loud) {
    if (!fixed) { if (el.volume !== loud) el.volume = loud; return; }
    let clip = clips.get(el);
    if (!clip) {
      clips.set(el, clip = { loud, gain: null, set() { if (this.gain) this.gain.gain.value = el.muted ? 0 : this.loud; else this.wire(); }, wire() {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        ctx ??= new AC();
        if (ctx.state !== "running") { ctx.resume().then(() => { if (!this.gain && ctx.state === "running") this.wire(); }, () => {}); return; }
        if (!readable(el)) return;
        try { const from = ctx.createMediaElementSource(el), gain = ctx.createGain(); from.connect(gain).connect(ctx.destination); this.gain = gain; this.set(); } catch { this.wire = () => {}; }
      } });
      for (const name of ["volumechange", "loadedmetadata", "playing"]) el.addEventListener(name, () => clip.set());
    }
    clip.loud = loud; clip.set();
  }
  const own = el => put(el, level * level); // the ear hears the square of the slider as an even step
  function sync() {
    for (const { range, clip } of sliders) {
      const el = clip(), v = el && !el.muted ? level : 0;
      range.value = String(Math.round(v * 100)); range.style.setProperty("--v", String(v)); range.setAttribute("aria-valuetext", Math.round(v * 100) + "%");
    }
  }
  return {
    fixed, put, sync,
    /** A clip begins: heard at the kept level, unless silence is wanted. */
    begin(el, heard = true) { el.muted = !heard || !level; own(el); sync(); },
    /** The speaker button. Returns whether the clip is heard now. */
    toggle(el) { const heard = el.muted || !level; if (heard && !level) level = start; el.muted = !heard; own(el); sync(); return heard; },
    /** An <input type="range" min="0" max="100"> for the clip that clip() names. */
    slider(range, clip, moved) {
      let ran = false;
      sliders.push({ range, clip });
      range.addEventListener("input", () => {
        const el = clip(); level = range.value / 100;
        if (level) try { localStorage.setItem(key, String(level)); } catch { /* private window */ }
        if (el) { ran ||= !el.paused; el.muted = !level; own(el); }
        sync(); moved?.(el);
      });
      range.addEventListener("change", () => { const el = clip(); if (ran && el?.paused) el.play().catch(() => {}); ran = false; }); // a phone may stop a clip that gets its sound back under a moving finger
      for (const name of ["pointerdown", "touchstart", "touchmove"]) range.addEventListener(name, e => e.stopPropagation(), { passive: true }); // the finger moves the slider, not the photo
      range.addEventListener("keydown", e => { if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation(); });
      sync();
    }
  };
}
