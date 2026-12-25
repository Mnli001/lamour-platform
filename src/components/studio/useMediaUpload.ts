import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { trackStep } from "@/lib/analytics";
import type { MuseumData } from "@/lib/schema";
import { batchTargets, ourWords, patchFrame } from "./logic";
import type { Notify } from "./useNotice";
import { MAX_IMAGE, MAX_VIDEO } from "@/lib/upload-limits";

export type LocalPreview = { url: string; type: "image" | "video" };

// Serialize canvas photo compression (1 at a time) so batch uploads never spike RAM on older iPhones, while network uploads still run 3 in parallel.
let compressQueue: Promise<unknown> = Promise.resolve();
function enqueueCompress<T>(fn: () => Promise<T>): Promise<T> {
  const next = compressQueue.then(fn, fn);
  compressQueue = next.catch(() => {});
  return next;
}

/** Shrinks a photo to WebP (or whatever the browser can encode) before upload; the original on failure. */
function compressImageToWebP(file: File, maxDim: number): Promise<File> {
  return enqueueCompress(() => new Promise((resolve) => {
    const srcUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(srcUrl);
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
      const releaseCanvas = () => { canvas.width = 0; canvas.height = 0; };
      const finish = (blob: Blob | null) => {
        if (!blob) { releaseCanvas(); return resolve(file); }
        // Safari often ignores "image/webp" and returns a huge uncompressed PNG; re-encode as JPEG so iPhone uploads stay small.
        if (blob.type === "image/png" && file.type !== "image/png") {
          canvas.toBlob(
            (jpg) => {
              releaseCanvas();
              const chosen = jpg && jpg.size < blob.size ? jpg : blob;
              const ext = chosen.type === "image/jpeg" ? ".jpg" : ".png";
              resolve(new File([chosen], file.name.replace(/\.[^.]+$/, "") + ext, { type: chosen.type || "image/jpeg" }));
            },
            "image/jpeg",
            0.82
          );
          return;
        }
        releaseCanvas();
        const ext = blob.type === "image/webp" ? ".webp" : blob.type === "image/jpeg" ? ".jpg" : ".png";
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, "") + ext, { type: blob.type || "image/png" }));
      };
      canvas.toBlob(finish, "image/webp", 0.80);
    };
    img.onerror = () => {
      URL.revokeObjectURL(srcUrl);
      resolve(file);
    };
    img.src = srcUrl;
  }));
}

/** The line or the server failed on the way: the file itself is fine, so it is kept for another try. */
class LineDropped extends Error {}

// If direct R2 PUT fails with a network/CORS error once (e.g. R2 CORS not yet configured), skip retrying it for the rest of this session.
let directR2Blocked = false;

/** Fallback: sends the file through Railway (/api/upload), which streams it to R2 or local disk. Retries once on transient network drop (e.g. mobile file picker opening). */
async function sendFileViaServer(file: File, museumId: string, editToken: string, onProgress: (pct: number) => void): Promise<{ url: string; mediaType: "image" | "video" }> {
  const attempt = () =>
    new Promise<{ url: string; mediaType: "image" | "video" }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/upload");
      xhr.timeout = 180_000;
      xhr.setRequestHeader("x-museum-id", museumId);
      xhr.setRequestHeader("x-edit-token", editToken);
      xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name || ""));
      if (file.type) xhr.setRequestHeader("content-type", file.type);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) onProgress(Math.min(95, Math.max(8, Math.round((ev.loaded / ev.total) * 95))));
      };
      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300 && parsed.url) resolve(parsed);
          else reject(new (xhr.status >= 500 ? LineDropped : Error)(parsed.error || "Хуулахад алдаа гарлаа."));
        } catch {
          reject(new LineDropped("Серверийн хариу буруу байна."));
        }
      };
      xhr.onerror = () => reject(new Error("NET_ERR"));
      xhr.ontimeout = () => reject(new Error("NET_ERR"));
      xhr.send(file);
    });
  try {
    return await attempt();
  } catch (err) {
    if (err instanceof Error && err.message === "NET_ERR") {
      await new Promise((r) => setTimeout(r, 600));
      try {
        return await attempt();
      } catch {
        throw new LineDropped("Сүлжээний алдаа гарлаа. Дахин оролдоорой.");
      }
    }
    throw err;
  }
}

async function putDirectToR2(putUrl: string, file: File, mime: string, onProgress: (pct: number) => void): Promise<void> {
  const attempt = () =>
    new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", putUrl);
      xhr.timeout = 180_000;
      if (mime) xhr.setRequestHeader("Content-Type", mime);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) onProgress(Math.min(92, Math.max(10, Math.round((ev.loaded / ev.total) * 92))));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error(`R2_STATUS_${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error("R2_CORS_OR_NET"));
      xhr.ontimeout = () => reject(new Error("R2_CORS_OR_NET"));
      xhr.send(file);
    });
  try {
    await attempt();
  } catch (err) {
    // Mobile file pickers can briefly suspend the tab and drop an in-flight socket; retry once before falling back.
    if (err instanceof Error && err.message === "R2_CORS_OR_NET") {
      await new Promise((r) => setTimeout(r, 500));
      await attempt();
      return;
    }
    throw err;
  }
}

/**
 * Tries 1-hop direct browser -> Cloudflare R2 PUT first for ~2x faster uploads.
 * Automatically falls back to /api/upload if R2 CORS isn't enabled yet or if storage is local.
 */
async function sendFile(file: File, museumId: string, editToken: string, onProgress: (pct: number) => void): Promise<{ url: string; mediaType: "image" | "video" }> {
  if (!directR2Blocked) {
    try {
      const preRes = await fetch("/api/upload/presign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          museumId,
          editToken,
          fileName: file.name || "",
          contentType: file.type || "",
          bytes: file.size,
        }),
      });
      const pre = (await preRes.json().catch(() => ({}))) as {
        direct?: boolean;
        putUrl?: string;
        name?: string;
        mime?: string;
        mediaType?: "image" | "video";
        error?: string;
      };
      if (!preRes.ok && pre.error) throw new Error(pre.error);
      if (pre.direct && pre.putUrl && pre.name) {
        try {
          await putDirectToR2(pre.putUrl, file, pre.mime || file.type || "application/octet-stream", onProgress);
          onProgress(96);
          const confRes = await fetch("/api/upload/confirm", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ museumId, editToken, name: pre.name, mediaType: pre.mediaType, action: "confirm" }),
          });
          const conf = (await confRes.json().catch(() => ({}))) as { url?: string; mediaType?: "image" | "video"; error?: string };
          if (confRes.ok && conf.url && conf.mediaType) {
            return { url: conf.url, mediaType: conf.mediaType };
          }
          throw new Error(conf.error || "Файл баталгаажуулахад алдаа гарлаа.");
        } catch (directErr) {
          // Cancel the unused reservation and silently fall back to /api/upload so uploads never break.
          void fetch("/api/upload/confirm", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ museumId, editToken, name: pre.name, action: "cancel" }),
          }).catch(() => {});
          if (directErr instanceof Error && directErr.message === "R2_CORS_OR_NET") {
            directR2Blocked = true;
          }
        }
      }
    } catch (preErr) {
      // Business-rule refusals (size/type/quota/owner) should surface immediately; network issues fall through.
      if (preErr instanceof Error && /хэт том|хэт олон|дэмжигдэхгүй|эрхгүй|Зөвхөн зураг/.test(preErr.message)) {
        throw preErr;
      }
    }
  }
  return sendFileViaServer(file, museumId, editToken, onProgress);
}

/** The Mongolian refusal for a file the server would reject for size, or null when it fits. */
export function sizeError(bytes: number, isVideo: boolean): string | null {
  const max = isVideo ? MAX_VIDEO : MAX_IMAGE;
  if (bytes <= max) return null;
  const mb = Math.ceil(bytes / 1048576);
  const maxMb = max / 1048576;
  if (isVideo) {
    return `Бичлэг хэт том байна (${mb} МБ). 20 секунд, ${maxMb} МБ хүртэлх бичлэг орно. Богиносгох, эсвэл Messenger-ээр өөртөө илгээж хэмжээг нь багасгаад дахин оруулаарай.`;
  }
  return `Зураг хэт том байна (${mb} МБ). ${maxMb} МБ-аас ихгүй файл сонгоорой.`;
}

function without<T>(map: Record<number, T>, index: number): Record<number, T> {
  const next = { ...map };
  delete next[index];
  return next;
}

/** Reads video duration in seconds via an off-DOM <video> element; returns null if unreadable. */
function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.playsInline = true;
    let done = false;
    const finish = (dur: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      v.onloadedmetadata = v.onerror = null;
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    const timer = setTimeout(() => finish(null), 8000);
    v.onloadedmetadata = () => finish(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null);
    v.onerror = () => finish(null);
    v.src = url;
  });
}

const MAX_VIDEO_SECONDS = 20;

/**
 * Upload state per frame (progress, local preview while it uploads) and the actions on it.
 */
export function useMediaUpload(p: { draft: MuseumData; setDraft: Dispatch<SetStateAction<MuseumData>>; editToken: string; notify: Notify }) {
  const [uploadingFrames, setUploadingFrames] = useState<Record<number, number>>({});
  const [localPreviews, setLocalPreviews] = useState<Record<number, LocalPreview>>({});
  /** Files the line dropped; their picture stays in place, dark, until they are sent again or taken away. */
  const [failedFrames, setFailedFrames] = useState<Record<number, File>>({});
  const uploadingRef = useRef(new Set<number>());
  const failedRef = useRef(failedFrames);
  failedRef.current = failedFrames;
  const latest = useRef(p);
  latest.current = p;

  const dropPreview = useCallback((index: number) => {
    setLocalPreviews((prev) => {
      if (prev[index]?.url) URL.revokeObjectURL(prev[index].url);
      return without(prev, index);
    });
  }, []);

  const uploadSingleFile = useCallback(async (index: number, file: File) => {
    if (uploadingRef.current.has(index)) return;
    const { draft, setDraft, editToken, notify } = latest.current;
    const hitch = (d: "file_empty" | "file_big" | "video_long" | "heic" | "upload_cut" | "upload_failed") => trackStep("hitch", { d, t: draft.tier });
    if (!file.size) {
      hitch("file_empty");
      return notify("error", `Файл хоосон байна (iCloud дээр байгаа бол эхлээд Photos дотроо нээж утсан дээрээ татаад дахин оролдоорой).`);
    }
    const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
    const isHeic = /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
    // photos are shrunk before upload, so only a video can be judged by its original size here
    const early = isVideo ? sizeError(file.size, true) : null;
    if (early) {
      hitch("file_big");
      return notify("error", early);
    }
    if (isVideo) {
      const dur = await readVideoDuration(file);
      if (dur !== null && dur > MAX_VIDEO_SECONDS + 0.5) {
        hitch("video_long");
        return notify(
          "error",
          `Бичлэг ${Math.round(dur)} секунд байна. ${MAX_VIDEO_SECONDS} секундээс богино болгож тайраад дахин оруулаарай.`
        );
      }
    }
    uploadingRef.current.add(index);
    setFailedFrames((prev) => without(prev, index));
    const localUrl = URL.createObjectURL(file);
    setLocalPreviews((prev) => {
      if (prev[index]?.url) URL.revokeObjectURL(prev[index].url);
      return { ...prev, [index]: { url: localUrl, type: isVideo ? "video" : "image" } };
    });
    setUploadingFrames((prev) => ({ ...prev, [index]: 8 }));
    let why: "file_big" | "heic" | "upload_failed" = "upload_failed";
    try {
      const isGif = file.type === "image/gif" || /\.gif$/i.test(file.name);
      const isMov = file.type === "video/quicktime" || /\.mov$/i.test(file.name);
      const uploadFile = !isVideo && !(isGif && file.size <= MAX_IMAGE) && (file.type.startsWith("image/") || isHeic) ? await compressImageToWebP(file, 1280) : file;
      if (isHeic && (/image\/hei[cf]/i.test(uploadFile.type) || /\.hei[cf]$/i.test(uploadFile.name))) {
        why = "heic";
        throw new Error("iPhone-ийн HEIC зураг энэ хөтөч дээр хөрвүүлэгдсэнгүй. Зургаа JPG болгох эсвэл скриншот авч оруулаарай.");
      }
      const tooBig = sizeError(uploadFile.size, isVideo);
      if (tooBig) {
        why = "file_big";
        throw new Error(tooBig);
      }
      const data = await sendFile(uploadFile, draft.id, editToken, (pct) => setUploadingFrames((prev) => ({ ...prev, [index]: pct })));
      setDraft((prev) => patchFrame(prev, index, { mediaUrl: data.url, mediaType: data.mediaType }));
      if (isMov) {
        notify("ok", `Бичлэг орлоо. Зарим утсан дээр .mov тоглохгүй байж магадгүй тул боломжтой бол MP4 оруулаарай.`);
      }
    } catch (err) {
      console.error("Upload error for frame " + index, err);
      hitch(err instanceof LineDropped ? "upload_cut" : why);
      if (err instanceof LineDropped) {
        setFailedFrames((prev) => ({ ...prev, [index]: file }));
      } else {
        dropPreview(index);
        notify("error", ourWords(err, "Зураг орсонгүй. Дахин оролдоорой."));
      }
    } finally {
      uploadingRef.current.delete(index);
      setUploadingFrames((prev) => without(prev, index));
    }
  }, [dropPreview]);

  const uploadBatch = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    const targets = batchTargets(latest.current.draft.frames, list.length, new Set([...uploadingRef.current, ...Object.keys(failedRef.current).map(Number)]));
    if (targets.length === 0) {
      trackStep("hitch", { d: "photos_full", t: latest.current.draft.tier });
      latest.current.notify("error", "12 зураг бүгд дүүрсэн байна. Нэгийг нь дараад «Солих» эсвэл «Хасах»-ыг сонгоорой.");
      return;
    }
    if (targets.length < list.length) {
      latest.current.notify("ok", `${targets.length} л зай үлдсэн байсан тул эхний ${targets.length} зургийг авлаа.`);
    }
    // Upload up to 3 files concurrently instead of 1-by-1 so multi-photo batches finish ~3x faster.
    const CONCURRENCY = 3;
    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        const k = cursor++;
        await uploadSingleFile(targets[k], list[k]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
  }, [uploadSingleFile]);

  const retryUpload = useCallback((index: number) => {
    const file = failedRef.current[index];
    if (file) void uploadSingleFile(index, file);
  }, [uploadSingleFile]);

  const removeMedia = useCallback((index: number) => {
    dropPreview(index);
    setFailedFrames((prev) => without(prev, index));
    latest.current.setDraft((d) => patchFrame(d, index, { mediaUrl: "", mediaType: null }));
  }, [dropPreview]);

  // object URLs are released when the studio closes
  const previewsRef = useRef(localPreviews);
  previewsRef.current = localPreviews;
  useEffect(() => () => Object.values(previewsRef.current).forEach((v) => URL.revokeObjectURL(v.url)), []);

  return { uploadingFrames, localPreviews, failedFrames, uploadSingleFile, uploadBatch, retryUpload, removeMedia, isUploadingAny: Object.keys(uploadingFrames).length > 0 };
}
