"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { giftMarks } from "@/lib/feel.mjs";
import { DELETE_AFTER_CLOSED_DAYS, STORAGE_DAYS } from "@/lib/site";
import type { Tier } from "@/lib/schema";
import ClosedRow from "./ClosedRow";
import Upgrade3D from "./Upgrade3D";

// the card and its QR library load only when somebody wants a card
// Without its own place to wait, the whole evening would hide while the card loads, and then begin again.
const QRGiftCard = dynamic(() => import("./QRGiftCard"), {
  loading: () => <p role="status" className="flex aspect-[3/2] items-center justify-center text-[0.9375rem] text-blush">Картыг чинь зурж байна…</p>,
});

const MESSAGE = "Чамд нэг юм хийлээ. Тайван үедээ нээгээрэй.";
const OTHER_MESSAGES = ["Дуугаа нээгээд үзээрэй.", "Хэлж чаддаггүй юмаа энд бичлээ."];

type Way = "send" | "show" | "card";
const WAYS: { id: Way; label: string }[] = [
  { id: "send", label: "Одоо явуулна" },
  { id: "show", label: "Уулзаад үзүүлнэ" },
  { id: "card", label: "Картаар өгнө" },
];

/** true once per gift in this browser: the first time the finished gift is shown here. */
export function useFirstShow(slug: string): boolean | null {
  const [first, setFirst] = useState<boolean | null>(null);
  useEffect(() => {
    const marks = giftMarks(`paid-${slug}`);
    const fresh = !marks.has("opened");
    setFirst((cur) => cur ?? fresh);
    marks.add("opened");
  }, [slug]);
  return first;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt("Эндээс хуулж аваарай:", text);
    return false;
  }
}

/**
 * The gift is paid for and nobody knows yet: how to hand it over, one way at a time, and the private link for changing it.
 * `delay` holds the words back for the seconds the lights need; that the money arrived is said at once.
 */
export default function GiveGift({ slug, tier, him, her, start, email, editUrl, owner, onUpgraded, delay = 0 }: {
  slug: string;
  tier: Tier;
  him: string;
  her: string;
  start?: string;
  email?: string;
  /** Private link that reopens this museum in the studio. */
  editUrl?: string;
  /** lets a 1D or 2D gift become a palace from here */
  owner?: { museumId: string; editToken: string };
  onUpgraded?: () => void;
  delay?: number;
}) {
  const [origin, setOrigin] = useState("");
  const [way, setWay] = useState<Way | null>(null);
  const [copied, setCopied] = useState<"gift" | "edit" | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** whether the room of five came with this palace; null until the server has said */
  const [room, setRoom] = useState<boolean | null>(null);

  useEffect(() => {
    if (tier !== "3d" || !owner?.editToken) return;
    let alive = true;
    fetch("/api/qpay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "package", ...owner }) })
      .then((r) => r.json())
      .then((d) => alive && d.ok && setRoom(d.five))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tier, owner?.museumId, owner?.editToken]);

  useEffect(() => setOrigin(window.location.origin), []);
  const giftUrl = origin ? `${origin}/s/${slug}` : "";
  const after = (s: number) => ({ "--d": `${delay ? delay + s : 0}s` }) as CSSProperties;
  const cleanEmail = email?.trim() || "";

  useEffect(() => {
    if (!way) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [way]);

  async function copy(which: "gift" | "edit", text: string) {
    if (!(await copyText(text))) return;
    setCopied(which);
    setTimeout(() => setCopied(null), 2500);
  }

  const panels: Record<Way, ReactNode> = {
    send: <SendNow url={giftUrl} />,
    show: <ShowInPerson url={giftUrl} />,
    card: <QRGiftCard slug={slug} tier={tier} him={him} her={her} start={start} />,
  };

  return (
    <div className="text-left">
      <div className="text-center">
        <p role="status" className="text-[0.9375rem] text-gilt-hi [overflow-wrap:anywhere] [text-shadow:0_1px_10px_rgba(10,3,6,0.9)]">
          Төлбөр орлоо.
          {cleanEmail && <span className="block text-sm text-blush">Холбоосыг и-мэйлээр бас явуулна: {cleanEmail}</span>}
        </p>
        <h2 style={after(0)} className="rise-in mt-3 font-display text-[2.625rem] font-medium leading-none text-ivory sm:text-6xl">Бэлэг бэлэн боллоо.</h2>
        <p style={after(0.5)} className="rise-in mt-3 text-[1.0625rem] text-blush">Одоохондоо хэн ч мэдэхгүй байгаа.</p>
      </div>

      <div style={after(1)} className="rise-in mt-9">
        <h3 className="text-center text-[0.9375rem] text-ivory">Яаж өгөх вэ?</h3>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {WAYS.map((w) => {
            const open = way === w.id;
            return [
              <button key={w.id} type="button" aria-expanded={open} onClick={() => setWay(open ? null : w.id)} className="choice min-h-14 px-4 font-display text-[1.375rem] leading-tight">
                {w.label}
              </button>,
              open && (
                <div key={`${w.id}-panel`} ref={panel} style={{ "--d": "0s" } as CSSProperties} className="rise-in scroll-mb-8 scroll-mt-8 px-1 py-4 sm:order-last sm:col-span-3">
                  {panels[w.id]}
                </div>
              ),
            ];
          })}
        </div>
      </div>

      <div style={after(1.4)} className="rise-in mt-9 space-y-6">
        <div className="row !min-h-14 flex-wrap !gap-y-0 py-1.5">
          <span className="min-w-0 flex-1 basis-52">
            <span className="block text-sm text-mute">Бэлгийн холбоос</span>
            <span className="block break-all text-[0.9375rem]">{giftUrl.replace(/^https?:\/\//, "")}</span>
          </span>
          <span className="flex shrink-0 items-center gap-4 text-sm">
            <a href={giftUrl || "#"} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-blush link-quiet hover:text-gilt-hi">Нээж үзэх</a>
            <button type="button" onClick={() => copy("gift", giftUrl)} className="min-h-11 min-w-16 cursor-pointer text-right text-gilt-hi link-quiet">
              {copied === "gift" ? "Хуулчихлаа" : "Хуулах"}
            </button>
          </span>
        </div>

        {tier === "3d" && room === false && owner ? (
          <Upgrade3D from="3d" {...owner} onDone={() => setRoom(true)} />
        ) : tier === "3d" ? (
          <section aria-label="Найзуудаа урих" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl bg-black/30 px-5 py-4">
            <div className="min-w-0 flex-1 basis-56">
              <h3 className="text-[0.9375rem] text-ivory">Тавуулаа орох</h3>
              <p className="mt-1 text-sm leading-relaxed text-blush">Энэ ордонд тав хүртэл хүн хамт орж тоглоно. Багцад чинь багтсан.</p>
            </div>
            <a href={`/naiz?gift=${slug}`} target="_blank" rel="noopener" className="btn btn-line px-6 text-sm">Найзуудаа урих</a>
          </section>
        ) : (
          owner?.editToken && onUpgraded && <Upgrade3D from={tier} {...owner} onDone={onUpgraded} />
        )}

        {editUrl && (
          <section aria-label="Засах холбоос" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl bg-black/30 px-5 py-4">
            <div className="min-w-0 flex-1 basis-56">
              <h3 className="text-[0.9375rem] text-ivory">Засах холбоос</h3>
              <p className="mt-1 text-sm leading-relaxed text-blush">Үүгээр хэдийд ч орж засаж болно. Бусдад бүү өгөөрэй.</p>
            </div>
            <button type="button" onClick={() => copy("edit", editUrl)} aria-label="Засах холбоосыг хуулах" className="btn btn-line px-6 text-sm">
              {copied === "edit" ? "Хуулчихлаа" : "Хуулах"}
            </button>
          </section>
        )}

        <ClosedRow label="Өөртөө хадгалах зүйлс">
          <p className="text-[0.9375rem] leading-relaxed text-blush">
            Музей {STORAGE_DAYS} хоног нээлттэй. Хаагдахаас нь өмнө, эсвэл хаагдсанаас нь хойш {DELETE_AFTER_CLOSED_DAYS} хоногийн дотор сунгаж болно. Дараа нь зураг, захидал бүрмөсөн устна.
          </p>
          <a href={`/renew/${slug}`} className="mt-1 inline-flex min-h-11 items-center text-sm text-gilt-hi link-quiet">Хугацааг нь сунгах</a>
        </ClosedRow>
      </div>
    </div>
  );
}

/** A message in the giver's own words, with the link behind it. */
function SendNow({ url }: { url: string }) {
  const [text, setText] = useState(MESSAGE);
  const [canShare, setCanShare] = useState(true);
  const [done, setDone] = useState(false);

  useEffect(() => setCanShare(typeof navigator.share === "function"), []);

  /** One of our lines makes room for another; anything typed by hand stays and is added to. */
  function use(line: string) {
    const ours = !text.trim() || [MESSAGE, ...OTHER_MESSAGES].includes(text.trim());
    setText(ours ? line : `${text.trim()} ${line}`);
  }

  async function send() {
    const message = text.trim();
    if (canShare) {
      try {
        await navigator.share({ ...(message && { text: message }), url });
        return;
      } catch (err) {
        // changed their mind: nothing is copied behind their back
        if ((err as { name?: string } | null)?.name === "AbortError") return;
      }
    }
    setDone(await copyText([message, url].filter(Boolean).join("\n")));
  }

  return (
    <div>
      <label className="block text-sm text-blush">
        Юу гэж бичих вэ?
        <textarea
          value={text}
          rows={2}
          maxLength={500}
          onChange={(e) => {
            setText(e.target.value);
            setDone(false);
          }}
          className="field mt-2 !rounded-2xl font-display !text-xl leading-snug"
        />
      </label>
      <div className="mt-2 flex flex-wrap gap-x-5">
        {[MESSAGE, ...OTHER_MESSAGES].filter((m) => m !== text.trim()).slice(0, 2).map((line) => (
          <button key={line} type="button" onClick={() => use(line)} className="min-h-11 cursor-pointer text-left text-sm text-blush link-quiet hover:text-gilt-hi">{line}</button>
        ))}
      </div>
      <button type="button" onClick={send} disabled={!url} className="btn btn-gilt mt-3 w-full px-6 text-base">{canShare ? "Явуулах" : "Хуулаад явуулах"}</button>
      <p role="status" className="mt-2 min-h-5 text-center text-sm text-gilt-hi">{done ? "Хуулчихлаа. Одоо илгээхэд бэлэн." : ""}</p>
    </div>
  );
}

/** The code as large as the phone allows, to be read from another phone. */
function ShowInPerson({ url }: { url: string }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    import("qrcode")
      .then((m) => m.default.toDataURL(url, { width: 900, margin: 2, color: { dark: "#1a060b", light: "#fffaf0" } }))
      .then((d) => alive && setSrc(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [url]);

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="aspect-square w-full max-w-[22rem] overflow-hidden rounded-2xl bg-[#fffaf0] shadow-[0_0_90px_-10px_rgba(255,184,92,0.45)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src && <img src={src} alt="Бэлгийг нээх QR код" className="h-full w-full" />}
        {failed && <p className="flex h-full items-center justify-center break-all px-6 text-base text-ink">{url}</p>}
      </div>
      <p className="font-display text-2xl leading-tight text-balance text-ivory">«Утсаараа үүнийг уншуулчих даа.»</p>
    </div>
  );
}
