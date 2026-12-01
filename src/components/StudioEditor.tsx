"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Tier, Role, MuseumData, Frame, Sculpture, Look } from "@/lib/schema";
import QPayCheckout from "./QPayCheckout";
import QRGiftCard from "./QRGiftCard";
import LamourLogo from "./LamourLogo";
import { clearStoredStudio, editLink, loadStoredStudio, saveStoredStudio } from "@/lib/studio-storage";

function newEditToken(): string {
  // 26 chars from an unambiguous 32-letter alphabet (130 bits), from the CSPRNG. Tokens made earlier
  // (10 chars, ~50 bits) keep working.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(26));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

const DEFAULT_LOOK: Look = {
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

const SKIN_SWATCHES = [
  { hex: "#f4d6c2", label: "Цайвар шаазан" },
  { hex: "#ebbf9f", label: "Дулаан цайвар" },
  { hex: "#d9a27c", label: "Алтлаг бор" },
  { hex: "#b47a55", label: "Бор хүрэн" },
  { hex: "#8a5638", label: "Гүн бор" },
];

const HAIR_SWATCHES = [
  { hex: "#17110f", label: "Гүн хар" },
  { hex: "#3a2418", label: "Хар хүрэн" },
  { hex: "#6b4326", label: "Туулайн бор" },
  { hex: "#a8784a", label: "Алтлаг шаргал" },
  { hex: "#d9b57e", label: "Цайвар шаргал" },
];

const EYE_SWATCHES = [
  { hex: "#3d2213", label: "Гүн бор" },
  { hex: "#6d4528", label: "Зөгийн бал" },
  { hex: "#2a4f78", label: "Тэнгэрийн хөх" },
  { hex: "#28543d", label: "Маргад ногоон" },
  { hex: "#525a66", label: "Саарал мөнгөлөг" },
];

const SUIT_SWATCHES = [
  { hex: "#161a26", label: "Шөнийн хөх" },
  { hex: "#0b0b0e", label: "Сонгодог хар" },
  { hex: "#2d2f35", label: "Саарал бал" },
  { hex: "#1d2950", label: "Хааны хөх" },
  { hex: "#4a1020", label: "Дарсны хүрэн" },
  { hex: "#efe8dc", label: "Цагаан ясан" },
];

const DRESS_SWATCHES = [
  { hex: "#7d1530", label: "Бургунди" },
  { hex: "#b0102e", label: "Скарлет улаан" },
  { hex: "#e8a3b4", label: "Цэцгэн ягаан" },
  { hex: "#e9cfa4", label: "Шампань алт" },
  { hex: "#f4eee4", label: "Сүйт бүсгүйн цагаан" },
  { hex: "#0f5c46", label: "Маргад ногоон" },
  { hex: "#1c2a4f", label: "Оддын хөх" },
  { hex: "#5b2a6e", label: "Хатан ягаан" },
];

const LIP_SWATCHES = [
  { hex: "#c8536a", label: "Сонгодог сарнай" },
  { hex: "#9e1c36", label: "Рубин улаан" },
  { hex: "#d47f86", label: "Зөөлөн ягаан" },
  { hex: "#6d1c34", label: "Дарсны гүн" },
];

const BROW_OPTIONS = ["Нуман", "Шулуун", "Өтгөн тод", "Өндөр нум"];
const HAIR_STYLE_HIM = ["Хойш самнасан", "Хажуу хагалбар", "Богино цэвэр", "Долгионтой"];
const HAIR_STYLE_HER = ["Урт долгион", "Шуусан үс", "Богино каре", "Шулуун урт"];

function ColorSwatchPicker({
  label,
  swatches,
  value,
  onChange,
}: {
  label: string;
  swatches: { hex: string; label: string }[];
  value: number;
  onChange: (idx: number) => void;
}) {
  const active = swatches[value] ?? swatches[0];
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-medium text-[#e3c2ba]">{label}</span>
        <span className="text-[10px] text-[#d9b872] truncate">{active?.label}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {swatches.map((sw, idx) => {
          const selected = value === idx;
          return (
            <button
              key={idx}
              type="button"
              title={sw.label}
              aria-label={`${label}: ${sw.label}`}
              onClick={() => onChange(idx)}
              className={`group relative w-8 h-8 rounded-full transition-all flex items-center justify-center ${
                selected
                  ? "ring-2 ring-[#d9b872] ring-offset-2 ring-offset-[#1d090d] scale-110 shadow-[0_0_12px_rgba(217,184,114,0.45)]"
                  : "border border-white/25 hover:scale-105 hover:border-white/60"
              }`}
              style={{ backgroundColor: sw.hex }}
            >
              {selected && (
                <span className="w-2.5 h-2.5 rounded-full bg-white/90 shadow-[0_1px_3px_rgba(0,0,0,0.75)]" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StyleOptionPicker({
  label,
  options,
  value,
  onChange,
  variant = "hair",
}: {
  label: string;
  options: string[];
  value: number;
  onChange: (idx: number) => void;
  variant?: "hair" | "brow";
}) {
  return (
    <div>
      <div className="text-[11px] font-medium text-[#e3c2ba] mb-2">{label}</div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {options.map((opt, idx) => {
          const selected = value === idx;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onChange(idx)}
              className={`px-2 py-2 border text-[11px] font-medium transition-all flex flex-col items-center gap-1 text-center ${
                selected
                  ? "border-[#d9b872] bg-[#d9b872]/15 text-[#f4ede1] shadow-[0_0_10px_rgba(217,184,114,0.2)]"
                  : "border-white/10 bg-white/[0.03] text-[#b39a93] hover:border-white/25 hover:text-[#f4ede1]"
              }`}
            >
              {variant === "brow" ? (
                <svg viewBox="0 0 36 12" className="w-7 h-2.5" fill="none">
                  <path
                    d={
                      idx === 0
                        ? "M4 8 Q18 2 32 8"
                        : idx === 1
                          ? "M4 6 L32 5.5"
                          : idx === 2
                            ? "M4 7.5 Q18 3.5 32 7.5"
                            : "M4 9 Q20 1 32 7"
                    }
                    stroke="currentColor"
                    strokeWidth={idx === 2 ? "3" : "1.9"}
                    strokeLinecap="round"
                  />
                </svg>
              ) : null}
              <span className="leading-tight">{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const DEFAULT_SCULPT: Sculpture[] = [
  {
    title: "Анхны харц",
    sub: "Төв Танхим",
    desc: "Хоёр биеэ анх олж харсан тэр л мөчөөс бидний үлгэр эхэлсэн билээ.",
  },
  {
    title: "Хамтын амлалт",
    sub: "Хайрын танхим",
    desc: "Бие биенээ хайрлаж, ямар ч үед хамтдаа байна гэсэн чин сэтгэлийн амлалт.",
  },
  {
    title: "Сарны бүжиг",
    sub: "Сарны дэнж",
    desc: "Одод түгсэн тэнгэрийн дор хоёулхнаа эргэлдэн бүжсэн үдэш.",
  },
];

const LETTER_PRESETS = [
  {
    label: "Сонгодог гүн хайр",
    text: "Хайрт минь, чамтай учирсан тэр өдрөөс хойш миний өдөр хоног бүр илүү гэгээлэг, илүү утга учиртай болсон. Энэхүү музей бол бид хоёрын хамтын нандин түүх, чин сэтгэлийн амлалт билээ. Үргэлж дэргэд минь байж, намайг хайрладагт баярлалаа. Үүрд хамтдаа байя, хайртай шүү.",
  },
  {
    label: "Тэмдэглэлт ой & Талархал",
    text: "Хамтдаа өнгөрүүлсэн хором мөч бүхэн миний хувьд амьдралын хамгийн нандин бэлэг байлаа. Инээд баясал, сорилт бэрхшээл бүрийг гар гараасаа хөтлөлцөн давсаар өнөөдрийг хүрчээ. Чамдаа баярлалаа, бидний хайр жил бүр улам гүнзгийрнэ гэдэгт итгэлтэй байна.",
  },
  {
    label: "Хол зайн хайр",
    text: "Хоёр бие маань орон зайн хувьд хол байгаа ч сэтгэл зүрх минь үргэлж чиний дэргэд цохилж байна. Энэ дижитал музей бол бид хоёрын хэзээ ч орж болзож болох бидний хувийн орон зай юм. Удахгүй уулзах тэр л жаргалтай өдрийг тэсэн ядан хүлээж байна.",
  },
  {
    label: "Хөгжилтэй & өхөөрдсөн үгс",
    text: "Энэ ертөнц дээрх хамгийн эгдүүтэй, заримдаа жаахан зөрүүд, гэхдээ хамгийн хайр татам хүндээ зориулав! Чи минь байхгүй бол миний өдрүүд ямар уйтгартай байх байсныг төсөөлөхийн ч аргагүй. Үргэлж намайг инээлгэдэгт баярлалаа, чамдаа хязгааргүй хайртай!",
  },
];

const FINE_ART_PRESETS = [
  { title: "Анхны харц", desc: "Хоёр биеэ анх олж харсан тэр л мөчөөс бидний үлгэр эхэлсэн билээ." },
  { title: "Нар жаргах мөч", desc: "Алтан шаргал туяанд хоёулхнаа сууж, ирээдүйгээ ярилцсан дулаахан орой." },
  { title: "Сарны гэрэлт болзоо", desc: "Одод түгсэн шөнийн тэнгэрийн дор цаг хугацааг мартан алхсан нандин мөч." },
  { title: "Мөнхийн тэврэлт", desc: "Ямар ч салхи шуургатай өдөр байсан чиний тэвэрт амар амгаланг олдог." },
  { title: "Хамтдаа уусан кофе", desc: "Энгийн нэгэн өглөө ч чиний инээмсэглэлээр дэлхий ертөнц гэрэлтдэг." },
  { title: "Зүрхний эгшиг", desc: "Төгөлдөр хуурын намуухан ая шиг зөөлөн, үнэнч бидний хайр." },
  { title: "Цэцгэн дундах дурсамж", desc: "Амьдралын минь замд хамгийн үзэсгэлэнтэй цэцэг болон дэлбээлсэн чамдаа." },
  { title: "Инээд дүүрэн хором", desc: "Нүд рүү чинь хараад өөрийн эрхгүй инээмсэглэдэг тэр л мэдрэмж." },
  { title: "Хамтын амлалт", desc: "Хэзээ ч бие биенээ орхихгүй, үргэлж гараас чинь чанга атгах чин сэтгэлийн амлалт." },
  { title: "Оддын доорх вальс", desc: "Хоёр зүрх нэгэн хэмнэлээр цохилох тэр л ид шидийн агшин." },
  { title: "Сэтгэлийн аялгуу", desc: "Үгээр илэрхийлэмгүй нандин бүхнийг дурсамжийн хананд сийлэв." },
  { title: "Бидний түүх үргэлжилнэ", desc: "Өнгөрсөн бүхэн сайхан байсан бол ирээдүй маань түүнээс ч илүү гайхалтай байх болно." },
];

const TIER_CARDS: { id: Tier; kind: string; name: string; blurb: string }[] = [
  { id: "1d", kind: "1D", name: "Дурсамжийн цомог", blurb: "Доош гүйлгэдэг дөрвөн танхим, 12 дурсамж, лацтай захидал." },
  { id: "2d", kind: "2D", name: "Үлгэрийн музей", blurb: "Та хоёрын дүр хамт алхаж, вальс бүжиглэнэ. Хоёулаа зэрэг орно." },
  { id: "3d", kind: "3D", name: "Гурван хэмжээст ордон", blurb: "Дотор нь чөлөөтэй алхах бүрэн 3D ордон. Хоёулаа зэрэг орно." },
];

function createDefaultFrames(): Frame[] {
  const titles = [
    "Бидний анхны болзоо", "Хамтдаа уусан анхны кофе", "Инээд дүүрэн өдөр",
    "Анхны аялал", "Мартагдашгүй нар жаргалт", "Хамтдаа давсан сорилт",
    "Гэнэтийн бэлэг", "Зуны оройн зугаалга", "Хамгийн дуртай дурсамж",
    "Шинэ оны үдэш", "Бие биенээ ойлгосон өдөр", "Ирээдүйн мөрөөдөл",
  ];
  return Array.from({ length: 12 }, (_, i) => ({
    title: titles[i] || `Дурсамж #${i + 1}`,
    date: "2024-01-01",
    desc: "Энэ өдөр бидний хувьд хамгийн нандин, дулаахан өдрүүдийн нэг байсан юм.",
    mediaType: null,
    mediaUrl: "",
  }));
}

function cyrillicToLatinSlug(text: string): string {
  const map: Record<string, string> = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "ye", ё: "yo", ж: "j", з: "z",
    и: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", ө: "u", п: "p",
    р: "r", с: "s", т: "t", у: "u", ү: "u", ф: "f", х: "kh", ц: "ts", ч: "ch",
    ш: "sh", щ: "sh", ъ: "", ы: "y", ь: "i", э: "e", ю: "yu", я: "ya",
  };
  return text
    .toLowerCase()
    .split("")
    .map((c) => map[c] ?? c)
    .join("")
    .replace(/[^a-z0-9]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export default function StudioEditor({
  initialTier = "2d",
  initialHim = "Бат",
  initialHer = "Сараа",
}: {
  initialTier?: Tier;
  initialHim?: string;
  initialHer?: string;
}) {
  const [step, setStep] = useState<number>(1);
  const [mobileTab, setMobileTab] = useState<"edit" | "preview">("edit");
  const [avatarTab, setAvatarTab] = useState<"him" | "her">("him");
  const [previewZoom, setPreviewZoom] = useState<"body" | "face" | "museum">("body");
  // the preview fills the window itself: iPhone Safari has no element full screen, and embedded browsers block it
  const [previewFull, setPreviewFull] = useState(false);
  useEffect(() => {
    if (!previewFull) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPreviewFull(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewFull]);
  const [uploadingFrames, setUploadingFrames] = useState<Record<number, number>>({});
  const [localPreviews, setLocalPreviews] = useState<Record<number, { url: string; type: "image" | "video" }>>({});
  const [editToken, setEditToken] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [isPublished, setIsPublished] = useState<boolean>(false);
  const [publishedSlug, setPublishedSlug] = useState<string>("");

  const [draft, setDraft] = useState<MuseumData>(() => {
    const defaultSlug =
      initialHim && initialHer
        ? `${cyrillicToLatinSlug(initialHim)}-${cyrillicToLatinSlug(initialHer)}`
        : "";
    return {
      v: 2,
      id: `mus_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      tier: initialTier,
      slug: defaultSlug,
      him: initialHim || "Бат",
      her: initialHer || "Сараа",
      start: "2024-01-01",
      letter:
        "Хайрт минь, чамтай учирсан тэр өдрөөс хойш миний ертөнц илүү тод, өнгөлөг болсон. Энэхүү музей бол бидний хамтын дурсамжийн нандин орон зай билээ. Үргэлж хамтдаа байж, хамтдаа хөгширцгөөе. Хайртай шүү.",
      creatorRole: "him",
      giftMode: false,
      look: DEFAULT_LOOK,
      frames: createDefaultFrames(),
      sculpt: DEFAULT_SCULPT,
    };
  });

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const draftRef = useRef<MuseumData>(draft);
  draftRef.current = draft;

  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  function notify(kind: "ok" | "error", text: string) {
    setNotice({ kind, text });
  }
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), notice.kind === "error" ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [notice]);

  // Restore work: from a private edit link (any device), else from this browser, else start fresh.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const linkId = params.get("m");
      const linkToken = new URLSearchParams(window.location.hash.slice(1)).get("t");
      // Drop one-shot parameters and the edit token from the address bar; a refresh resumes from this browser's copy.
      window.history.replaceState(null, "", "/create");

      if (linkId && linkToken) {
        try {
          const res = await fetch(`/api/museum?id=${encodeURIComponent(linkId)}`, { headers: { "x-edit-token": linkToken } });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Музейг нээж чадсангүй.");
          if (cancelled) return;
          setDraft(data.draft);
          setEditToken(linkToken);
          if (data.published) {
            setIsPublished(true);
            setPublishedSlug(data.published.slug);
            setStep(3);
          }
          setHydrated(true);
          return;
        } catch (err) {
          if (cancelled) return;
          notify("error", err instanceof Error ? err.message : "Музейг нээж чадсангүй.");
        }
      }

      const stored = params.get("new") ? null : loadStoredStudio();

      if (stored) {
        setDraft(stored.draft);
        setEditToken(stored.editToken);
        setPhone(stored.phone);
        setEmail(stored.email);
        setStep(Math.min(5, Math.max(1, stored.step)));
        if (stored.publishedSlug) {
          setIsPublished(true);
          setPublishedSlug(stored.publishedSlug);
        }
      } else {
        setEditToken(newEditToken());
      }
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Autosave to this browser so a refresh or closed tab never loses the museum.
  useEffect(() => {
    if (!hydrated || !editToken) return;
    const t = setTimeout(() => {
      saveStoredStudio({ draft, editToken, phone, email, step, publishedSlug: isPublished ? publishedSlug || draft.slug : null, savedAt: Date.now() });
    }, 400);
    return () => clearTimeout(t);
  }, [hydrated, draft, editToken, phone, email, step, isPublished, publishedSlug]);

  function startOver() {
    if (!window.confirm("Энэ төхөөрөмж дээрх ноорогийг орхиж, шинэ музей эхлүүлэх үү?")) return;
    clearStoredStudio();
    window.location.assign("/create?new=1");
  }

  function postDraft(data: MuseumData) {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: "lamour-data", data }, window.location.origin);
  }

  function postStudio(curStep: number, zoom: "body" | "face" | "museum", tier: Tier) {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const activeAvatar = curStep === 2 && tier !== "1d" && zoom !== "museum";
    win.postMessage(
      {
        type: "lamour-studio",
        mode: activeAvatar ? "avatar" : "museum",
        zoom: zoom === "face" ? "face" : "body",
      },
      window.location.origin
    );
  }

  const studioStateRef = useRef({ step, previewZoom, tier: draft.tier });
  studioStateRef.current = { step, previewZoom, tier: draft.tier };

  // PostMessage bridge with iframe (mounted once)
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.type === "lamour-ready") {
        postDraft(draftRef.current);
        const s = studioStateRef.current;
        postStudio(s.step, s.previewZoom, s.tier);
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  // Auto-switch iframe between closeup hand-holding couple view (Step 2) and full museum view
  useEffect(() => {
    if (step === 2 && previewZoom === "museum") {
      setPreviewZoom("body");
      return;
    }
    postStudio(step, previewZoom, draft.tier);
  }, [step, previewZoom, draft.tier]);

  // Debounce live preview updates while typing so WebGL/Canvas preview stays smooth
  useEffect(() => {
    const timer = setTimeout(() => postDraft(draft), 180);
    return () => clearTimeout(timer);
  }, [draft]);

  async function uploadSingleFile(index: number, file: File) {
    const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
    const localUrl = URL.createObjectURL(file);
    setLocalPreviews((prev) => {
      if (prev[index]?.url) URL.revokeObjectURL(prev[index].url);
      return { ...prev, [index]: { url: localUrl, type: isVideo ? "video" : "image" } };
    });
    setUploadingFrames((prev) => ({ ...prev, [index]: 8 }));

    try {
      let uploadFile = file;
      if (!isVideo && file.type.startsWith("image/")) {
        uploadFile = await compressImageToWebP(file, 1280);
      }


      const data = await new Promise<{ url: string; mediaType: "image" | "video" }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/upload");
        // the file itself is the body, so the server can stream it instead of buffering a form
        xhr.setRequestHeader("x-museum-id", draft.id);
        xhr.setRequestHeader("x-edit-token", editToken);
        xhr.setRequestHeader("x-file-name", encodeURIComponent(uploadFile.name || ""));
        if (uploadFile.type) xhr.setRequestHeader("content-type", uploadFile.type);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.min(95, Math.max(8, Math.round((ev.loaded / ev.total) * 95)));
            setUploadingFrames((prev) => ({ ...prev, [index]: pct }));
          }
        };
        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText || "{}");
            if (xhr.status >= 200 && xhr.status < 300 && parsed.url) {
              resolve(parsed);
            } else {
              reject(new Error(parsed.error || "Хуулахад алдаа гарлаа."));
            }
          } catch {
            reject(new Error("Серверийн хариу буруу байна."));
          }
        };
        xhr.onerror = () => reject(new Error("Сүлжээний алдаа гарлаа."));
        xhr.send(uploadFile);
      });

      setDraft((prev) => {
        const nextFrames = [...prev.frames];
        nextFrames[index] = {
          ...nextFrames[index],
          mediaUrl: data.url,
          mediaType: data.mediaType,
        };
        return { ...prev, frames: nextFrames };
      });
    } catch (err: any) {
      setLocalPreviews((prev) => {
        const next = { ...prev };
        if (next[index]?.url) URL.revokeObjectURL(next[index].url);
        delete next[index];
        return next;
      });
      console.error("Upload error for frame " + index, err);
      notify("error", `${index + 1}-р жааз: ${err.message || "файл хуулахад алдаа гарлаа."}`);
    } finally {
      setUploadingFrames((prev) => {
        const next = { ...prev };
        delete next[index];
        return next;
      });
    }
  }

  async function handleFileUpload(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await uploadSingleFile(index, file);
  }

  async function handleBatchUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const fileList = Array.from(files).slice(0, 12);
    let targetIdx = 0;
    for (const file of fileList) {
      while (targetIdx < 12 && draft.frames[targetIdx]?.mediaUrl) {
        targetIdx++;
      }
      if (targetIdx >= 12) break;
      await uploadSingleFile(targetIdx, file);
      targetIdx++;
    }
  }

  function applyFineArtPresets() {
    setDraft((prev) => {
      const nextFrames = prev.frames.map((f, i) => {
        const preset = FINE_ART_PRESETS[i % FINE_ART_PRESETS.length];
        return {
          ...f,
          title: f.title && !f.title.startsWith("Дурсамж #") ? f.title : preset.title,
          desc:
            f.desc &&
            f.desc !== "Энэ өдөр бидний хувьд хамгийн нандин, дулаахан өдрүүдийн нэг байсан юм."
              ? f.desc
              : preset.desc,
        };
      });
      return { ...prev, frames: nextFrames };
    });
  }

  function compressImageToWebP(file: File, maxDim: number): Promise<File> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (blob) {
              // Safari may ignore "image/webp" and return PNG; keep the real type so server checks pass.
              const ext = blob.type === "image/webp" ? ".webp" : blob.type === "image/jpeg" ? ".jpg" : ".png";
              resolve(new File([blob], file.name.replace(/\.[^.]+$/, "") + ext, { type: blob.type || "image/png" }));
            } else {
              resolve(file);
            }
          },
          "image/webp",
          0.84
        );
      };
      img.onerror = () => resolve(file);
      img.src = URL.createObjectURL(file);
    });
  }

  // Save draft to API
  // Saves the draft to the server. For a paid museum whose tier is unchanged, this also updates the live gift.
  async function saveDraft(): Promise<{ error: string | null; live: boolean }> {
    try {
      const res = await fetch("/api/museum", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft, editToken, recoveryPhone: phone, recoveryEmail: email }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return { error: null, live: Boolean(data.live) };
      return { error: data.error || "Хадгалахад алдаа гарлаа.", live: false };
    } catch {
      return { error: "Сүлжээний алдаа. Интернэт холболтоо шалгана уу.", live: false };
    }
  }

  // Background save on the way to checkout; checkout itself awaits a fresh save.
  function saveDraftBeforeCheckout() {
    void saveDraft();
  }

  async function publishChanges() {
    setSaving(true);
    const { error, live } = await saveDraft();
    setSaving(false);
    if (error) notify("error", error);
    else if (live) notify("ok", "Өөрчлөлт музейд нийтлэгдлээ.");
    else notify("ok", "Хадгалагдлаа.");
  }

  const photoCount = draft.frames.filter((f) => Boolean(f.mediaUrl)).length;
  const isUploadingAny = Object.keys(uploadingFrames).length > 0;
  const checklist = [
    { ok: Boolean(draft.him.trim() && draft.her.trim()), label: "Та хоёрын нэр", fixStep: 2 },
    { ok: Boolean(draft.start), label: "Танилцсан өдөр", fixStep: 2 },
    { ok: draft.letter.trim().length >= 20, label: "Захидал", fixStep: 2 },
    { ok: photoCount > 0, label: `Зураг, бичлэг (${photoCount} / 12)`, fixStep: 3 },
  ];
  const readyToPublish = checklist.every((c) => c.ok) && !isUploadingAny;

  function go(target: number) {
    const next = Math.min(5, Math.max(1, target));
    if (next === 5 && !isPublished && !readyToPublish) {
      notify("error", isUploadingAny ? "Файл хуулж дуусахыг хүлээнэ үү." : "Нийтлэхийн өмнө дутуу зүйлээ нөхнө үү.");
      setStep(4);
      return;
    }
    if (next === 5) saveDraftBeforeCheckout();
    setStep(next);
  }

  const stepsList = [
    { num: 1, title: "Загвар" },
    { num: 2, title: "Та хоёр" },
    { num: 3, title: "Дурсамж" },
    { num: 4, title: "Шалгах" },
    { num: 5, title: isPublished ? "Бэлгийн карт" : "Нийтлэх" },
  ];

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#1d090d] text-[#f4ede1] flex flex-col font-sans">
      {/* Studio Top Navigation */}
      <header className="px-4 sm:px-6 py-3 border-b border-[#d9b872]/20 bg-[#1d090d] sticky top-0 z-40 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/" aria-label="Нүүр хуудас">
            <LamourLogo size="sm" />
          </Link>
          <span className="hidden sm:inline-block px-2.5 py-0.5 text-[11px] font-medium bg-[#d9b872]/12 text-[#ead49b] border border-[#d9b872]/30">
            Студи
          </span>
        </div>

        {/* Stepper Pills (Desktop) */}
        <div className="hidden lg:flex items-center gap-1.5">
          {stepsList.map((s) => (
            <button
              key={s.num}
              onClick={() => {
                go(s.num);
              }}
              className={`px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 ${
                step === s.num
                  ? "bg-[#d9b872] text-[#1d090d] shadow"
                  : step > s.num
                  ? "bg-white/10 text-[#d9b872]"
                  : "text-[#b39a93] hover:bg-white/5"
              }`}
            >
              <span>{s.num}.</span>
              <span>{s.title}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={startOver}
            className="hidden sm:inline-block px-2 py-1.5 text-xs text-mute hover:text-ivory link-quiet cursor-pointer"
          >
            Шинээр эхлэх
          </button>
          {isPublished ? (
            <button
              type="button"
              onClick={publishChanges}
              disabled={saving || isUploadingAny}
              className="btn btn-gilt px-4 py-2 text-xs sm:text-sm"
            >
              {saving ? "Нийтэлж байна…" : "Өөрчлөлтөө нийтлэх"}
            </button>
          ) : (
            step < 5 && (
              <button
                type="button"
                onClick={() => {
                  go(step + 1);
                }}
                className="btn btn-gilt px-4 py-2 text-xs sm:text-sm"
              >
                Дараах алхам
              </button>
            )
          )}
        </div>
      </header>

      {/* Notices: upload errors, save results */}
      <div aria-live="polite" className="fixed z-50 left-1/2 -translate-x-1/2 bottom-20 lg:bottom-6 w-[min(92vw,30rem)] pointer-events-none">
        {notice && (
          <div
            role={notice.kind === "error" ? "alert" : "status"}
            className={`toast pointer-events-auto px-4 py-3 text-sm shadow-2xl border ${
              notice.kind === "error" ? "bg-[#3a0d12] border-rose-400/60 text-rose-100" : "bg-paper border-gilt-lo text-ink"
            }`}
          >
            {notice.text}
          </div>
        )}
      </div>

      {/* Mobile Step Progress Bar */}
      <nav className="lg:hidden flex items-center gap-1.5 px-3 py-2 border-b border-white/10 bg-[#1d090d] overflow-x-auto no-scrollbar shrink-0">
        {stepsList.map((s) => (
          <button
            key={s.num}
            onClick={() => {
              go(s.num);
            }}
            className={`shrink-0 px-2.5 py-1 text-[11px] font-semibold transition flex items-center gap-1 ${
              step === s.num
                ? "bg-[#d9b872] text-[#1d090d] shadow"
                : step > s.num
                ? "bg-white/10 text-[#d9b872]"
                : "text-[#b39a93] bg-white/[0.03]"
            }`}
          >
            <span>{s.num}.</span>
            <span>{s.title}</span>
          </button>
        ))}
      </nav>

      {/* Mobile Tab Switcher when in step 4 */}
      {step === 4 && (
        <div className="lg:hidden flex border-b border-[#d9b872]/20 bg-[#1d090d]">
          <button
            onClick={() => setMobileTab("edit")}
            className={`flex-1 py-2.5 text-xs font-semibold ${
              mobileTab === "edit" ? "bg-[#d9b872] text-[#1d090d]" : "text-[#b39a93]"
            }`}
          >
            Шалгах хуудас
          </button>
          <button
            onClick={() => setMobileTab("preview")}
            className={`flex-1 py-2.5 text-xs font-semibold ${
              mobileTab === "preview" ? "bg-[#d9b872] text-[#1d090d]" : "text-[#b39a93]"
            }`}
          >
            Музейг үзэх
          </button>
        </div>
      )}

      {/* Main Studio Body */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-x-hidden lg:overflow-hidden relative">
        {/* Left Form Panel */}
        <div
          className={`flex-1 min-h-0 overflow-y-auto p-4 sm:p-8 max-w-3xl mx-auto w-full ${
            step === 4 && mobileTab === "preview" ? "hidden lg:block lg:max-w-md" : ""
          }`}
        >
          {/* STEP 1: TIER SELECTION */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#f4ede1] mt-1">
                  Өөрт тохирох музейн загвараа сонгоорой
                </h2>
                <p className="text-sm text-[#e3c2ba] mt-1">
                  Та хүссэн үедээ мэдээллээ алдахгүйгээр загвараа сольж үзэх боломжтой.
                </p>
              </div>

              {isPublished && (
                <p className="text-sm text-blush border-l border-gilt/50 pl-4">
                  Музей тань нийтлэгдсэн тул загвар нь түгжигдсэн. Зураг, захидал, дүр төрхөө чөлөөтэй засаарай.
                </p>
              )}
              <div role="radiogroup" aria-label="Музейн загвар" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {TIER_CARDS.map((tc) => {
                  const selected = draft.tier === tc.id;
                  return (
                    <button
                      key={tc.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={isPublished && !selected}
                      onClick={() => setDraft((p) => ({ ...p, tier: tc.id }))}
                      className={`p-5 text-left cursor-pointer transition-colors border flex flex-col justify-between disabled:opacity-40 disabled:cursor-not-allowed ${
                        selected ? "bg-gilt/12 border-gilt" : "bg-black/25 border-white/12 hover:border-gilt/60"
                      }`}
                    >
                      <span className="block space-y-2">
                        <span className="block text-xs text-blush">{tc.kind}</span>
                        <span className="block font-serif text-xl text-ivory">{tc.name}</span>
                        <span className="block text-sm text-mute leading-relaxed">{tc.blurb}</span>
                      </span>
                      <span className="mt-4 pt-3 border-t border-white/10 flex items-center justify-end w-full">
                        <span className={`text-xs ${selected ? "text-gilt-hi" : "text-mute"}`}>{selected ? "Сонгосон" : "Сонгох"}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-4 flex justify-end">
                <button
                  onClick={() => setStep(2)}
                  className="btn-couture-gold px-7 py-3.5 text-xs sm:text-sm font-semibold tracking-wide shadow-lg"
                >
                  Дараах: Мэдээлэл оруулах
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: COUPLE NAMES, LOOK & LETTER */}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#f4ede1] mt-1">
                  Хосын мэдээлэл & Дүр төрх
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#f4ede1] mb-1.5">Залуугийн нэр</label>
                  <input
                    type="text"
                    value={draft.him}
                    onChange={(e) => {
                      const newHim = e.target.value;
                      setDraft((p) => {
                        const prevAuto = `${cyrillicToLatinSlug(p.him)}-${cyrillicToLatinSlug(p.her)}`;
                        const shouldUpdateSlug = !p.slug || p.slug === prevAuto;
                        return {
                          ...p,
                          him: newHim,
                          slug: shouldUpdateSlug
                            ? `${cyrillicToLatinSlug(newHim)}-${cyrillicToLatinSlug(p.her)}`
                            : p.slug,
                        };
                      });
                    }}
                    className="w-full bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm text-[#f4ede1] focus:border-[#d9b872] outline-none"
                    placeholder="Бат"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#f4ede1] mb-1.5">Бүсгүйн нэр</label>
                  <input
                    type="text"
                    value={draft.her}
                    onChange={(e) => {
                      const newHer = e.target.value;
                      setDraft((p) => {
                        const prevAuto = `${cyrillicToLatinSlug(p.him)}-${cyrillicToLatinSlug(p.her)}`;
                        const shouldUpdateSlug = !p.slug || p.slug === prevAuto;
                        return {
                          ...p,
                          her: newHer,
                          slug: shouldUpdateSlug
                            ? `${cyrillicToLatinSlug(p.him)}-${cyrillicToLatinSlug(newHer)}`
                            : p.slug,
                        };
                      });
                    }}
                    className="w-full bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm text-[#f4ede1] focus:border-[#d9b872] outline-none"
                    placeholder="Сараа"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#f4ede1] mb-1.5">
                    Дурсамж эхэлсэн огноо *
                  </label>
                  <input
                    type="date"
                    value={draft.start}
                    onChange={(e) => setDraft((p) => ({ ...p, start: e.target.value }))}
                    className="w-full bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm text-[#f4ede1] focus:border-[#d9b872] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#f4ede1] mb-1.5">
                    Бэлэглэгч нь хэн бэ?
                  </label>
                  <select
                    value={draft.creatorRole}
                    onChange={(e) => setDraft((p) => ({ ...p, creatorRole: e.target.value as Role }))}
                    className="w-full bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm text-[#f4ede1] focus:border-[#d9b872] outline-none"
                  >
                    <option value="him">Залуу нь бэлэглэж байна</option>
                    <option value="her">Бүсгүй нь бэлэглэж байна</option>
                  </select>
                </div>
              </div>

              {/* Avatar Appearance & Visual Color Swatches */}
              <div className="p-4 bg-black/45 border border-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#d9b872] ">
                      Хосын дүр төрх &amp; гоёл сонгох
                    </div>
                    <p className="text-[11px] text-[#b39a93] mt-0.5">
                      Баруун талд хоёр дүр гар хөтлөлцөн шууд шинэчлэгдэж харагдана
                    </p>
                  </div>
                  {draft.tier !== "1d" && (
                    <div className="flex items-center gap-1 bg-white/5 p-1 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setPreviewZoom("body")}
                        className={`px-2.5 py-1 text-[11px] font-medium transition ${
                          previewZoom === "body"
                            ? "bg-[#d9b872] text-[#1d090d]"
                            : "text-[#b39a93] hover:text-white"
                        }`}
                      >
                        Бүтэн бие
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom("face")}
                        className={`px-2.5 py-1 text-[11px] font-medium transition ${
                          previewZoom === "face"
                            ? "bg-[#d9b872] text-[#1d090d]"
                            : "text-[#b39a93] hover:text-white"
                        }`}
                      >
                        Царай ойроос
                      </button>
                    </div>
                  )}
                </div>

                {draft.tier === "1d" && (
                  <div className="p-3 bg-[#d9b872]/10 border border-[#d9b872]/25 flex flex-wrap items-center justify-between gap-2 text-xs text-[#ead49b]">
                    <span>1D Цомог нь сүүдрийн дүрстэй тул нүүр, үс, хувцсыг бодитоор харах бол 2D эсвэл 3D рүү шилжээрэй.</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, tier: "2d" }))}
                        className="px-2.5 py-1 bg-[#d9b872] text-[#1d090d] font-semibold text-[11px]"
                      >
                        2D харах
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, tier: "3d" }))}
                        className="px-2.5 py-1 bg-white/15 text-[#f4ede1] font-semibold text-[11px] hover:bg-white/25"
                      >
                        3D харах
                      </button>
                    </div>
                  </div>
                )}

                {/* Him / Her Switcher */}
                <div className="grid grid-cols-2 gap-2 p-1 bg-black/50 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setAvatarTab("him")}
                    className={`py-2 px-3 text-xs font-semibold flex items-center justify-center gap-2 transition ${
                      avatarTab === "him"
                        ? "bg-gradient-to-r from-[#d9b872]/25 to-[#d9b872]/15 text-[#f4ede1] border border-[#d9b872]/50"
                        : "text-[#b39a93] hover:text-white"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                      style={{ backgroundColor: SUIT_SWATCHES[draft.look.suit]?.hex ?? SUIT_SWATCHES[0].hex }}
                    />
                    <span className="truncate">{draft.him || "Залуу"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvatarTab("her")}
                    className={`py-2 px-3 text-xs font-semibold flex items-center justify-center gap-2 transition ${
                      avatarTab === "her"
                        ? "bg-gradient-to-r from-[#e8a3b4]/25 to-[#d9b872]/15 text-[#f4ede1] border border-[#d9b872]/50"
                        : "text-[#b39a93] hover:text-white"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                      style={{ backgroundColor: DRESS_SWATCHES[draft.look.dress]?.hex ?? DRESS_SWATCHES[0].hex }}
                    />
                    <span className="truncate">{draft.her || "Бүсгүй"}</span>
                  </button>
                </div>

                {avatarTab === "him" ? (
                  <div className="space-y-4 pt-1">
                    <ColorSwatchPicker
                      label="Арьсны өнгө"
                      swatches={SKIN_SWATCHES}
                      value={draft.look.skinHim}
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, skinHim: idx } }));
                        if (previewZoom === "museum") setPreviewZoom("body");
                      }}
                    />
                    <StyleOptionPicker
                      label="Үсний засалт"
                      options={HAIR_STYLE_HIM}
                      value={draft.look.hairStyleHim ?? 0}
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, hairStyleHim: idx } }));
                        setPreviewZoom("face");
                      }}
                    />
                    <ColorSwatchPicker
                      label="Үсний өнгө"
                      swatches={HAIR_SWATCHES}
                      value={draft.look.hairHim}
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, hairHim: idx } }));
                        setPreviewZoom("face");
                      }}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ColorSwatchPicker
                        label="Нүдний өнгө"
                        swatches={EYE_SWATCHES}
                        value={draft.look.eyeHim ?? 0}
                        onChange={(idx) => {
                          setDraft((p) => ({ ...p, look: { ...p.look, eyeHim: idx } }));
                          setPreviewZoom("face");
                        }}
                      />
                      <StyleOptionPicker
                        label="Хөмсөгний хэлбэр"
                        options={BROW_OPTIONS}
                        value={draft.look.browHim ?? 0}
                        variant="brow"
                        onChange={(idx) => {
                          setDraft((p) => ({ ...p, look: { ...p.look, browHim: idx } }));
                          setPreviewZoom("face");
                        }}
                      />
                    </div>
                    <ColorSwatchPicker
                      label="Костюмны өнгө"
                      swatches={SUIT_SWATCHES}
                      value={draft.look.suit}
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, suit: idx } }));
                        setPreviewZoom("body");
                      }}
                    />
                  </div>
                ) : (
                  <div className="space-y-4 pt-1">
                    <ColorSwatchPicker
                      label="Арьсны өнгө"
                      swatches={SKIN_SWATCHES}
                      value={draft.look.skinHer}
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, skinHer: idx } }));
                        if (previewZoom === "museum") setPreviewZoom("body");
                      }}
                    />
                    <StyleOptionPicker
                      label="Үсний засалт"
                      options={HAIR_STYLE_HER}
                      value={draft.look.hairStyleHer ?? 0}
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, hairStyleHer: idx } }));
                        setPreviewZoom("face");
                      }}
                    />
                    <ColorSwatchPicker
                      label="Үсний өнгө"
                      swatches={HAIR_SWATCHES}
                      value={draft.look.hairHer}
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, hairHer: idx } }));
                        setPreviewZoom("face");
                      }}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <ColorSwatchPicker
                        label="Нүдний өнгө"
                        swatches={EYE_SWATCHES}
                        value={draft.look.eyeHer ?? 0}
                        onChange={(idx) => {
                          setDraft((p) => ({ ...p, look: { ...p.look, eyeHer: idx } }));
                          setPreviewZoom("face");
                        }}
                      />
                      <ColorSwatchPicker
                        label="Уруулын өнгө"
                        swatches={LIP_SWATCHES}
                        value={draft.look.lipHer ?? 0}
                        onChange={(idx) => {
                          setDraft((p) => ({ ...p, look: { ...p.look, lipHer: idx } }));
                          setPreviewZoom("face");
                        }}
                      />
                    </div>
                    <StyleOptionPicker
                      label="Хөмсөгний хэлбэр"
                      options={BROW_OPTIONS}
                      value={draft.look.browHer ?? 0}
                      variant="brow"
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, browHer: idx } }));
                        setPreviewZoom("face");
                      }}
                    />
                    <ColorSwatchPicker
                      label="Даашинзны өнгө"
                      swatches={DRESS_SWATCHES}
                      value={draft.look.dress}
                      onChange={(idx) => {
                        setDraft((p) => ({ ...p, look: { ...p.look, dress: idx } }));
                        setPreviewZoom("body");
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Love Letter */}
              <div>
                <label className="block text-xs font-semibold text-[#f4ede1] mb-1.5">
                  Сэтгэлийн захидал (Музейн төв хэсэгт нээгдэнэ) *
                </label>
                <textarea
                  rows={5}
                  value={draft.letter}
                  onChange={(e) => setDraft((p) => ({ ...p, letter: e.target.value }))}
                  className="w-full bg-black/50 border border-white/15 p-3.5 text-sm text-[#f4ede1] focus:border-[#d9b872] outline-none leading-relaxed"
                  placeholder="Хайртай хүндээ зориулан чин сэтгэлийн үгээ бичээрэй..."
                />
                <div className="mt-3">
                  <div className="text-[11px] font-semibold text-[#d9b872] mb-1.5 flex items-center gap-1.5">
                    <span>Захидлын бэлэн санаанууд (дарж сонгох):</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {LETTER_PRESETS.map((lp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, letter: lp.text }))}
                        className="px-2.5 py-1.5 text-[11px] font-medium bg-white/5 border border-white/10 hover:border-[#d9b872]/60 hover:bg-[#d9b872]/12 text-[#e3c2ba] hover:text-[#f4ede1] transition text-left"
                      >
                        {lp.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 flex justify-between">
                <button
                  onClick={() => setStep(1)}
                  className="btn-couture-glass px-5 py-3 text-xs sm:text-sm font-medium text-[#e3c2ba] hover:text-white"
                >
                  Буцах
                </button>
                <button
                  onClick={() => setStep(3)}
                  className="btn-couture-gold px-7 py-3.5 text-xs sm:text-sm font-semibold tracking-wide shadow-lg"
                >
                  Дараах: 12 Зураг оруулах
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: 12 FRAMES & 3 SCULPTURES */}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#f4ede1] mt-1">
                  12 Дурсамжийн жааз & 3 Баримал
                </h2>
                <p className="text-sm text-[#e3c2ba] mt-1">
                  Зураг болон 20 секунд хүртэлх бичлэгээ оруулна уу. Зургууд автоматаар WebP өндөр нягтралд шахагдана.
                </p>
              </div>

              {/* Quick Batch Actions: Multi-upload & Fine-Art Auto-Fill */}
              <div className="p-4 bg-gradient-to-r from-[#d9b872]/12 via-[#2a0e14] to-black/40 border border-[#d9b872]/35 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 shadow-lg">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#ead49b] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#d9b872]" />
                    <span>Шуурхай бэлтгэх боломж:</span>
                  </div>
                  <p className="text-[11.5px] text-[#b39a93] leading-normal">
                    Олон зураг зэрэг сонгож оруулах эсвэл үлдсэн жаазуудыг тансаг уран зургийн тайлбараар нөхөх боломжтой.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="px-3.5 py-2 text-xs font-bold bg-[#d9b872] text-[#1d090d] hover:brightness-105 transition cursor-pointer flex items-center gap-1.5 shadow">
                    <span>Олон зураг зэрэг сонгох</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*,.mov,.mp4,.webm,.m4v"
                      className="hidden"
                      onChange={(e) => {
                        handleBatchUpload(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={applyFineArtPresets}
                    className="px-3 py-2 text-xs font-semibold bg-white/10 text-[#ead49b] border border-[#d9b872]/35 hover:bg-white/15 transition flex items-center gap-1"
                    title="Хоосон жаазуудыг сонгодог галерейн тансаг тайлбараар нөхнө"
                  >
                    <span>Тансаг үгсээр нөхөх</span>
                  </button>
                </div>
              </div>

              {/* 12 Frames Grid */}
              <div className="space-y-4">
                <div className="text-xs font-bold text-[#d9b872] ">
                  12 Дурсамжийн гэрэл зураг / видео
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {draft.frames.map((frame, idx) => {
                    const localPrev = localPreviews[idx];
                    const previewSrc = frame.mediaUrl || localPrev?.url || "";
                    const previewType = frame.mediaUrl ? frame.mediaType : localPrev?.type;
                    const pct = uploadingFrames[idx];
                    const isUploading = typeof pct === "number";

                    return (
                    <div key={idx} className="p-4 bg-black/40 border border-white/10 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#d9b872]">Жааз #{idx + 1}</span>
                        {isUploading ? (
                          <span className="text-[#d9b872] font-semibold">Хуулж байна {pct}%</span>
                        ) : frame.mediaUrl ? (
                          <span className="text-emerald-400">Хуулагдсан</span>
                        ) : null}
                      </div>

                      {/* Preview Thumbnail */}
                      <div className="relative h-36 bg-black/60 border border-dashed border-white/20 overflow-hidden flex items-center justify-center">
                        {previewSrc ? (
                          previewType === "video" ? (
                            <video src={previewSrc} muted playsInline className="w-full h-full object-cover" />
                          ) : (
                            <img src={previewSrc} alt={frame.title} className="w-full h-full object-cover" />
                          )
                        ) : (
                          <div className="text-center p-2 text-[#b39a93]">
                            <span className="text-xl"></span>
                            <div className="text-[11px] mt-1">Зураг эсвэл 20с бичлэг</div>
                          </div>
                        )}
                        {isUploading && (
                          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/70">
                            <div
                              className="h-full bg-gradient-to-r from-[#d9b872] to-[#ead49b] transition-all duration-150"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Always-visible Touch-friendly Upload & Remove Buttons */}
                      <div className="flex items-center gap-2">
                        <label className={`flex-1 py-2 px-3 text-center text-xs font-semibold cursor-pointer transition ${
                          isUploading
                            ? "bg-white/10 text-[#b39a93] pointer-events-none"
                            : "bg-[#d9b872]/15 text-[#ead49b] border border-[#d9b872]/35 hover:bg-[#d9b872]/25 active:scale-[0.98]"
                        }`}>
                          <span>{isUploading ? `Хуулж байна (${pct}%)...` : previewSrc ? "Файл солих" : "Зураг / бичлэг сонгох"}</span>
                          <input
                            type="file"
                            accept="image/*,video/*,.mov,.mp4,.webm,.m4v"
                            className="hidden"
                            onChange={(e) => handleFileUpload(idx, e)}
                            disabled={isUploading}
                          />
                        </label>
                        {previewSrc && !isUploading && (
                          <button
                            type="button"
                            onClick={() => {
                              setLocalPreviews((prev) => {
                                const next = { ...prev };
                                if (next[idx]?.url) URL.revokeObjectURL(next[idx].url);
                                delete next[idx];
                                return next;
                              });
                              setDraft((p) => {
                                const fs = [...p.frames];
                                fs[idx] = { ...fs[idx], mediaUrl: "", mediaType: null };
                                return { ...p, frames: fs };
                              });
                            }}
                            className="py-2 px-3 text-xs font-semibold bg-white/5 text-[#b39a93] border border-white/10 hover:text-rose-300 hover:border-rose-400/30 transition"
                            title="Устгах"
                          >
                            Устгах
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        value={frame.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((p) => {
                            const fs = [...p.frames];
                            fs[idx] = { ...fs[idx], title: val };
                            return { ...p, frames: fs };
                          });
                        }}
                        placeholder="Гарчиг"
                        aria-label={`${idx + 1}-р жаазны гарчиг`}
                        className="w-full bg-black/50 border border-white/10 px-2.5 py-1.5 text-xs text-[#f4ede1]"
                      />

                      <input
                        type="date"
                        value={frame.date}
                        max="2100-12-31"
                        aria-label={`${idx + 1}-р жаазны огноо`}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((p) => {
                            const fs = [...p.frames];
                            fs[idx] = { ...fs[idx], date: val };
                            return { ...p, frames: fs };
                          });
                        }}
                        className="w-full bg-black/50 border border-white/10 px-2.5 py-1.5 text-xs text-ivory [color-scheme:dark]"
                      />

                      <textarea
                        rows={2}
                        aria-label={`${idx + 1}-р жаазны тайлбар`}
                        value={frame.desc}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((p) => {
                            const fs = [...p.frames];
                            fs[idx] = { ...fs[idx], desc: val };
                            return { ...p, frames: fs };
                          });
                        }}
                        placeholder="Тайлбар"
                        className="w-full bg-black/50 border border-white/10 px-2.5 py-1.5 text-xs text-[#e3c2ba]"
                      />
                    </div>
                  );
                  })}
                </div>
              </div>

              {/* 3 Sculptures */}
              <div className="space-y-4 pt-4 border-t border-white/10">
                <div className="text-xs font-bold text-[#d9b872] ">
                  Танхимуудын 3 Түүхэн Баримал
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {draft.sculpt.map((sculpt, sIdx) => (
                    <div key={sIdx} className="p-3.5 bg-black/30 border border-white/10 space-y-2">
                      <div className="text-xs font-bold text-[#d9b872]">Баримал #{sIdx + 1}</div>
                      <input
                        type="text"
                        value={sculpt.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((p) => {
                            const sc = [...p.sculpt];
                            sc[sIdx] = { ...sc[sIdx], title: val };
                            return { ...p, sculpt: sc };
                          });
                        }}
                        className="w-full bg-black/50 border border-white/10 px-2 py-1 text-xs text-[#f4ede1]"
                        placeholder="Нэр"
                      />
                      <input
                        type="text"
                        value={sculpt.desc}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((p) => {
                            const sc = [...p.sculpt];
                            sc[sIdx] = { ...sc[sIdx], desc: val };
                            return { ...p, sculpt: sc };
                          });
                        }}
                        className="w-full bg-black/50 border border-white/10 px-2 py-1 text-xs text-[#e3c2ba]"
                        placeholder="Тайлбар"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 flex justify-between">
                <button
                  onClick={() => setStep(2)}
                  className="btn-couture-glass px-5 py-3 text-xs sm:text-sm font-medium text-[#e3c2ba] hover:text-white"
                >
                  Буцах
                </button>
                <button
                  onClick={() => setStep(4)}
                  className="btn-couture-gold px-7 py-3.5 text-xs sm:text-sm font-semibold tracking-wide shadow-lg"
                >
                  Дараах: Шууд урьдчилан үзэх
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: LIVE PREVIEW & CONTROLS */}
          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#f4ede1] mt-1">
                  Нийтлэхийн өмнө шалгана
                </h2>
                <p className="text-sm text-[#e3c2ba] mt-1">
                  Музейд орж, зураг, захидлаа яг хайртынхаа харах байдлаар үзээрэй.
                </p>
              </div>

              <ul className="border-t border-white/12">
                {checklist.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-4 py-3 border-b border-white/12 text-sm">
                    <span className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`w-5 h-5 flex items-center justify-center text-xs ${item.ok ? "bg-gilt text-ink" : "border border-rose-300/70 text-rose-200"}`}
                      >
                        {item.ok ? (
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6.5L5 9.5L10 3" stroke="currentColor" strokeWidth="1.8" /></svg>
                        ) : (
                          "!"
                        )}
                      </span>
                      <span className={item.ok ? "text-ivory" : "text-rose-100"}>
                        {item.label}
                        <span className="sr-only">{item.ok ? " бэлэн" : " дутуу"}</span>
                      </span>
                    </span>
                    <button type="button" onClick={() => setStep(item.fixStep)} className="text-xs text-gilt-hi link-quiet cursor-pointer">
                      {item.ok ? "Засах" : "Нөхөх"}
                    </button>
                  </li>
                ))}
              </ul>

              <p className="text-sm text-blush leading-relaxed">
                {isUploadingAny
                  ? "Файл хуулж дуусахыг хүлээнэ үү."
                  : readyToPublish
                    ? isPublished
                      ? "Бүгд бэлэн. Дээрх «Өөрчлөлтөө нийтлэх» товчоор музейгээ шинэчилнэ."
                      : "Бүгд бэлэн. Музейд орж үзээд, сэтгэлд хүрвэл нийтлээрэй."
                    : "Дутуу зүйлээ нөхсөний дараа нийтлэх боломжтой болно."}
              </p>

              <div className="pt-2 flex flex-wrap justify-between gap-3">
                <button onClick={() => setStep(3)} className="btn btn-line px-5 py-3 text-sm">
                  Дурсамж руу буцах
                </button>
                <button
                  disabled={!readyToPublish}
                  onClick={() => go(5)}
                  className="btn btn-gilt px-6 py-3 text-sm"
                >
                  {isPublished ? "Бэлгийн картаа харах" : "Холбоос сонгож нийтлэх"}
                </button>
              </div>
            </div>
          )}

          {/* STEP 5: CUSTOM SLUG + QPAY + QR GIFT CARD */}
          {step === 5 && (
            <div className="space-y-6">
              {!isPublished && (
                <div>
                  <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#f4ede1] mt-1">Хаягаа сонгоод нийтэлнэ</h2>
                </div>
              )}

              {!isPublished ? (
                <QPayCheckout
                  tier={draft.tier}
                  slug={draft.slug}
                  museumId={draft.id}
                  editToken={editToken}
                  phone={phone}
                  email={email}
                  onSlugChange={(s) => setDraft((p) => ({ ...p, slug: s }))}
                  onSaveDraft={async () => (await saveDraft()).error}
                  onPhoneChange={setPhone}
                  onEmailChange={setEmail}
                  onSuccess={(data) => {
                    setIsPublished(true);
                    setPublishedSlug(data.slug);
                  }}
                />
              ) : (
                /* Success Screen with Printable QR Card */
                <QRGiftCard
                  slug={publishedSlug || draft.slug}
                  him={draft.him}
                  her={draft.her}
                  start={draft.start}
                  tier={draft.tier}
                  editUrl={typeof window !== "undefined" ? editLink(window.location.origin, draft.id, editToken) : ""}
                />
              )}

              {!isPublished && (
                <div className="pt-4">
                  <button
                    onClick={() => setStep(4)}
                    className="text-xs text-[#b39a93] hover:underline"
                  >
                    Урьдчилан үзэх рүү буцах
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Live Preview Panel (On mobile Step 2 it pins cleanly to top so avatar edits are visible immediately) */}
        <div
          className={`border-b lg:border-b-0 lg:border-l border-white/10 bg-black flex flex-col ${
            previewFull
              ? "fixed inset-0 z-[60]"
              : `relative lg:h-full lg:w-1/2 lg:flex-1 ${step === 4
              ? mobileTab === "preview"
                ? "flex-1 min-h-[420px]"
                : "hidden lg:flex"
              : step === 2 && draft.tier !== "1d"
                ? "order-first lg:order-last h-[230px] sm:h-[260px] shrink-0 lg:h-full"
                : "hidden lg:flex"}`
          }`}
        >
          <div className="px-4 py-2 border-b border-white/10 bg-[#1d090d] flex flex-wrap items-center justify-between gap-2 text-xs text-[#b39a93]">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>
                Шууд урьдчилан харах:{" "}
                <strong className="text-[#d9b872] uppercase">{draft.tier}</strong>
              </span>
              {step === 2 && draft.tier === "3d" && previewZoom !== "museum" && (
                <span className="hidden xl:inline text-[11px] text-[#b39a93]">• Чирээд эргүүлж харна уу</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {step === 2 && draft.tier !== "1d" && (
                <div className="flex items-center gap-1 bg-white/5 p-0.5 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setPreviewZoom("body")}
                    className={`px-2 py-0.5 text-[11px] transition ${
                      previewZoom === "body" ? "bg-[#d9b872] text-[#1d090d] font-semibold" : "text-[#e3c2ba] hover:text-white"
                    }`}
                  >
                    Бие
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewZoom("face")}
                    className={`px-2 py-0.5 text-[11px] transition ${
                      previewZoom === "face" ? "bg-[#d9b872] text-[#1d090d] font-semibold" : "text-[#e3c2ba] hover:text-white"
                    }`}
                  >
                    Царай
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewZoom("museum")}
                    className={`px-2 py-0.5 text-[11px] transition ${
                      previewZoom === "museum" ? "bg-[#d9b872] text-[#1d090d] font-semibold" : "text-[#e3c2ba] hover:text-white"
                    }`}
                  >
                    Музей
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setPreviewFull((v) => !v)}
                className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-[#f4ede1] transition"
              >
                {previewFull ? "Хаах ✕" : "Бүтэн дэлгэцээр"}
              </button>
            </div>
          </div>

          <iframe
            ref={iframeRef}
            src={`/templates/${draft.tier}.html?preview=1`}
            className="w-full flex-1 border-0"
            title="L'AMOUR Live Preview"
            allow="autoplay; fullscreen"
          />
        </div>
      </main>

      {/* Sticky Mobile Bottom Navigation Bar */}
      <div className="lg:hidden sticky bottom-0 z-40 bg-[#1d090d]/95 backdrop-blur-md border-t border-[#d9b872]/25 px-4 py-2.5 flex items-center justify-between gap-3 shadow-[0_-8px_24px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((p) => Math.max(1, p - 1))}
              className="px-3.5 py-1.5 text-xs font-semibold border border-white/20 text-[#e3c2ba] hover:text-white"
            >
              Буцах
            </button>
          ) : (
            <span className="text-[11px] text-[#b39a93]">Алхам 1 / 5</span>
          )}
        </div>
        <div className="text-center">
          <span className="text-[11px] font-semibold text-[#d9b872]">
            {stepsList[step - 1]?.title}
          </span>
        </div>
        <div>
          {step < 5 ? (
            <button
              type="button"
              onClick={() => {
                go(step + 1);
              }}
              className="px-4 py-1.5 text-xs font-bold bg-[#d9b872] text-[#1d090d] hover:brightness-105 shadow transition"
            >
              Дараах
            </button>
          ) : (
            <span className="text-[11px] text-mute">Алхам 5 / 5</span>
          )}
        </div>
      </div>
    </div>
  );
}
