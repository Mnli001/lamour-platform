"use client";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { arePals } from "@/lib/feel.mjs";
import type { MuseumData } from "@/lib/schema";
import { MAX_AUDIO } from "@/lib/upload-limits";
import ClosedRow from "../ClosedRow";
import { ourWords } from "./logic";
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
  return `${m}:${String(s).padStart(2, "0")}`;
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
    xhr.onerror = () => reject(new Error("Сүлжээний алдаа гарлаа. Дахин оролдоорой."));
    xhr.ontimeout = () => reject(new Error("Хуулах хугацаа хэтэрлээ. Дахин оролдоорой."));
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
      notify("error", `Дуу хоолойн файл хэт том байна (${mb} МБ). 10 МБ-аас бага файл сонгоорой.`);
      return;
    }
    const blobUrl = URL.createObjectURL(file);
    setPreview(blobUrl);
    setUploadingPct(12);
    try {
      const url = await uploadAudioToServer(file, draft.id, editToken, setUploadingPct);
      setDraft((p) => ({ ...p, speechAudio: url }));
      notify("ok", "Хоолойг чинь хадгаллаа.");
    } catch (err) {
      setPreview(null);
      notify("error", ourWords(err, "Дуу хоолой хуулахад алдаа гарлаа."));
    } finally {
      setUploadingPct(null);
    }
  };

  const startRecording = async () => {
    if (recording || uploadingPct !== null) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      notify("error", "Энэ хөтөч шууд дуу бичихийг дэмжихгүй байна. Утсаараа бичээд файл хэлбэрээр оруулаарай.");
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
          notify("error", "Бичлэг хэт богино байна. Дахин оролдоорой.");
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
      notify("error", "Микрофоны зөвшөөрөл өгөгдсөнгүй. Хөтөчийн тохиргооноос зөвшөөрөх эсвэл бэлэн дууны файл оруулаарай.");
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
    <ClosedRow label={draft.speechAudio && !busy ? "Өөрийн хоолойгоор хэлэх үг. Орсон" : "Өөрийн хоолойгоор хэлэх үг"}>
      <p className="text-[0.9375rem] leading-relaxed text-blush">
        {arePals(draft) ? "Найз" : "Хайрт"} чинь сүүдрэвчинд сууж байгаад хоолойг чинь сонсоно. Төгсгөлд нь цэцгийн баглаа авна. Оруулахгүй бол захидал чинь уншигдана.
      </p>

      {audioSrc && (
        <div className="mt-4">
          <audio controls preload="metadata" src={audioSrc} className="h-11 w-full [color-scheme:dark]" />
          <div className="flex min-h-11 items-center justify-between gap-4 text-sm text-mute">
            <span>{busy ? `Хадгалж байна… ${uploadingPct}%` : "Сонсоод үзээрэй. Сэтгэлд хүрвэл ингээд л болно."}</span>
            {!busy && (
              <button type="button" onClick={removeAudio} className="min-h-11 shrink-0 cursor-pointer px-1 text-blush link-quiet hover:text-gilt-hi">
                Хасах
              </button>
            )}
          </div>
        </div>
      )}

      {busy && !audioSrc && <p role="status" className="mt-3 text-sm text-gilt-hi">Хадгалж байна… {uploadingPct}%</p>}

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <button type="button" disabled={busy} onClick={recording ? stopRecording : startRecording} className="btn btn-line min-h-12 gap-3 px-6 text-[0.9375rem] tabular-nums disabled:opacity-50">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full bg-gilt-hi ${recording ? "night-breath" : ""}`} />
          {recording ? `Зогсоох ${formatClock(elapsed)} / 3:00` : audioSrc ? "Дахин бичих" : "Одоо ярьж бичих"}
        </button>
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
        <button type="button" disabled={recording || busy} onClick={() => fileInputRef.current?.click()} className="min-h-11 cursor-pointer text-[0.9375rem] text-blush link-quiet hover:text-gilt-hi disabled:opacity-50">
          Бэлэн бичлэг оруулах
        </button>
      </div>
      <p className="mt-2 text-[0.8125rem] text-mute">3 минут, 10 МБ хүртэл.</p>
    </ClosedRow>
  );
}
