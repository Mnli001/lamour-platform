import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { PRICES_MNT, type MuseumData, type Role } from "@/lib/schema";
import { LETTER_PRESETS, TIER_CARDS } from "./constants";
import { renameCouple, type CheckItem } from "./logic";
import { TEXT_LIMITS } from "@/lib/museum-contract.mjs";

type SetDraft = Dispatch<SetStateAction<MuseumData>>;

const input = "w-full bg-black/50 border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-[#f4ede1] focus:border-[#d9b872] outline-none";
const fieldLabel = "block text-xs font-semibold text-[#f4ede1] mb-1.5";

/** "n / max" once a field nears its server limit; silent before that. */
export function LimitCount({ value, max }: { value: string; max: number }) {
  if (value.length < max * 0.8) return null;
  return <span aria-live="polite" className={`block text-right text-[10px] mt-0.5 ${value.length >= max ? "text-rose-200" : "text-mute"}`}>{value.length} / {max}</span>;
}

export function StepTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#f4ede1] mt-1">{title}</h2>
      {sub && <p className="text-sm text-[#e3c2ba] mt-1">{sub}</p>}
    </div>
  );
}

export function StepButtons({ back, next }: { back?: { label: string; onClick: () => void }; next: { label: string; onClick: () => void } }) {
  return (
    <div className={`pt-4 hidden lg:flex ${back ? "justify-between" : "justify-end"}`}>
      {back && (
        <button onClick={back.onClick} className="btn-couture-glass px-5 py-3 text-sm font-medium text-[#ebd0c8] hover:text-white">
          {back.label}
        </button>
      )}
      <button onClick={next.onClick} className="btn-couture-gold px-7 py-3.5 text-sm font-semibold tracking-wide shadow-lg">
        {next.label}
      </button>
    </div>
  );
}

const PROMO_DISCOUNT_PCT = 20;
const PROMO_CODE = "WELCOME20";

/** Step 1: museum configuration (the tier). A published museum's tier is locked. */
export function TierStep({ draft, setDraft, isPublished, onNext }: { draft: MuseumData; setDraft: SetDraft; isPublished: boolean; onNext: () => void }) {
  const activeTier = TIER_CARDS.find((t) => t.id === draft.tier) ?? TIER_CARDS[1];

  return (
    <div className="space-y-5">
      <StepTitle title="Музейн загвараа сонгоорой" sub="Оруулсан мэдээлэл чинь устахгүй тул аль ч загварыг сольж үзэж болно." />

      {!isPublished && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gilt/35 bg-gradient-to-r from-[#3a0c1d]/80 via-[#2b0915]/90 to-[#3a0c1d]/80 px-4 py-2.5 text-xs sm:text-sm text-ivory">
          <span>
            <span className="text-gilt-hi mr-1.5" aria-hidden="true">✦</span>
            12-р сарыг дуустал <strong className="text-gilt-hi font-semibold">{PROMO_DISCOUNT_PCT}% хямдралтай</strong> — төлбөр дээр{" "}
            <code className="font-mono text-gilt-hi bg-black/40 px-1.5 py-0.5 rounded">{PROMO_CODE}</code> кодоо ашиглаарай.
          </span>
        </div>
      )}

      {isPublished && (
        <p className="text-sm text-blush border-l border-gilt/50 pl-4">
          Музей нийтлэгдсэн тул загвар, дүр хоёр түгжигдсэн. Зураг, бичлэг, захидлаа бол хэдийд ч засаж болно.
        </p>
      )}

      <div role="radiogroup" aria-label="Музейн загвар" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {TIER_CARDS.map((tc) => {
          const selected = draft.tier === tc.id;
          const origPrice = PRICES_MNT[tc.id];
          const promoPrice = Math.round((origPrice * (100 - PROMO_DISCOUNT_PCT)) / 100);
          return (
            <button
              key={tc.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={isPublished && !selected}
              onClick={() => setDraft((p) => ({ ...p, tier: tc.id }))}
              className={`p-4 rounded-xl text-left cursor-pointer transition-colors border flex flex-col justify-between disabled:opacity-40 disabled:cursor-not-allowed ${
                selected
                  ? "bg-gilt/12 border-gilt shadow-[0_0_0_1px_rgba(217,184,114,0.22)]"
                  : "bg-black/25 border-white/12 hover:border-gilt/50"
              }`}
            >
              <span className="block space-y-1.5">
                <span className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold tracking-wider ${selected ? "text-gilt-hi" : "text-blush"}`}>{tc.kind}</span>
                  <span className="text-[11px] text-mute">{tc.features.length} боломж</span>
                </span>
                <span className="block font-serif text-xl text-ivory">{tc.name}</span>
                <span className="block text-xs text-mute leading-relaxed">{tc.blurb}</span>
              </span>
              <span className="mt-4 pt-3 border-t border-white/10 flex items-baseline justify-between gap-2 w-full">
                <span className="flex items-baseline gap-2">
                  <span className={`font-serif text-lg tabular-nums ${selected ? "text-gilt-hi" : "text-ivory"}`}>
                    {promoPrice.toLocaleString("en-US")}₮
                  </span>
                  <span className="text-xs text-mute line-through tabular-nums">
                    {origPrice.toLocaleString("en-US")}₮
                  </span>
                </span>
                <span className={`text-xs ${selected ? "text-gilt-hi font-medium" : "text-mute"}`}>
                  {selected ? "✓ Сонгосон" : "Сонгох"}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-gilt/25 bg-black/30 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-baseline gap-2.5">
            <span className="text-xs font-semibold tracking-wider uppercase text-gilt-hi">
              {activeTier.kind} {activeTier.name}
            </span>
            <span className="text-xs text-mute">— юу хийж болох вэ?</span>
          </div>
          <span className="text-xs text-blush">{activeTier.features.length} боломж</span>
        </div>

        <ul className="mt-3.5 space-y-2.5">
          {activeTier.features.map((feat, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-sm text-[#efe4dc] leading-relaxed">
              <svg
                aria-hidden="true"
                className="w-4 h-4 text-gilt-hi shrink-0 mt-0.5"
                viewBox="0 0 16 16"
                fill="none"
              >
                <path d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{feat}</span>
            </li>
          ))}
        </ul>
      </div>

      <StepButtons next={{ label: "Дараах: Мэдээлэл оруулах", onClick: onNext }} />
    </div>
  );
}

/** Format seconds as MM:SS for audio duration display. */
function fmtAudioDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Names (the gift link follows them), the start date and who gives the gift. */
export function CoupleFields({ draft, setDraft, uploadSong, songProgress }: { draft: MuseumData; setDraft: SetDraft; uploadSong: (file: File) => void; songProgress: number | null }) {
  const [songDuration, setSongDuration] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const legacyMp3 = typeof draft.ytMusic === "string" && draft.ytMusic.startsWith("/api/media/") ? draft.ytMusic : "";
  const activeBgAudio = draft.bgMusic || legacyMp3;
  const activeBgName = draft.bgMusicName || (activeBgAudio ? "Арын ая (MP3)" : "");
  const youtubeLink = legacyMp3 ? "" : (draft.ytMusic ?? "");

  function removeBgAudio() {
    setSongDuration(null);
    setDraft((p) => {
      const hasLegacy = typeof p.ytMusic === "string" && p.ytMusic.startsWith("/api/media/");
      return {
        ...p,
        bgMusic: "",
        bgMusicName: "",
        // Never remove a user's saved YouTube link; only clear legacy MP3 path
        ...(hasLegacy ? { ytMusic: "" } : {}),
      };
    });
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={fieldLabel}>Залуугийн нэр</label>
          <input type="text" value={draft.him} onChange={(e) => { const v = e.target.value; setDraft((p) => renameCouple(p, "him", v)); }} maxLength={TEXT_LIMITS.him} className={input} placeholder="Бат" />
          <LimitCount value={draft.him} max={TEXT_LIMITS.him} />
        </div>
        <div>
          <label className={fieldLabel}>Бүсгүйн нэр</label>
          <input type="text" value={draft.her} onChange={(e) => { const v = e.target.value; setDraft((p) => renameCouple(p, "her", v)); }} maxLength={TEXT_LIMITS.her} className={input} placeholder="Сараа" />
          <LimitCount value={draft.her} max={TEXT_LIMITS.her} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={fieldLabel}>Танилцсан өдөр *</label>
          <input type="date" value={draft.start} onChange={(e) => setDraft((p) => ({ ...p, start: e.target.value }))} className={input} />
        </div>
        <div>
          <label className={fieldLabel}>Хэн нь бэлэглэж байгаа вэ?</label>
          <select value={draft.creatorRole} onChange={(e) => setDraft((p) => ({ ...p, creatorRole: e.target.value as Role }))} className={input}>
            <option value="him">Залуу нь өгч байна</option>
            <option value="her">Бүсгүй нь өгч байна</option>
          </select>
        </div>
      </div>

      <div className="space-y-4">
        {draft.tier === "3d" && (
          <div className="rounded-xl border border-gilt/25 bg-black/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#f4ede1]" htmlFor="entrance-song">
                🎵 Арын ая · MP3 (Үндсэн сонголт)
              </label>
              <span className="text-[11px] text-gilt-hi">10 МБ хүртэл · Popup гарахгүй</span>
            </div>

            <input
              ref={fileInputRef}
              className={activeBgAudio ? "sr-only" : input}
              id="entrance-song"
              type="file"
              accept=".mp3,.m4a,.ogg,.wav,audio/mpeg,audio/mp4,audio/ogg,audio/wav"
              disabled={songProgress !== null}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) {
                  setSongDuration(null);
                  uploadSong(file);
                }
              }}
            />

            {songProgress !== null && (
              <div className="space-y-1.5" aria-live="polite">
                <div className="flex items-center justify-between text-xs text-gilt-hi">
                  <span>Арын ая хуулж байна...</span>
                  <span className="tabular-nums font-medium">{songProgress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gilt transition-all duration-150"
                    style={{ width: `${Math.max(4, Math.min(100, songProgress))}%` }}
                  />
                </div>
              </div>
            )}

            {activeBgAudio ? (
              <div className="space-y-2.5 rounded-lg border border-white/10 bg-black/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#f4ede1] truncate" title={activeBgName}>
                      {activeBgName}
                    </div>
                    <div className="text-[11px] text-mute">
                      {songDuration ? `Үргэлжлэх хугацаа: ${fmtAudioDuration(songDuration)}` : "Тоглоомд ороход автоматаар давтагдан эгшиглэнэ"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={songProgress !== null}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-gilt/40 text-gilt-hi hover:bg-gilt/15 disabled:opacity-50 cursor-pointer"
                    >
                      Солих
                    </button>
                    <button
                      type="button"
                      disabled={songProgress !== null}
                      onClick={removeBgAudio}
                      className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-rose-300/35 text-rose-200 hover:bg-rose-400/15 disabled:opacity-50 cursor-pointer"
                    >
                      Устгах
                    </button>
                  </div>
                </div>
                <audio
                  key={activeBgAudio}
                  controls
                  preload="metadata"
                  className="w-full h-9"
                  src={activeBgAudio}
                  onLoadedMetadata={(e) => {
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setSongDuration(d);
                  }}
                />
              </div>
            ) : (
              <p className="text-[11px] text-mute leading-snug">
                MP3 оруулбал музейд орох товч дарахад шууд арын хөгжим болж эгшиглэнэ (видео цонх гарахгүй). Хоосон орхивол музейн төгөлдөр хуур эгшиглэнэ.
              </p>
            )}
          </div>
        )}

        <div>
          <label className={fieldLabel}>
            🎵 YouTube дууны линк {draft.tier === "3d" ? "(MP3 шаардахгүй — музейд ороход шууд эгшиглэнэ)" : "(тоглуулагчтай)"}
          </label>
          <input
            type="text"
            disabled={songProgress !== null}
            value={youtubeLink}
            onChange={(e) => setDraft((p) => ({ ...p, ytMusic: e.target.value.trim() }))}
            maxLength={256}
            className={input}
            placeholder="https://youtu.be/... эсвэл YouTube линк хуулна уу"
            autoComplete="off"
          />
          <p className="text-[11px] text-mute mt-1 leading-snug">
            {draft.tier === "3d"
              ? "Дуртай дууныхаа YouTube линкийг хуулж тавихад музейд оронгуут алтан хүрээтэй чирч зөөдөг мини-жаазаар шууд эгшиглэнэ. Хоосон орхивол музейн төгөлдөр хуур эгшиглэнэ."
              : "YouTube сонговол видео дэлгэц дээр харагдана. Хоосон орхивол музейн төгөлдөр хуур эгшиглэнэ."}
          </p>
        </div>
      </div>
    </>
  );
}

export function LetterEditor({ letter, setDraft }: { letter: string; setDraft: SetDraft }) {
  return (
    <div>
      <label className={fieldLabel}>Захидал (Музейн голд нээгдэнэ) *</label>
      <textarea
        rows={5}
        value={letter}
        maxLength={TEXT_LIMITS.letter}
        onChange={(e) => setDraft((p) => ({ ...p, letter: e.target.value }))}
        className="w-full bg-black/50 border border-white/15 rounded-lg p-3.5 text-sm text-[#f4ede1] focus:border-[#d9b872] outline-none leading-relaxed"
        placeholder="Хэлмээр байгаа үгээ чөлөөтэй бичээрэй..."
      />
      <LimitCount value={letter} max={TEXT_LIMITS.letter} />
      <div className="mt-3">
        <div className="text-[11px] font-semibold text-[#d9b872] mb-1.5 flex items-center gap-1.5">
          <span>Бэлэн санаанууд (дарвал шууд орно):</span>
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
  );
}

/** Step 4: the publish checklist; each missing item links to the step that fixes it. */
export function ReviewStep({
  checklist, photoCount, isUploadingAny, readyToPublish, isPublished, setStep, onPublish,
}: {
  checklist: CheckItem[]; photoCount: number; isUploadingAny: boolean; readyToPublish: boolean; isPublished: boolean; setStep: (n: number) => void; onPublish: () => void;
}) {
  return (
    <div className="space-y-6">
      <StepTitle title="Нийтлэхээс өмнө шалгая" sub="Яг л хайртын чинь нүдээр яаж харагдахыг орж шалгаад үзээрэй." />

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
            <button type="button" onClick={() => setStep(item.fixStep)} className="relative text-xs text-gilt-hi link-quiet cursor-pointer before:absolute before:-inset-x-2 before:-inset-y-3 before:content-['']">
              {item.ok ? "Засах" : "Нөхөх"}
            </button>
          </li>
        ))}
      </ul>

      {photoCount < 3 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-gilt/35 bg-gilt/10 px-4 py-3 text-xs sm:text-sm text-ivory">
          <p className="leading-relaxed">
            <span className="text-gilt-hi mr-1.5" aria-hidden="true">✦</span>
            Хамгийн багадаа 3 бодит зураг оруулбал музей илүү гоё харагдана.
          </p>
          <button type="button" onClick={() => setStep(3)} className="shrink-0 text-xs font-medium text-gilt-hi link-quiet cursor-pointer">
            Зураг нэмэх
          </button>
        </div>
      )}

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
        <button disabled={!readyToPublish} onClick={onPublish} className="btn btn-gilt px-6 py-3 text-sm">
          {isPublished ? "Бэлгийн картаа харах" : "Холбоос сонгож нийтлэх"}
        </button>
      </div>
    </div>
  );
}
