import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { MuseumData } from "@/lib/schema";
import { demoToken } from "@/lib/demo-storage";
import { loadStoredStudio, saveStoredStudio } from "@/lib/studio-storage";
import { loadAside, setAsideFor, swapAside } from "./asideDraft";
import { DEFAULT_LETTER } from "./constants";
import { newEditToken, ourWords, renameCouple, withBond } from "./logic";
import type { Notify } from "./useNotice";

export interface StudioSession {
  draft: MuseumData;
  setDraft: Dispatch<SetStateAction<MuseumData>>;
  editToken: string;
  setEditToken: (t: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  email: string;
  setEmail: (v: string) => void;
  step: number;
  setStep: Dispatch<SetStateAction<number>>;
  isPublished: boolean;
  setIsPublished: (v: boolean) => void;
  publishedSlug: string;
  setPublishedSlug: (v: string) => void;
}

/**
 * Restores work: from a private edit link (any device), else from this browser, else starts fresh.
 * Then keeps a copy in this browser so a refresh or closed tab never loses the museum.
 * An edit link never throws away what was being made here before: that is kept aside and offered back (`aside`).
 */
export function useDraftPersistence(s: StudioSession, notify: Notify) {
  const [hydrated, setHydrated] = useState(false);
  const [aside, setAside] = useState("");
  const leaving = useRef(false);
  const { draft, editToken, phone, email, step, isPublished, publishedSlug } = s;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const linkId = params.get("m");
      const linkToken = new URLSearchParams(window.location.hash.slice(1)).get("t");
      // Drop one-shot parameters and the edit token from the address bar; a refresh resumes from this browser's copy.
      const cleanAddress = () => window.history.replaceState(null, "", "/create");

      if (!linkId || !linkToken) cleanAddress();
      else {
        try {
          const res = await fetch(`/api/museum?id=${encodeURIComponent(linkId)}`, { headers: { "x-edit-token": linkToken } });
          const data = await res.json();
          if (cancelled) return;
          // only once there is an answer: on a slow line a reload still has the link
          cleanAddress();
          if (!res.ok) throw new Error(data.error || "Музейг нээж чадсангүй.");
          setAsideFor(data.draft.id);
          s.setDraft(data.draft);
          s.setEditToken(linkToken);
          if (data.published) {
            s.setIsPublished(true);
            s.setPublishedSlug(data.published.slug);
            s.setStep(3);
          }
          setHydrated(true);
          return;
        } catch (err) {
          if (cancelled) return;
          notify("error", ourWords(err, "Музейг чинь нээж чадсангүй. Интернэтээ шалгаад хуудсаа дахин ачаалаарай."));
        }
      }

      const urlTier = params.get("tier");
      const urlHim = params.get("him")?.trim() || "";
      const urlHer = params.get("her")?.trim() || "";
      const hasUrlPrefill = Boolean(urlHim || urlHer);

      const stored = params.get("new") ? null : loadStoredStudio();
      if (stored && !(hasUrlPrefill && stored.publishedSlug)) {
        let nextDraft = { ...stored.draft };
        if (!stored.publishedSlug) {
          if (urlTier === "1d" || urlTier === "2d" || urlTier === "3d") nextDraft.tier = urlTier;
          if (params.get("bond") === "friends") nextDraft = withBond(nextDraft, "friends", DEFAULT_LETTER);
          if (urlHim) nextDraft = renameCouple(nextDraft, "him", urlHim.slice(0, 24));
          if (urlHer) nextDraft = renameCouple(nextDraft, "her", urlHer.slice(0, 24));
        }
        s.setDraft(nextDraft);
        s.setEditToken(stored.editToken);
        s.setPhone(stored.phone);
        s.setEmail(stored.email);
        s.setStep(hasUrlPrefill ? 1 : Math.min(5, Math.max(1, stored.step)));
        if (stored.publishedSlug) {
          s.setIsPublished(true);
          s.setPublishedSlug(stored.publishedSlug);
        }
      } else {
        s.setEditToken(newEditToken());
      }
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
    // runs once on mount; the setters are stable
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const kept = loadAside();
    setAside(kept && kept.draft.id !== draft.id ? [kept.draft.him.trim(), kept.draft.her.trim()].filter(Boolean).join(" & ") || "Өмнө эхэлсэн бэлэг чинь" : "");
  }, [hydrated, draft.id]);

  const current = { draft, editToken, phone, email, step, publishedSlug: isPublished ? publishedSlug || draft.slug : null };
  const latest = useRef(current);
  latest.current = current;

  useEffect(() => {
    if (!hydrated || !editToken) return;
    const t = setTimeout(() => {
      if (!leaving.current) saveStoredStudio({ ...latest.current, savedAt: Date.now() });
    }, 400);
    return () => clearTimeout(t);
  }, [hydrated, draft, editToken, phone, email, step, isPublished, publishedSlug]);

  // A museum that already has a demo page can be bought there too, so what is changed here is sent there as well.
  // A paid gift is not touched: its changes go live only when the owner says so.
  const sent = useRef<MuseumData | null>(null);
  const send = useCallback(async () => {
    const { draft, editToken, phone, email, publishedSlug } = latest.current;
    const before = sent.current;
    if (!before || before === draft || publishedSlug || demoToken(draft.id) !== editToken) return;
    sent.current = draft;
    const { error } = await saveDraftToServer({ draft, editToken, phone, email });
    // not saved: the next change, or leaving, tries again
    if (error && sent.current === draft) sent.current = before;
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    // the first one is what was just opened, not a change
    if (!sent.current) return void (sent.current = draft);
    const t = setTimeout(send, SEND_AFTER_MS);
    return () => clearTimeout(t);
  }, [hydrated, draft, send]);

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void send();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", send);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", send);
      void send();
    };
  }, [send]);

  const backToAside = useCallback(() => {
    if (!swapAside({ ...latest.current, savedAt: Date.now() })) return;
    leaving.current = true;
    window.location.assign("/create");
  }, []);

  /** Names of the museum that was being made here before this one, and the way back to it. */
  return { aside, backToAside };
}

/** Long enough that writing a letter stays far below the server's limit on saves. */
const SEND_AFTER_MS = 4000;

// one save at a time, so that an older one can never land after a newer one
let lastSave: Promise<unknown> = Promise.resolve();
/** Resolves once every save started in this tab has its answer. */
export const savesSettled = () => lastSave;

export function saveDraftToServer(p: Parameters<typeof postDraft>[0]): ReturnType<typeof postDraft> {
  const save = lastSave.then(() => postDraft(p));
  lastSave = save;
  return save;
}

/** Saves the draft to the server. For a paid museum whose tier is unchanged, this also updates the live gift. */
async function postDraft(p: { draft: MuseumData; editToken: string; phone: string; email: string }): Promise<{ error: string | null; live: boolean; /** saved, but the address belongs to another gift */ taken?: boolean }> {
  try {
    const body = JSON.stringify({ draft: p.draft, editToken: p.editToken, recoveryPhone: p.phone, recoveryEmail: p.email });
    const res = await fetch("/api/museum", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      // finishes even if the page is closed; browsers refuse this above 64 KB
      keepalive: new Blob([body]).size < 60_000,
      signal: AbortSignal.timeout(20_000),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { error: null, live: Boolean(data.live) };
    return { error: data.error || "Хадгалахад алдаа гарлаа.", live: false, taken: typeof data.suggestion === "string" };
  } catch {
    return { error: "Сүлжээний алдаа. Интернэт холболтоо шалгаарай.", live: false };
  }
}
