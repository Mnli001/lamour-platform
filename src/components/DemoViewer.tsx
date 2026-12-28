"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { clearTry, loadCheck, openPaymentKey, saveCheck } from "@/lib/demo-storage";
import { trackStep } from "@/lib/analytics";
import { anyTwo, nameLabels } from "@/lib/couple-names";
import { arePals, giftMarks, giftPeople } from "@/lib/feel.mjs";
import { TEXT_LIMITS } from "@/lib/museum-contract.mjs";
import type { MuseumData, Role } from "@/lib/schema";
import { editLink, loadStoredStudio, updateStoredStudio } from "@/lib/studio-storage";
import GiftReady from "./GiftReady";
import { CastChoice } from "./BondChoice";
import GiverQuestion from "./GiverQuestion";
import { NightCurtain, worldPlate } from "./NightPalace";
import { usePrice, usePromo } from "./Promo";
import { readFive, useFive } from "@/lib/five";
import { newRoomCode } from "@/lib/friend-room";
import { fivePrice, fmtMnt } from "@/lib/promo";
import QPayCheckout from "./QPayCheckout";
import { DEFAULT_LETTER, DEMO_DEFAULTS } from "./studio/constants";
import { openFeedback } from "./Feedback";
import LetterField from "./studio/LetterField";
import { autoSlug, isSampleLetter, needsFinalCheck, ourWords } from "./studio/logic";
import { saveDraftToServer, savesSettled } from "./studio/useDraftPersistence";
import { useDemoOwner } from "./useDemoOwner";

interface DemoViewerProps {
  /** Signed media URLs so the iframe can load photos/videos on any device without cookies. */
  signedDraft: MuseumData;
  /** Opens this demo to look at; it is all a shared link carries. */
  viewKey: string;
  /** The edit token, when the visitor came through an older link that had it. */
  oldToken: string;
}

const DEFAULTS = { ...DEMO_DEFAULTS, letter: DEFAULT_LETTER };
/** The bar comes by itself when the museum never says that its lights are on. */
const BAR_LATEST_MS = 20_000;
/** How long the first visit is told that nothing has been paid. */
const CALM_MS = 6000;
const LOST = "Сүлжээний алдаа гарлаа. Интернэтээ шалгаад дахин оролдоорой.";

export default function DemoViewer({ signedDraft, viewKey, oldToken }: DemoViewerProps) {
  const { id, tier } = signedDraft;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const { token, disown } = useDemoOwner(id, viewKey, oldToken);
  const plainPrice = usePrice(tier);
  const five = useFive() && tier === "3d";
  const onSale = usePromo() !== null;
  const price = five ? fmtMnt(fivePrice(onSale)) : plainPrice;

  // Five friends try the real thing: a free room that begins at the club, not the two-person story.
  // undefined until the browser has said which package was chosen, so the palace is loaded once.
  const [room, setRoom] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (tier !== "3d" || !readFive()) return setRoom(null);
    const key = `lamour-demo-room-${id}`;
    let code = "";
    try {
      code = localStorage.getItem(key) || "";
    } catch {}
    if (!code) code = newRoomCode();
    try {
      localStorage.setItem(key, code);
    } catch {}
    setRoom(code);
  }, [id, tier]);
  const inRoom = useRef(false);
  inRoom.current = Boolean(room);
  const buy = useRef(() => {});

  const [shown, setShown] = useState(signedDraft);
  const [ready, setReady] = useState(false);
  /** The person who made it walks through it first the way the other one will; the way to give it comes after the light. */
  const [bar, setBar] = useState(false);
  const [calmLine, setCalmLine] = useState(false);
  const [copied, setCopied] = useState(false);
  const [more, setMore] = useState(false);

  // The draft as it is stored now. It may be newer than this page (edited in the studio), so it is read when the buyer opens the checkout.
  const [draft, setDraft] = useState<MuseumData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [checked, setChecked] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  // only the one who made it is on the way to buying it; a friend shown the link is not
  const [entered, setEntered] = useState<"in" | "slow" | "closed" | null>(null);
  useEffect(() => {
    if (!token || !entered) return;
    if (entered === "in") trackStep("demo", { t: tier });
    else trackStep("hitch", { d: `demo_${entered}`, t: tier });
  }, [token, entered, tier]);

  const latest = useRef(shown);
  latest.current = shown;

  function sendDraft() {
    const win = iframeRef.current?.contentWindow;
    if (!win || inRoom.current) return;
    win.postMessage({ type: "lamour-data", data: latest.current }, window.location.origin);
    win.postMessage({ type: "lamour-studio", mode: "museum", zoom: "body" }, window.location.origin);
  }

  useEffect(() => {
    let lift: ReturnType<typeof setTimeout>;
    let calmEnd: ReturnType<typeof setTimeout>;
    const marks = giftMarks(`demo-${id}`);
    const seenBefore = marks.has("opened");
    let up = false;
    function raise() {
      if (up) return;
      up = true;
      marks.add("opened");
      setBar(true);
      if (seenBefore) return;
      setCalmLine(true);
      calmEnd = setTimeout(() => setCalmLine(false), CALM_MS);
    }
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.type === "lamour-moment" && event.data.name === "opened") {
        setEntered("in");
        raise();
      }
      if (event.data?.type === "lamour-buy") return buy.current();
      if (event.data?.type !== "lamour-ready") return;
      came = true;
      sendDraft();
      clearTimeout(lift);
      lift = setTimeout(() => setReady(true), 500);
    }
    window.addEventListener("message", onMessage);
    // never keep a museum behind the curtain because one message was missed
    const latestLift = setTimeout(() => setReady(true), 9000);
    // still not in after this long: the museum has not come, or it waits for a press nobody made
    let came = false;
    const slow = setTimeout(() => setEntered((e) => e ?? (came ? "closed" : "slow")), BAR_LATEST_MS);
    const latestBar = setTimeout(raise, BAR_LATEST_MS);
    if (seenBefore) raise();
    return () => {
      window.removeEventListener("message", onMessage);
      [lift, calmEnd, latestLift, latestBar, slow].forEach(clearTimeout);
    };
  }, [id]);

  useEffect(sendDraft, [shown]);

  // among friends there is no story to wait through: the way to buy is there from the first moment
  useEffect(() => {
    if (room) setBar(true);
  }, [room]);

  // the little list closes at the next press anywhere, also one inside the museum
  useEffect(() => {
    if (!more) return;
    const close = () => setMore(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("blur", close);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("blur", close);
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [more]);

  async function copyDemoLink() {
    const link = room ? `${window.location.origin}/naiz/${room}` : `${window.location.origin}/demo/${encodeURIComponent(id)}?v=${viewKey}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Холбоосыг хуулж аваарай:", link);
    }
  }

  async function readDraft() {
    // the studio may still be sending the last change
    await savesSettled();
    const res = await fetch(`/api/museum?id=${encodeURIComponent(id)}`, { headers: { "x-edit-token": token || "" } });
    return { res, data: await res.json().catch(() => ({})) };
  }

  async function loadDraft() {
    setLoadError("");
    try {
      const { res, data } = await readDraft();
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        dialog.current?.close();
        disown();
        return;
      }
      if (!res.ok || !data.draft) throw new Error(data.error || LOST);
      if (data.published?.slug) {
        trackStep("owner");
        setPublishedSlug(data.published.slug);
      }
      setDraft(data.draft);
      setSlug((cur) => cur || data.draft.slug || "");
    } catch (err) {
      setLoadError(ourWords(err, LOST));
    }
  }

  // Back from the studio: the page itself may be the one from before the change.
  useEffect(() => {
    if (!token || loadStoredStudio()?.draft.id !== id) return;
    let gone = false;
    readDraft()
      .then(({ res, data }) => {
        if (gone || !res.ok || !data.draft) return;
        if (data.draft.tier !== tier) window.location.reload();
        else setShown(data.draft);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function openCheckout() {
    trackStep("buy", { t: tier });
    if (!dialog.current?.open) dialog.current?.showModal();
    if (!draft) void loadDraft();
  }

  buy.current = () => {
    if (token) openCheckout();
  };

  // A phone often throws this page away while the buyer is in the bank's app. Coming back, they see their payment again and it is looked for.
  useEffect(() => {
    if (!token || !openPaymentKey(id, tier)) return;
    setChecked(true);
    openCheckout();
    dialog.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  /** Only the address is chosen in the checkout. The rest is saved as it is now, not as it was when the checkout opened: it may have been edited in another tab. */
  async function saveBeforePaying(): Promise<string | null> {
    try {
      const { res, data } = await readDraft();
      if (!res.ok || !data.draft) return data.error || LOST;
      // paid in another tab meanwhile: there is nothing to save, and the next answer says so
      if (data.published?.tier === tier) return null;
      return (await saveDraftToServer({ draft: { ...data.draft, tier, slug: slug.trim() }, editToken: token || "", phone, email })).error;
    } catch {
      return LOST;
    }
  }

  function onChecked(next: MuseumData) {
    setDraft(next);
    setSlug(next.slug || "");
    setShown((s) => ({ ...s, him: next.him, her: next.her, creatorRole: next.creatorRole, start: next.start, letter: next.letter }));
    setChecked(true);
  }

  const { to } = giftPeople(shown);
  const sample = shown.him === DEFAULTS.him && shown.her === DEFAULTS.her;
  const names = sample ? (room ? "Найзууд" : "Та хоёр") : `${shown.him} & ${shown.her}`;
  const step = !draft ? "loading" : !checked && needsFinalCheck(draft, DEFAULTS) ? "check" : "pay";

  // each step begins at its own first line, wherever the one before was scrolled to, and the focus begins there too
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
    if (dialog.current?.open) dialog.current.focus();
  }, [step]);

  // paid: the museum behind is let go and the evening's last picture takes the whole screen
  if (publishedSlug && token) {
    return <GiftReady id={id} tier={tier} token={token} slug={publishedSlug} him={shown.him} her={shown.her} start={shown.start} email={email} />;
  }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col bg-wall select-none">
      <div className="relative min-h-0 flex-1">
        {room !== undefined && <iframe
          ref={iframeRef}
          src={room ? `/templates/3d.html?room=${room}&buy=parent` : `/templates/${tier}.html?preview=1&as=gift`}
          onLoad={room ? () => setReady(true) : undefined}
          className="absolute inset-0 h-full w-full border-0"
          title={`${names} — музей`}
          allow="autoplay; fullscreen; camera; microphone; xr-spatial-tracking; web-share; clipboard-write"
          allowFullScreen
        />}
      </div>
      <NightCurtain plate={worldPlate(tier)} line={room ? "Найзуудын клуб нээгдэж байна…" : token ? `${to && !sample ? to : arePals(shown) ? "Найз чинь" : "Хайртай хүн чинь"} үүнийг ингэж харна.` : ""} lifted={ready} />

      {/* Below the museum, never over it. Its place is kept from the start, so the museum does not jump when it slides in. */}
      <div className={`relative z-10 shrink-0 bg-wall ${bar ? "" : "overflow-hidden"}`}>
        <div
          inert={!bar}
          className={`relative mx-auto flex min-h-[calc(3.75rem+env(safe-area-inset-bottom))] max-w-3xl items-center gap-1.5 pl-4 pr-2.5 pb-[env(safe-area-inset-bottom)] transition-[transform,opacity] duration-500 ease-curtain ${bar ? "" : "translate-y-full opacity-0"}`}
        >
          {calmLine && token ? (
            <p role="status" className="rise-in min-w-0 flex-1 text-sm leading-tight text-ivory">
              Төлбөр гараагүй байгаа. <span className="inline-block">Тайван үзээрэй.</span>
            </p>
          ) : (
            <p className={`line-clamp-2 min-w-0 flex-1 text-base leading-tight text-ivory [overflow-wrap:anywhere] ${token ? "max-sm:invisible max-sm:h-0" : ""}`}>{names}</p>
          )}
          {token === "" && <Link href="/try" className="btn btn-gilt min-h-11 shrink-0 whitespace-nowrap px-4 text-sm">Өөрсдийнхөө музейг хийх</Link>}
          {token && (
            <>
              {!calmLine && (
                <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMore((v) => !v)} aria-expanded={more} aria-controls="demo-more" aria-label="Холбоос хуулах, санал хүсэлт" className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-blush hover:text-ivory">
                  <svg width="20" height="4" viewBox="0 0 20 4" fill="currentColor" aria-hidden="true"><circle cx="2" cy="2" r="1.7" /><circle cx="10" cy="2" r="1.7" /><circle cx="18" cy="2" r="1.7" /></svg>
                </button>
              )}
              {more && (
                <div id="demo-more" onPointerDown={(e) => e.stopPropagation()} className="rise-in absolute bottom-full right-2.5 mb-2 w-56 rounded-2xl bg-wall px-4 py-1 shadow-[0_18px_50px_-10px_rgba(0,0,0,0.95)] ring-1 ring-gilt/25 [&>.row:first-child]:border-t-0">
                  <button type="button" onClick={copyDemoLink} className="row cursor-pointer hover:text-gilt-hi">
                    {copied ? "Хуулчихлаа" : "Холбоос хуулах"}
                  </button>
                  <button type="button" onClick={() => (setMore(false), openFeedback())} className="row cursor-pointer hover:text-gilt-hi">Санал хүсэлт</button>
                </div>
              )}
              {!calmLine && (
                <Link href={editLink("", id, token)} onClick={() => { clearTry(id); trackStep("edit", { t: tier }); }} aria-label="Захидал, дүр төрх, зургаа засах" className="btn btn-line min-h-11 shrink-0 whitespace-nowrap px-4 text-[0.9375rem]">
                  Засах
                </Link>
              )}
              <button type="button" onClick={openCheckout} className="btn btn-gilt min-h-11 shrink-0 whitespace-nowrap px-4 text-[0.9375rem] tabular-nums sm:px-6">
                {room ? "Авах" : "Бэлэглэх"} · {price}
              </button>
            </>
          )}
        </div>
      </div>

      <dialog
        ref={dialog}
        aria-label={names}
        tabIndex={-1}
        className="sheet-dialog select-text outline-none"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="px-5 pb-5 sm:px-8 sm:pb-8">
          <div className="flex h-14 items-center justify-end">
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Хаах" className="-mr-2.5 flex h-11 w-11 cursor-pointer items-center justify-center text-blush hover:text-ivory">
              <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden="true"><path d="M5 5L17 17M17 5L5 17" stroke="currentColor" strokeWidth="1.5" /></svg>
            </button>
          </div>
          {step === "check" && (
            <div className="mb-6">
              <h2 className="font-display text-[2.125rem] font-medium leading-[1.05] text-balance text-ivory [overflow-wrap:anywhere]">{names}</h2>
              <p className="mt-2 text-[1.0625rem] leading-relaxed text-blush">{five ? "Нэрээ бичээд төлбөр рүү орно." : "Бэлэглэхийн өмнө нэг хараад аваарай."}</p>
            </div>
          )}

          {step === "loading" && (loadError ? (
            <div role="alert" className="space-y-4">
              <p className="text-[0.9375rem] leading-relaxed text-ivory">{loadError}</p>
              <button type="button" onClick={loadDraft} className="btn btn-line px-6 text-sm">Дахин оролдох</button>
            </div>
          ) : (
            <p role="status" className="flex justify-center py-16"><span className="night-breath h-1.5 w-1.5 rounded-full bg-gilt-hi" aria-hidden="true" /><span className="sr-only">Түр хүлээгээрэй…</span></p>
          ))}
          {step === "check" && draft && token && <FinalCheck draft={draft} token={token} five={five} onDone={onChecked} />}
          {step === "pay" && draft && token && (
            <QPayCheckout
              names={names}
              tier={tier}
              slug={slug}
              museumId={id}
              editToken={token}
              phone={phone}
              email={email}
              onSlugChange={setSlug}
              onSaveDraft={saveBeforePaying}
              onPhoneChange={setPhone}
              onEmailChange={setEmail}
              onSuccess={(data) => setPublishedSlug(data.slug)}
            />
          )}
        </div>
      </dialog>
    </div>
  );
}

/** Before paying: the things the quick demo filled in by itself, which the recipient will read. */
function FinalCheck({ draft, token, five, onDone }: { draft: MuseumData; token: string; five: boolean; onDone: (d: MuseumData) => void }) {
  const [written] = useState(() => loadCheck(draft.id, draft.letter));
  const pals = arePals(draft);
  const [cast, setCast] = useState(draft.cast);
  // five friends are asked only for two names and a day: no letter, no giver
  const label = five ? { him: "Чиний нэр", her: "Найзын нэр" } : nameLabels({ ...draft, cast });
  const sample = draft.him === DEFAULTS.him && draft.her === DEFAULTS.her;
  const [him, setHim] = useState(written?.him ?? (sample ? "" : draft.him));
  const [her, setHer] = useState(written?.her ?? (sample ? "" : draft.her));
  const [start, setStart] = useState(written?.start ?? (draft.start === DEFAULTS.start ? "" : draft.start));
  const [giver, setGiver] = useState<Role>(written?.giver ?? draft.creatorRole);
  // our sample letter was only there so that the demo has one to open
  const [letter, setLetter] = useState(written?.letter ?? (isSampleLetter(draft.letter, DEFAULTS.letter) ? "" : draft.letter));
  const touched = useRef(false);
  useEffect(() => {
    // nothing to keep before the first change
    if (!touched.current) return void (touched.current = true);
    const t = setTimeout(() => saveCheck(draft.id, draft.letter, { him, her, start, giver, letter }), 300);
    return () => clearTimeout(t);
  }, [draft.id, draft.letter, him, her, start, giver, letter]);
  const [noLetter, setNoLetter] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [missing, setMissing] = useState<"name" | "date" | "future" | null>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (noLetter) hint.current?.scrollIntoView({ block: "center" });
  }, [noLetter]);
  const [today, setToday] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setToday(new Date().toLocaleDateString("en-CA")), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const next: MuseumData = { ...draft, him: him.trim(), her: her.trim(), creatorRole: giver, start, letter: letter.trim(), cast };
    // said here in our own words: the browser says it in the language of the phone
    const wrong = !next.him || !next.her ? "name" : !start ? "date" : today && start > today ? "future" : null;
    setMissing(wrong);
    if (wrong) trackStep("hitch", { d: `check_${wrong}`, t: draft.tier });
    if (wrong) return void form.current?.querySelector<HTMLInputElement>(wrong !== "name" ? "input[type=date]" : next.him ? "[name=her]" : "[name=him]")?.focus();
    // a gift can go without a letter, but never by accident
    if (!five && !next.letter && !noLetter) {
      trackStep("hitch", { d: "check_letter", t: draft.tier });
      return setNoLetter(true);
    }
    // the address follows the names, unless it was chosen by hand
    const old = autoSlug(draft.him, draft.her);
    if (old && (next.him !== draft.him || next.her !== draft.her) && draft.slug.startsWith(old)) next.slug = autoSlug(next.him, next.her) || draft.slug;
    setSaving(true);
    setError("");
    // saved under the address it already has; the next step checks whether the new one is free
    const res = await saveDraftToServer({ draft: { ...next, slug: draft.slug }, editToken: token, phone: "", email: "" });
    setSaving(false);
    if (res.error) {
      trackStep("hitch", { d: "save_failed", t: draft.tier });
      return setError(res.error);
    }
    saveCheck(draft.id, draft.letter, null);
    updateStoredStudio(draft.id, { draft: { ...next, slug: draft.slug } });
    onDone(next);
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-5">
      {!five && <CastChoice gift={{ ...draft, cast }} onChange={setCast} />}
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm text-blush">
          {label.him}
          <input name="him" value={him} onChange={(e) => { setHim(e.target.value); setMissing(null); }} aria-invalid={missing === "name" && !him.trim()} maxLength={24} autoComplete="off" className="field mt-1.5" />
        </label>
        <label className="block text-sm text-blush">
          {label.her}
          <input name="her" value={her} onChange={(e) => { setHer(e.target.value); setMissing(null); }} aria-invalid={missing === "name" && !her.trim()} maxLength={24} autoComplete="off" className="field mt-1.5" />
        </label>
      </div>
      {missing === "name" && <p role="alert" className="!mt-2 text-sm text-gilt-hi">Хоёр нэрээ бичээрэй.</p>}
      {!five && <GiverQuestion anyone={anyTwo({ ...draft, cast })} him={him} her={her} value={giver} onChange={setGiver} />}
      <label className="block text-sm text-blush">
        {pals ? "Хэзээнээс найзууд вэ?" : "Хэзээнээс хамт вэ?"}
        <input type="date" value={start} max={today || undefined} onChange={(e) => { setStart(e.target.value); setMissing(null); }} aria-invalid={missing === "date" || missing === "future"} className="field mt-1.5" />
        {missing === "date" || missing === "future"
          ? <span role="alert" className="mt-1.5 block text-sm leading-snug text-gilt-hi">{missing === "date" ? "Өдрөө сонгоорой. Яг таараагүй ч зүгээр." : "Ирээдүйн өдөр байна. Өнгөрсөн өдөр сонгоорой."}</span>
          : <span className="mt-1.5 block text-[13px] leading-snug text-mute">{five ? "Яг таарахгүй ч зүгээр." : "Музейд хамт байсан өдрийг чинь эндээс тоолно."}</span>}
      </label>
      {!five && <LetterField
        pals={pals}
        value={letter}
        onChange={(text) => {
          setLetter(text);
          setNoLetter(false);
        }}
        className="field"
        labelClassName="mb-1.5 block text-sm text-blush"
      />}
      {noLetter && (
        <p ref={hint} role="alert" className="border-l-2 border-gilt-hi pl-3 text-[0.9375rem] leading-snug text-ivory">
          Захидал хоосон байна. Хоёр гурван үг ч болно. Эсвэл захидалгүй бэлэглэж болно.
        </p>
      )}
      {error && <p role="alert" className="border-l-2 border-gilt-hi pl-3 text-[0.9375rem] text-ivory">{error}</p>}
      <button type="submit" disabled={saving} className="btn btn-gilt min-h-14 w-full px-6 text-base">
        {saving ? "Хадгалж байна…" : five ? "Төлбөр рүү орох" : noLetter ? "Захидалгүй үргэлжлүүлэх" : "Зөв байна, үргэлжлүүлэх"}
      </button>
    </form>
  );
}
