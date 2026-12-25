"use client";
import { useRef, useState } from "react";
import { AVATAR_MORPHS, avatarWithLook, personOf } from "@/lib/schema";
import ClosedRow from "./ClosedRow";
import { Segmented } from "./studio/Pickers";
import type { Avatar, Character, Look, MuseumData, Morph } from "@/lib/schema";

type Role = "him" | "her";
type Shape = Partial<Omit<Character, "base" | "asset" | "morph" | "preset">> & { morph?: Partial<Record<Morph, number>> };

/* Face presets: original, varied East Asian features (monolid, double and hooded eyelids; different
   cheekbones, jaws and noses). Names are neutral; no preset stands for a group of people. */
const PRESETS: Record<Role, { name: string; c: Shape }[]> = {
  him: [
    { name: "Нар", c: { skin: 1, lid: 0, eye: 0, brow: 0, hairStyle: 0, morph: { cheek: 0.4, jaw: 0.3, eyeTilt: 0.3 } } },
    { name: "Хад", c: { skin: 2, lid: 0, eye: 0, brow: 2, hairStyle: 1, beard: 1, morph: { jaw: 0.8, faceWidth: 0.4, noseWidth: 0.4, build: 0.5 } } },
    { name: "Салхи", c: { skin: 1, lid: 1, eye: 1, brow: 3, hairStyle: 2, morph: { faceWidth: -0.4, jaw: -0.3, eyeSize: 0.3, height: 0.4 } } },
    { name: "Гол", c: { skin: 0, lid: 1, eye: 0, brow: 1, hairStyle: 3, morph: { cheek: -0.2, noseLength: 0.4, lipFull: 0.2 } } },
    { name: "Уул", c: { skin: 3, lid: 0, eye: 1, brow: 2, hairStyle: 0, beard: 3, morph: { faceWidth: 0.6, cheek: 0.6, build: 0.8, height: 0.3 } } },
    { name: "Од", c: { skin: 0, lid: 2, eye: 4, brow: 0, hairStyle: 2, morph: { eyeTilt: 0.5, eyeGap: -0.3, jaw: -0.5 } } },
    { name: "Бүргэд", c: { skin: 2, lid: 2, eye: 0, brow: 2, hairStyle: 1, beard: 2, morph: { noseLength: 0.7, noseWidth: -0.3, browHeight: -0.4 } } },
    { name: "Тэнгэр", c: { skin: 1, lid: 0, eye: 1, brow: 1, hairStyle: 3, morph: { eyeSize: -0.3, cheek: 0.8, head: 0.2 } } },
    { name: "Мөрөн", c: { skin: 3, lid: 1, eye: 0, brow: 0, hairStyle: 0, morph: { lipFull: 0.5, noseWidth: 0.6, height: -0.3 } } },
    { name: "Хүдэр", c: { skin: 4, lid: 0, eye: 0, brow: 2, hairStyle: 1, beard: 1, morph: { jaw: 1, build: 1, faceWidth: 0.3 } } },
    { name: "Цолмон", c: { skin: 0, lid: 1, eye: 2, brow: 3, hairStyle: 2, morph: { faceWidth: -0.6, eyeSize: 0.4, height: 0.6, build: -0.4 } } },
    { name: "Нарс", c: { skin: 2, lid: 2, eye: 1, brow: 1, hairStyle: 3, morph: { cheek: 0.3, eyeGap: 0.4, browHeight: 0.3 } } },
  ],
  her: [
    { name: "Сарнай", c: { skin: 1, lid: 1, eye: 0, brow: 0, hairStyle: 0, lip: 1, morph: { faceWidth: -0.3, eyeSize: 0.3, lipFull: 0.3 } } },
    { name: "Сувд", c: { skin: 0, lid: 0, eye: 0, brow: 1, hairStyle: 1, lip: 0, morph: { cheek: 0.5, eyeTilt: 0.4, jaw: -0.3 } } },
    { name: "Цэцэг", c: { skin: 2, lid: 0, eye: 1, brow: 0, hairStyle: 2, lip: 2, blush: 2, morph: { faceWidth: 0.4, cheek: 0.7, height: -0.4 } } },
    { name: "Саран", c: { skin: 0, lid: 2, eye: 4, brow: 3, hairStyle: 3, lip: 0, morph: { eyeTilt: 0.6, noseWidth: -0.4, height: 0.4 } } },
    { name: "Үүлэн", c: { skin: 1, lid: 1, eye: 1, brow: 1, hairStyle: 1, lip: 2, morph: { eyeSize: 0.5, lipFull: -0.2, head: 0.2 } } },
    { name: "Номин", c: { skin: 3, lid: 0, eye: 0, brow: 2, hairStyle: 0, lip: 3, morph: { jaw: 0.4, cheek: 0.6, noseWidth: 0.4 } } },
    { name: "Анир", c: { skin: 2, lid: 2, eye: 1, brow: 0, hairStyle: 2, lip: 1, blush: 1, morph: { faceWidth: -0.5, noseLength: 0.4, build: -0.3 } } },
    { name: "Мишээл", c: { skin: 1, lid: 0, eye: 0, brow: 1, hairStyle: 3, lip: 0, blush: 3, morph: { cheek: 1, eyeGap: 0.3, lipFull: 0.4 } } },
    { name: "Гэрэл", c: { skin: 4, lid: 1, eye: 0, brow: 2, hairStyle: 0, lip: 3, morph: { lipFull: 0.6, noseWidth: 0.5, height: 0.2 } } },
    { name: "Оюу", c: { skin: 0, lid: 1, eye: 3, brow: 3, hairStyle: 1, lip: 2, morph: { eyeTilt: -0.2, faceWidth: 0.2, browHeight: 0.4 } } },
    { name: "Тунгалаг", c: { skin: 1, lid: 0, eye: 1, brow: 0, hairStyle: 2, lip: 1, morph: { eyeSize: -0.3, jaw: -0.6, height: 0.6, build: -0.4 } } },
    { name: "Энхрий", c: { skin: 3, lid: 2, eye: 0, brow: 1, hairStyle: 3, lip: 0, blush: 2, morph: { head: 0.3, cheek: 0.4, build: 0.4 } } },
  ],
};

const MORPH_LABEL: Record<Morph, string> = {
  height: "Өндөр", build: "Биеийн галбир", head: "Толгойн хэмжээ", faceWidth: "Нүүрний өргөн", jaw: "Эрүү, эрүүний яс",
  cheek: "Хацрын яс", eyeSize: "Нүдний хэмжээ", eyeTilt: "Нүдний налуу", eyeGap: "Нүд хоорондын зай",
  noseWidth: "Хамрын өргөн", noseLength: "Хамрын урт", lipFull: "Уруулын товойлт", browHeight: "Хөмсөгний өндөр",
};
const CATEGORIES: { id: string; label: string; morphs: Morph[] }[] = [
  { id: "head", label: "Толгой", morphs: ["head", "faceWidth"] },
  { id: "face", label: "Нүүр", morphs: ["jaw", "cheek"] },
  { id: "eyes", label: "Нүд", morphs: ["eyeSize", "eyeTilt", "eyeGap"] },
  { id: "brows", label: "Хөмсөг", morphs: ["browHeight"] },
  { id: "nose", label: "Хамар", morphs: ["noseWidth", "noseLength"] },
  { id: "mouth", label: "Ам", morphs: ["lipFull"] },
  { id: "facial", label: "Сахал / Будалт", morphs: [] },
  { id: "body", label: "Бие", morphs: ["height", "build"] },
];
const LIDS = ["Нэг давхар зовхи", "Давхар зовхи", "Унжуу зовхи"];
const BEARDS = ["Сахалгүй", "Үсэрхэг сүүдэр", "Сахал", "Богино сахал"];
const BLUSH = ["Энгийн", "Бага", "Дунд", "Тод"];

/** Draft with `look` replaced; a draft that has an avatar keeps it mirrored, so the contract stays valid. */
export function withLook(p: MuseumData, look: Look): MuseumData {
  return { ...p, look, avatar: p.avatar && (avatarWithLook(look, p.avatar) as Avatar) };
}

const LOOK_OF: Record<Role, Partial<Record<keyof Character, keyof Look>>> = {
  him: { skin: "skinHim", hairColor: "hairHim", hairStyle: "hairStyleHim", eye: "eyeHim", brow: "browHim", outfit: "suit" },
  her: { skin: "skinHer", hairColor: "hairHer", hairStyle: "hairStyleHer", eye: "eyeHer", brow: "browHer", lip: "lipHer", outfit: "dress" },
};

/** Applies a change to one character: shared fields go to `look` too. */
function edit(p: MuseumData, role: Role, change: Shape & { preset?: number }): MuseumData {
  const av = (p.avatar ?? avatarWithLook(p.look)) as Avatar;
  const cur = av[role];
  const next: Character = { ...cur, ...change, morph: { ...cur.morph, ...change.morph } } as Character;
  const look = { ...p.look };
  for (const [a, l] of Object.entries(LOOK_OF[role])) (look as Record<string, number>)[l as string] = next[a as keyof Character] as number;
  return { ...p, look, avatar: { ...av, [role]: next } };
}

const neutral = () => Object.fromEntries((AVATAR_MORPHS as Morph[]).map((k) => [k, 0])) as Record<Morph, number>;
const r2 = (x: number) => Math.round(x * 100) / 100;

export default function CharacterCreator({ role, draft, setDraft, locked, onFocus }: {
  role: Role;
  draft: MuseumData;
  setDraft: (fn: (p: MuseumData) => MuseumData) => void;
  locked: boolean;
  onFocus: (zoom: "body" | "face") => void;
}) {
  const [mode, setMode] = useState<"quick" | "advanced">("quick");
  const [cat, setCat] = useState("face");
  const [past, setPast] = useState<MuseumData[]>([]);
  const [future, setFuture] = useState<MuseumData[]>([]);
  const gesture = useRef<MuseumData | null>(null); // the draft before a slider drag or key press
  const sex: Role = personOf(draft.tier === "3d" ? draft : { look: draft.look }, role).fem ? "her" : "him";
  const beard = role === "him" && sex === "him"; // the second place never has one
  const c = ((draft.avatar ?? avatarWithLook(draft.look)) as Avatar)[role];

  if (locked) {
    return null; // the heading above already says that the figures stay as they are
  }

  const remember = () => { setPast((h) => [...h.slice(-49), draft]); setFuture([]); };
  const apply = (change: Shape & { preset?: number }, zoom: "body" | "face" = "face", record = true) => {
    if (record) remember();
    else if (gesture.current) { const before = gesture.current; gesture.current = null; setPast((h) => [...h.slice(-49), before]); setFuture([]); }
    setDraft((p) => edit(p, role, change));
    onFocus(zoom);
  };
  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast((h) => h.slice(0, -1));
    setFuture((f) => [draft, ...f]);
    setDraft(() => prev);
  };
  const redo = () => {
    const nxt = future[0];
    if (!nxt) return;
    setFuture((f) => f.slice(1));
    setPast((h) => [...h, draft]);
    setDraft(() => nxt);
  };
  const preset = (i: number) => apply({ beard: 0, blush: 0, lid: 1, ...PRESETS[sex][i].c, ...(beard ? {} : { beard: 0 }), preset: i, morph: { ...neutral(), ...PRESETS[sex][i].c.morph } });
  const randomize = () => {
    const i = Math.floor(Math.random() * 12);
    const base = PRESETS[sex][i].c;
    apply({ beard: 0, blush: 0, lid: 1, ...base, ...(beard ? {} : { beard: 0 }), preset: i,
      morph: Object.fromEntries((AVATAR_MORPHS as Morph[]).map((k) => [k, r2(Math.max(-1, Math.min(1, (base.morph?.[k] ?? 0) + (Math.random() - 0.5) * 0.6)))])) });
  };
  const reset = () => apply({ morph: neutral(), lid: 1, beard: 0, blush: 0, preset: 0 }, "body");

  const btn = "min-h-11 cursor-pointer rounded-[0.875rem] border px-3.5 text-[0.8125rem] transition-colors";
  const on = "border-gilt-hi bg-[rgba(82,50,22,0.55)] text-ivory", off = "border-gilt/20 text-blush hover:border-gilt/50 hover:text-ivory";
  const link = "min-h-11 cursor-pointer text-sm text-blush link-quiet hover:text-gilt-hi disabled:cursor-default disabled:opacity-40";
  const choice = (label: string, items: string[], value: number, set: (i: number) => void) => (
    <div>
      <div className="mb-2 text-[0.9375rem] text-ivory">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((t, i) => (
          <button key={t} type="button" aria-pressed={value === i} onClick={() => set(i)}
            className={`${btn} ${value === i ? on : off}`}>{t}</button>
        ))}
      </div>
    </div>
  );

  return (
    <ClosedRow label="Нүүр царайг төстэй болгох" className="border-b border-gilt/14">
      <div className="space-y-4" data-testid={`creator-${role}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <Segmented value={mode} onChange={setMode} options={[{ id: "quick", label: "Бэлэн төрх" }, { id: "advanced", label: "Нарийвчлах" }]} />
        <div className="flex flex-wrap items-center gap-x-5">
          <button type="button" className={link} onClick={undo} disabled={!past.length}>Буцаах</button>
          <button type="button" className={link} onClick={redo} disabled={!future.length}>Дахих</button>
          <button type="button" className={link} onClick={randomize}>Санамсаргүй</button>
          <button type="button" className={link} onClick={reset}>Анхных нь</button>
        </div>
      </div>

      {mode === "quick" ? (
        <div className="grid grid-cols-4 gap-1.5">
          {PRESETS[sex].map((p, i) => (
            <button key={p.name} type="button" aria-pressed={c.preset === i} onClick={() => preset(i)}
              className={`${btn} !px-1 ${c.preset === i ? on : off}`}>{p.name}</button>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((k) => (
              <button key={k.id} type="button" aria-pressed={cat === k.id} onClick={() => { setCat(k.id); onFocus(k.id === "body" ? "body" : "face"); }}
                className={`${btn} ${cat === k.id ? on : off}`}>{k.label}</button>
            ))}
          </div>
          {cat === "eyes" && choice("Зовхи", LIDS, c.lid, (i) => apply({ lid: i }))}
          {cat === "facial" && beard && choice("Сахал", BEARDS, c.beard, (i) => apply({ beard: i }))}
          {cat === "facial" && choice("Хацрын ягаан", BLUSH, c.blush, (i) => apply({ blush: i }))}
          {CATEGORIES.find((k) => k.id === cat)!.morphs.map((k) => (
            <label key={k} className="block">
              <span className="flex justify-between text-sm text-blush"><span>{MORPH_LABEL[k]}</span><span>{Math.round(c.morph[k] * 100)}</span></span>
              {/* one undo step per drag or key press, not per tick */}
              <input type="range" min={-1} max={1} step={0.05} value={c.morph[k]} className="h-10 w-full accent-gilt"
                onPointerDown={() => { gesture.current = draft; }} onKeyDown={() => { gesture.current = draft; }}
                onChange={(e) => apply({ morph: { [k]: r2(+e.target.value) } }, k === "height" || k === "build" ? "body" : "face", false)} />
            </label>
          ))}
        </div>
      )}
      </div>
    </ClosedRow>
  );
}
