"use client";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { MuseumData } from "@/lib/schema";
import { MAX_AUDIO } from "@/lib/upload-limits";
import type { Notify } from "./useNotice";

type SetDraft = Dispatch<SetStateAction<MuseumData>>;

const MAX_RECORD_SECONDS = 180;

function pickRecorderMime(): { mime: string; ext: string } {
  if (typeof MediaRecorder === "undefined") return { mime: "", ext: ".m4a" };
  const candidates: Array<{ check: string; mime: string; ext: string }> = [
    { check: "audio/mp4", mime: "audio/mp4", ext: ".m4a" },
    { check: "audio/webm;codecs=opus", mime: "audio/webm", ext: ".weba" },
    { check: "audio/webm", mime: "audio/webm", ext: ".weba" },
    { check: "audio/ogg;codecs=opus", mime: "audio/ogg", ext: ".ogg" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.check)) return { mime: c.mime, ext: c.ext };
  }
  return { mime: "", ext: ".weba" };
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export async function uploadAudioToServer(
  file: File,
  museumId: string,
  editToken: string,
  onProgress: (pct: number) => void,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload");
    xhr.timeout = 120_000;
    xhr.setRequestHeader("x-museum-id", museumId);
    xhr.setRequestHeader("x-edit-token", editToken);
    xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name || "speech.m4a"));
    const cleanMime = (file.type || "").split(";")[0].trim().toLowerCase();
    if (cleanMime) xhr.setRequestHeader("content-type", cleanMime);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgress(Math.min(95, Math.max(10, Math.round((ev.loaded / ev.total) * 95))));
    };
    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && parsed.url) resolve(parsed.url);
        else reject(new Error(parsed.error || "Дуу хоолой хуулахад алдаа гарлаа."));
      } catch {
        reject(new Error("Серверийн хариу буруу байна."));
      }
    };
    xhr.onerror = () => reject(new Error("Сүлжээний алдаа гарлаа. Дахин оролдоно уу."));
    xhr.ontimeout = () => reject(new Error("Хуулах хугацаа хэтэрлээ. Дахин оролдоно уу."));
    xhr.send(file);
  });
}

export default function SpeechRecorder({
  draft,
  setDraft,
  editToken,
  notify,
}: {
  draft: MuseumData;
  setDraft: SetDraft;
  editToken: string;
  notify: Notify;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [uploadingPct, setUploadingPct] = useState<number | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localUrlRef = useRef<string | null>(null);

  const stopStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      stopStream();
      if (localUrlRef.current) URL.revokeObjectURL(localUrlRef.current);
    };
  }, []);

  const setPreview = (url: string | null) => {
    if (localUrlRef.current) URL.revokeObjectURL(localUrlRef.current);
    localUrlRef.current = url;
    setLocalUrl(url);
  };

  const handleUploadFile = async (file: File) => {
    if (!file.size) {
      notify("error", "Аудио файл хоосон байна.");
      return;
    }
    if (file.size > MAX_AUDIO) {
      const mb = Math.ceil(file.size / 1048576);
      notify("error", `Дуу хоолойн файл хэт том байна (${mb} МБ). 10 МБ-аас бага файл сонгоно уу.`);
      return;
    }
    const blobUrl = URL.createObjectURL(file);
    setPreview(blobUrl);
    setUploadingPct(12);
    try {
      const url = await uploadAudioToServer(file, draft.id, editToken, setUploadingPct);
      setDraft((p) => ({ ...p, speechAudio: url }));
      notify("ok", "Сэтгэлийн дуу хоолой амжилттай хадгалагдлаа.");
    } catch (err) {
      setPreview(null);
      notify("error", (err instanceof Error && err.message) || "Дуу хоолой хуулахад алдаа гарлаа.");
    } finally {
      setUploadingPct(null);
    }
  };

  const startRecording = async () => {
    if (recording || uploadingPct !== null) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      notify("error", "Энэ хөтөч шууд дуу бичихийг дэмжихгүй байна. Утсаараа бичээд файл хэлбэрээр оруулна уу.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const picked = pickRecorderMime();
      const opts: MediaRecorderOptions = picked.mime && MediaRecorder.isTypeSupported(picked.mime) ? { mimeType: picked.mime } : {};
      const rec = new MediaRecorder(stream, opts);
      recorderRef.current = rec;
      chunksRef.current = [];

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const rawType = (rec.mimeType || picked.mime || "audio/mp4").split(";")[0].trim().toLowerCase();
        const ext = rawType === "audio/webm" ? ".weba" : rawType === "audio/ogg" ? ".ogg" : ".m4a";
        const blob = new Blob(chunksRef.current, { type: rawType });
        chunksRef.current = [];
        stopStream();
        setRecording(false);
        if (blob.size < 256) {
          notify("error", "Бичлэг хэт богино байна. Дахин оролдоно уу.");
          return;
        }
        const file = new File([blob], `speech-${Date.now()}${ext}`, { type: rawType });
        void handleUploadFile(file);
      };

      rec.start(250);
      setElapsed(0);
      setRecording(true);
      timerRef.current = setInterval(() => {
        setElapsed((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS && recorderRef.current?.state === "recording") {
            recorderRef.current.stop();
          }
          return next;
        });
      }, 1000);
    } catch {
      stopStream();
      notify("error", "Микрофон зөвшөөрөл өгөгдсөнгүй. Хөтөчийн тохиргооноос зөвшөөрөх эсвэл бэлэн аудио файл оруулна уу.");
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    } else {
      stopStream();
      setRecording(false);
    }
  };

  const removeAudio = () => {
    setPreview(null);
    setDraft((p) => ({ ...p, speechAudio: "" }));
  };

  const audioSrc = localUrl || draft.speechAudio || "";
  const busy = uploadingPct !== null;

  return (
    <div className="rounded-xl border border-[#d9b872]/30 bg-black/35 p-4 sm:p-5 space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9b872" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 10a7 7 0 0 0 14 0" />
              <line x1="12" y1="17" x2="12" y2="22" />
              <line x1="8" y1="22" x2="16" y2="22" />
            </svg>
            <h3 className="text-sm font-semibold text-[#f4ede1]">Сэтгэлийн үг — Дуу хоолой (Сонголтоор)</h3>
          </div>
          <p className="text-xs text-[#e3c2ba]/85 mt-1 leading-relaxed">
            3D Сэтгэлийн Сүүдрэвчид хайрт чинь буйдан дээр суухад чиний энэ дуу хоолой эгшиглэж, төгсгөлд нь цэцгийн баглаа бэлэглэнэ. (Оруулахгүй бол дээрх захидлыг үзүүлнэ.)
          </p>
        </div>
        {draft.speechAudio && !busy && (
          <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-200 border border-emerald-400/30">
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none"><path d="M2 6.5L5 9.5L10 3" stroke="currentColor" strokeWidth="1.8" /></svg>
            Бэлэн
          </span>
        )}
      </div>

      {audioSrc && (
        <div className="rounded-lg bg-black/45 border border-white/10 p-3 space-y-2">
          <audio controls preload="metadata" src={audioSrc} className="w-full h-10" />
          <div className="flex items-center justify-between text-[11px] text-[#e3c2ba]/80">
            <span>{busy ? `Хадгалж байна… ${uploadingPct}%` : "Сонсож шалгаад сэтгэлд хүрвэл шууд үлдээгээрэй."}</span>
            {!busy && (
              <button type="button" onClick={removeAudio} className="text-rose-200 hover:text-rose-100 underline underline-offset-2 cursor-pointer">
                Устгах
              </button>
            )}
          </div>
        </div>
      )}

      {busy && !audioSrc && (
        <div className="text-xs text-[#d9b872]">Дуу хоолой хадгалж байна… {uploadingPct}%</div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        {!recording ? (
          <button
            type="button"
            disabled={busy}
            onClick={startRecording}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#d9b872]/18 hover:bg-[#d9b872]/28 text-[#f4ede1] border border-[#d9b872]/50 transition cursor-pointer disabled:opacity-50"
          >
            <span className="w-2 h-2 rounded-full bg-rose-400" />
            {audioSrc ? "Дахин бичих" : "Шууд дуу бичих"}
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600/80 hover:bg-rose-600 text-white border border-rose-300/40 transition cursor-pointer"
          >
            <span className="w-2.5 h-2.5 rounded-sm bg-white animate-pulse" />
            Зогсоох ({formatClock(elapsed)} / 03:00)
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.wav,.ogg,.weba,.aac"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void handleUploadFile(f);
          }}
        />
        <button
          type="button"
          disabled={recording || busy}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-[#e3c2ba] hover:text-[#f4ede1] border border-white/15 transition cursor-pointer disabled:opacity-50"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          Аудио файл оруулах (MP3/M4A · 10MB)
        </button>
      </div>
    </div>
  );
}
