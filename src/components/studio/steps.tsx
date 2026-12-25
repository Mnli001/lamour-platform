import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { MuseumData } from "@/lib/schema";
import BondChoice, { CastChoice } from "../BondChoice";
import ClosedRow from "../ClosedRow";
import { EXHIBITS, TERMS } from "../landing/content";
import FeedbackForm from "../FeedbackForm";
import GiverQuestion from "../GiverQuestion";
import { Price, usePromo } from "../Promo";
import { DEFAULT_LETTER, TIER_CARDS, input } from "./constants";
import { isSampleLetter, renameCouple, withBond, type CheckItem } from "./logic";
import LetterField from "./LetterField";
import { TEXT_LIMITS } from "@/lib/museum-contract.mjs";
import Upgrade3D from "../Upgrade3D";
import { anyTwo, nameLabels } from "@/lib/couple-names";
import { arePals, palWords } from "@/lib/feel.mjs";

type SetDraft = Dispatch<SetStateAction<MuseumData>>;

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

const fieldLabel = "block text-[0.9375rem] text-ivory mb-1.5";

/** "n / max" once a field nears its server limit; silent before that. */
export function LimitCount({ value, max }: { value: string; max: number }) {
  if (value.length < max * 0.8) return null;
  return <span aria-live="polite" className={`mt-1 block text-right text-[0.8125rem] tabular-nums ${value.length >= max ? "text-gilt-hi" : "text-mute"}`}>{value.length} / {max}</span>;
}

export function StepTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div>
      <h2 className="font-display text-[2.125rem] font-medium leading-[1.05] text-balance text-ivory lg:text-[2.625rem]">{title}</h2>
      {sub && <p className="mt-2 text-[1.0625rem] leading-relaxed text-balance text-blush">{sub}</p>}
    </div>
  );
}

/** The way on, always in sight at the foot of the form on wide screens; phones have the bar at the bottom of the screen. */
export function StepButtons({ back, next, quiet = false }: { back?: () => void; next: () => void; /** another button on the screen is the main one */ quiet?: boolean }) {
  return (
    <div className="step-buttons hidden items-center justify-between gap-6 lg:flex">
      {back ? (
        <button type="button" onClick={back} className="min-h-11 cursor-pointer text-[0.9375rem] text-blush link-quiet hover:text-gilt-hi">Буцах</button>
      ) : <span />}
      <button type="button" onClick={next} className={`btn ${quiet ? "btn-line" : "btn-gilt min-h-14"} px-10 text-base`}>Үргэлжлүүлэх</button>
    </div>
  );
}

/** What a version holds, for two friends: the same places, other gestures. */
const palFeature = (feat: string) => palWords(feat
  .replace("Гараас нь хөтөлж, гарыг нь үнсэж, хамтдаа вальс бүжиглэнэ", "Алга цохиж, хамтдаа инээж, хөгжилтэй бүжиглэнэ")
  .replace("гар үнсэх, өвдөг сөгдөх зэрэг поз", "алга цохих, баярлах зэрэг поз")
  .replace("Вальсын талбай дээр бүжиглэж, лаатай ширээнд болзоно", "Бүжгийн талбай дээр бүжиглэж, лаатай ширээнд хамт хооллоно")
  .replace("«Хайрын эрх»", "«Найзын эрх»"));

/** Step 1: where the two of them will meet, chosen by looking. A published museum keeps its version. */
export function TierStep({ draft, setDraft, editToken, isPublished, onNext, onStartOver }: { draft: MuseumData; setDraft: SetDraft; editToken: string; isPublished: boolean; onNext: () => void; onStartOver: () => void }) {
  const activeTier = TIER_CARDS.find((t) => t.id === draft.tier) ?? TIER_CARDS[1];
  const promo = usePromo();

  return (
    <div className="space-y-6">
      <StepTitle title="Хаана уулзах вэ?" sub={isPublished ? undefined : "Аль алиныг нь сольж үзээрэй. Оруулсан зүйл чинь устахгүй."} />

      <BondChoice value={draft.bond} disabled={isPublished} onChange={(bond) => setDraft((p) => withBond(p, bond, DEFAULT_LETTER))} />

      {isPublished && (
        <p className="text-[0.9375rem] leading-relaxed text-blush">{draft.tier === "3d" ? "Нээгдсэн бэлгийн загвар, дүр хоёр хэвээрээ үлдэнэ." : "Нээгдсэн бэлгийн дүр хэвээрээ үлдэнэ."} Зураг, бичлэг, захидлаа хэдийд ч засаж болно.</p>
      )}

      {isPublished && draft.tier !== "3d" && <Upgrade3D from={draft.tier} museumId={draft.id} editToken={editToken} onDone={() => setDraft((p) => ({ ...p, tier: "3d" }))} />}

      <div role="radiogroup" aria-label="Музейн загвар" className="space-y-3.5">
        {TIER_CARDS.map((tc) => {
          const selected = draft.tier === tc.id;
          return (
            <button
              key={tc.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={isPublished && !selected}
              onClick={(e) => {
                setDraft((p) => ({ ...p, tier: tc.id }));
                // the chosen one is never left half under the button
                if (matchMedia("(min-width: 1024px)").matches) e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" });
              }}
              className="world-choice"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/hero/world-${tc.id}-card.webp?v=4`} alt="" className={`absolute inset-0 h-full w-full object-cover ${tc.id === "2d" ? "object-[50%_30%]" : "object-[50%_70%]"} ${tc.id === "1d" ? "lg:object-[50%_50%]" : "lg:object-[50%_22%]"}`} />
              <span className="world-dark" />
              <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-t from-[rgba(10,3,6,0.92)] via-[rgba(10,3,6,0.6)] to-transparent px-5 pb-4 pt-16 text-left">
                <span className="min-w-0">
                  <span className="block font-display text-[1.75rem] leading-none text-ivory">{tc.kind} {tc.name}</span>
                  <span className="mt-1.5 block text-sm leading-snug text-ivory/80">{EXHIBITS[tc.id].how}</span>
                </span>
                <span className="flex items-baseline gap-2.5 text-lg tabular-nums text-gilt-hi">
                  <Price tier={tc.id} className="block text-right" oldClassName="text-right text-[0.8125rem] leading-tight text-blush" />
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {!isPublished && (
        <p className="text-[0.9375rem] leading-relaxed text-blush">
          {promo && <span className="block text-gilt-hi">{promo.label} {promo.percent}% хямдралтай. Төлөхөд өөрөө хасагдана.</span>}
          Хийж үзэх үнэгүй. Таалагдвал {TERMS.toLowerCase()}
        </p>
      )}

      <div>
        <ClosedRow label="Дотор нь юу байдаг вэ?">
          <p className="font-display text-[1.375rem] leading-tight text-gilt-hi">{activeTier.kind} {activeTier.name}</p>
          <ul className="mt-3 space-y-2 text-[0.9375rem] leading-relaxed text-blush">
            {activeTier.features.map((feat) => <li key={feat}>{arePals(draft) ? palFeature(feat) : feat}.</li>)}
          </ul>
        </ClosedRow>
      </div>

      <button type="button" onClick={onStartOver} className="min-h-11 cursor-pointer text-sm text-mute link-quiet hover:text-ivory lg:hidden">Шинээр эхлэх</button>

      <StepButtons quiet={isPublished} next={onNext} />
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

/** The couple's own song: a file that plays from the door (3D), and a YouTube link. A closed row until somebody wants it. */
export function SongFields({ draft, setDraft, uploadSong, songProgress }: { draft: MuseumData; setDraft: SetDraft; uploadSong: (file: File) => void; songProgress: number | null }) {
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

  // the 1D album has no player for a song
  if (draft.tier === "1d") return null;
  const song = songProgress !== null ? `${songProgress}%` : activeBgAudio ? activeBgName : youtubeLink ? "YouTube" : "";

  return (
    <ClosedRow label="Та хоёрын дуу" value={song}>
      <div className="space-y-5">
        {draft.tier === "3d" && (
          <div className="space-y-3">
            {!activeBgAudio && songProgress === null && (
              <label htmlFor="entrance-song" className="btn btn-line min-h-12 cursor-pointer px-6 text-[0.9375rem]">Дуугаа оруулах</label>
            )}
            <input
              ref={fileInputRef}
              className="sr-only"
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
                <div className="flex items-center justify-between text-[0.8125rem] text-gilt-hi">
                  <span>Арын ая орж байна…</span>
                  <span className="tabular-nums font-medium">{songProgress}%</span>
                </div>
                <div className="h-0.5 w-full overflow-hidden bg-gilt/20">
                  <div
                    className="h-full bg-gilt-hi transition-all duration-150"
                    style={{ width: `${Math.max(4, Math.min(100, songProgress))}%` }}
                  />
                </div>
              </div>
            )}

            {activeBgAudio ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-base text-ivory truncate" title={activeBgName}>
                      {activeBgName}
                    </div>
                    <div className="text-[0.8125rem] text-mute">
                      {songDuration ? `${fmtAudioDuration(songDuration)} минут` : "Музейд ороход эгшиглэнэ"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={songProgress !== null}
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-11 cursor-pointer px-2 text-sm text-gilt-hi link-quiet disabled:opacity-50"
                    >
                      Солих
                    </button>
                    <button
                      type="button"
                      disabled={songProgress !== null}
                      onClick={removeBgAudio}
                      className="min-h-11 cursor-pointer px-2 text-sm text-blush link-quiet disabled:opacity-50"
                    >
                      Хасах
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
              <p className="text-[0.8125rem] text-mute leading-relaxed">
                Музейд ороход энэ дуу эгшиглэнэ. Хоосон орхивол төгөлдөр хуурын ая тоглоно. MP3, 10 МБ хүртэл.
              </p>
            )}
          </div>
        )}

        <div>
            <label className={fieldLabel} htmlFor="studio-youtube">{draft.tier === "3d" ? "Эсвэл YouTube холбоос" : "YouTube холбоос"}</label>
            <input
              id="studio-youtube"
              type="text"
              inputMode="url"
              disabled={songProgress !== null}
              value={youtubeLink}
              onChange={(e) => setDraft((p) => ({ ...p, ytMusic: e.target.value.trim() }))}
              maxLength={256}
              className={input}
              placeholder="https://youtu.be/…"
              autoComplete="off"
              aria-describedby="studio-youtube-help"
            />
            <p id="studio-youtube-help" className="text-[0.8125rem] text-mute mt-1.5 leading-relaxed">
              {draft.tier === "3d"
                ? "Жижиг цонхонд тоглоно. Дуугаа файлаар оруулсан бол түүнийг нь тоглуулна."
                : "Музейн пянз тоглуулагч дээр хүлээж байгаад, дарахад тоглоно."}
            </p>
        </div>
      </div>
    </ClosedRow>
  );
}

/** Names (the gift link follows them), who gives the gift, and the day it all began. */
export function CoupleFields({ draft, setDraft }: { draft: MuseumData; setDraft: SetDraft }) {
  const label = nameLabels(draft);
  return (
    <>
      <CastChoice gift={draft} onChange={(cast) => setDraft((p) => ({ ...p, cast }))} />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={fieldLabel} htmlFor="studio-him">{label.him}</label>
          <input id="studio-him" type="text" autoComplete="off" value={draft.him} onChange={(e) => { const v = e.target.value; setDraft((p) => renameCouple(p, "him", v)); }} maxLength={TEXT_LIMITS.him} className={input} placeholder="Бат" />
          <LimitCount value={draft.him} max={TEXT_LIMITS.him} />
        </div>
        <div>
          <label className={fieldLabel} htmlFor="studio-her">{label.her}</label>
          <input id="studio-her" type="text" autoComplete="off" value={draft.her} onChange={(e) => { const v = e.target.value; setDraft((p) => renameCouple(p, "her", v)); }} maxLength={TEXT_LIMITS.her} className={input} placeholder="Сараа" />
          <LimitCount value={draft.her} max={TEXT_LIMITS.her} />
        </div>
      </div>

      <GiverQuestion anyone={anyTwo(draft)} him={draft.him} her={draft.her} value={draft.creatorRole} onChange={(role) => setDraft((p) => ({ ...p, creatorRole: role }))} />

      <div>
        <label className={fieldLabel} htmlFor="studio-start">Танилцсан өдөр</label>
        <input id="studio-start" type="date" max="2100-12-31" value={draft.start} onChange={(e) => setDraft((p) => ({ ...p, start: e.target.value }))} className={input} />
      </div>
    </>
  );
}

/** A museum that began as a free demo still holds our sample letter; the field is empty then, so nobody mistakes it for their own. */
export function LetterEditor({ letter, setDraft, pals }: { letter: string; setDraft: SetDraft; pals: boolean }) {
  const sample = isSampleLetter(letter, DEFAULT_LETTER);
  return (
    <div>
      <LetterField
        id="studio-letter"
        pals={pals}
        value={sample ? "" : letter}
        onChange={(text) => setDraft((p) => ({ ...p, letter: text }))}
        className={input}
        labelClassName={fieldLabel}
      />
      {sample && <p className="mt-2 text-sm text-gilt-hi">Одоохондоо бидний жишээ захидал байгаа. Бичиж эхлэхэд чинь солигдоно.</p>}
    </div>
  );
}

/** A friendly nudge that never blocks publishing. */
function Hint({ children, action, onClick }: { children: ReactNode; action: string; onClick: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-0.5 text-[0.9375rem] text-blush">
      <p className="grow basis-64 leading-relaxed">{children}</p>
      <button type="button" onClick={onClick} className="min-h-11 shrink-0 cursor-pointer text-gilt-hi link-quiet">
        {action}
      </button>
    </div>
  );
}

/** Step 4: the publish checklist; each missing item links to the step that fixes it. */
export function ReviewStep({
  pals, checklist, untouched, photoCount, isUploadingAny, readyToPublish, isPublished, setStep, onPublish, wish,
}: {
  pals: boolean; checklist: CheckItem[]; untouched: string[]; photoCount: number; isUploadingAny: boolean; readyToPublish: boolean; isPublished: boolean; setStep: (n: number) => void; onPublish: () => void;
  /** whose museum a wish is for */
  wish: { museumId: string; names: string; tier: string };
}) {
  return (
    <div className="space-y-6">
      <StepTitle title={pals ? "Найзынхаа нүдээр хараарай" : "Хайртынхаа нүдээр хараарай"} sub="Өгөхөөсөө өмнө дотор нь нэг ороод үзээрэй." />

      <ul className="[&>li:first-child]:border-t-0">
        {checklist.map((item) => (
          <li key={item.label} className="row !min-h-14">
            <span className="flex items-center gap-3.5">
              <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.ok && !item.sample ? "bg-gilt-hi shadow-[0_0_14px_3px_rgba(255,201,120,0.45)]" : "border border-gilt/60"}`} />
              <span className={item.ok && !item.sample ? "text-ivory" : "text-gilt-hi"}>
                {item.label}
                {item.ok && item.sample ? <span className="text-sm text-mute"> · жишээ хэвээрээ</span> : <span className="sr-only">{item.ok ? " бэлэн" : " дутуу"}</span>}
              </span>
            </span>
            <button type="button" onClick={() => setStep(item.fixStep)} className="min-h-11 shrink-0 cursor-pointer pl-3 text-sm text-gilt-hi link-quiet">
              {!item.ok ? "Нөхөх" : item.sample ? "Солих" : "Засах"}
            </button>
          </li>
        ))}
      </ul>

      {!isPublished && untouched.length > 0 && (
        <Hint action="Өөрийнхөөрөө бичих" onClick={() => setStep(2)}>
          {capital(untouched.join(", "))} чинь одоогоор бидний бичсэн жишээ хэвээрээ байна. {pals ? "Найздаа" : "Хайртдаа"} өгөхөөсөө өмнө өөрийнхөөрөө солиорой.
        </Hint>
      )}
      {photoCount < 3 && (
        <Hint action="Зураг нэмэх" onClick={() => setStep(3)}>3-аас дээш зураг оруулбал музей илүү гоё харагдана.</Hint>
      )}

      <div className="border-y border-gilt/15 py-5">
        <FeedbackForm
          key={wish.museumId}
          label="Ертөнцдөө өөр юу нэмүүлмээр байна?"
          placeholder="Жишээ нь: манай нохой хажуугаар гүйж явдаг бай"
          note="Нэг зүйл бичээрэй. Бүгдийг амлаж чадахгүй ч болохыг нь нэмж өгнө."
          thanks="Хүсэлт чинь очлоо. Болох бол нэмнэ."
          reply="Хариуг үлдээсэн хаягаар чинь бичнэ."
          about={{ kind: "wish", ...wish }}
          keep={`lamour-wish-${wish.museumId}`}
        />
      </div>

      <p className="text-[0.9375rem] leading-relaxed text-blush">
        {isUploadingAny
          ? "Файл орж дуусахыг хүлээгээрэй."
          : readyToPublish
            ? isPublished
              ? "Бүгд бэлэн. «Өөрчлөлтөө нийтлэх» товчоор музейгээ шинэчилнэ."
              : "Бүгд бэлэн. Сэтгэлд хүрвэл хаягаа сонгоод нээгээрэй."
            : "Дутуугаа нөхсөний дараа үргэлжлүүлж болно."}
      </p>

      <div className="step-buttons hidden items-center justify-between gap-6 lg:flex">
        <button type="button" onClick={() => setStep(3)} className="min-h-11 cursor-pointer text-[0.9375rem] text-blush link-quiet hover:text-gilt-hi">Буцах</button>
        <button type="button" disabled={!readyToPublish} onClick={onPublish} className={`btn ${isPublished ? "btn-line" : "btn-gilt min-h-14"} px-8 text-base`}>
          {isPublished ? "Бэлгийн картаа харах" : "Үргэлжлүүлэх"}
        </button>
      </div>
    </div>
  );
}
