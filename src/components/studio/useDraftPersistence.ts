import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { TEXT_LIMITS, type MuseumData } from "@/lib/schema";
import { loadStoredStudio, saveStoredStudio } from "@/lib/studio-storage";
import { newEditToken } from "./logic";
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
 */
export function useDraftPersistence(s: StudioSession, notify: Notify) {
  const [hydrated, setHydrated] = useState(false);
  const { draft, editToken, phone, email, step, isPublished, publishedSlug } = s;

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
          notify("error", err instanceof Error ? err.message : "Музейг нээж чадсангүй.");
        }
      }

      const stored = params.get("new") ? null : loadStoredStudio();
      if (stored) {
        s.setDraft(stored.draft);
        s.setEditToken(stored.editToken);
        s.setPhone(stored.phone);
        s.setEmail(stored.email);
        s.setStep(Math.min(5, Math.max(1, stored.step)));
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
    if (!hydrated || !editToken) return;
    const t = setTimeout(() => {
      saveStoredStudio({ draft, editToken, phone, email, step, publishedSlug: isPublished ? publishedSlug || draft.slug : null, savedAt: Date.now() });
    }, 400);
    return () => clearTimeout(t);
  }, [hydrated, draft, editToken, phone, email, step, isPublished, publishedSlug]);
}

const FIELD_NAMES: Record<string, string> = { him: "Залуугийн нэр", her: "Бүсгүйн нэр", letter: "Захидал", title: "Гарчиг", date: "Огноо", desc: "Тайлбар", sub: "Дэд гарчиг" };

/** The server only says "invalid"; name the first text field over its limit so the user can fix it. */
export function overLimitMessage(d: MuseumData): string | null {
  const over = (o: object, where: string) => {
    for (const [k, v] of Object.entries(o)) {
      const max = (TEXT_LIMITS as Record<string, number>)[k];
      if (max && FIELD_NAMES[k] && typeof v === "string" && v.length > max) return `${where}${FIELD_NAMES[k]} хэт урт байна (${v.length}/${max} тэмдэгт).`;
    }
    return null;
  };
  return over(d, "") ?? d.frames.reduce<string | null>((m, f, i) => m ?? over(f, `${i + 1}-р жааз: `), null)
    ?? d.sculpt.reduce<string | null>((m, s, i) => m ?? over(s, `Баримал #${i + 1}: `), null);
}

/** Saves the draft to the server. For a paid museum whose tier is unchanged, this also updates the live gift. */
export async function saveDraftToServer(p: { draft: MuseumData; editToken: string; phone: string; email: string }): Promise<{ error: string | null; live: boolean }> {
  try {
    const res = await fetch("/api/museum", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft: p.draft, editToken: p.editToken, recoveryPhone: p.phone, recoveryEmail: p.email }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { error: null, live: Boolean(data.live) };
    return { error: (res.status === 400 && overLimitMessage(p.draft)) || data.error || "Хадгалахад алдаа гарлаа.", live: false };
  } catch {
    return { error: "Сүлжээний алдаа. Интернэт холболтоо шалгана уу.", live: false };
  }
}
