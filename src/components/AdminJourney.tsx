import type { ReactNode } from "react";
import { FAQS } from "@/components/landing/content";
import { FEW_PEOPLE, HITCH_WORDS, howLong, PART_WORDS, WAY_WORDS, type Journey, type Split } from "@/lib/journey";

const PAID = WAY_WORDS.length - 1;
const at = (iso: string) => new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(5, 16).replace("-", "/").replace("T", " ");

function Box({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <h3 className="text-sm font-medium text-ivory">{title}</h3>
      {note && <p className="mt-0.5 text-xs text-mute">{note}</p>}
      <div className="mt-3">{children}</div>
    </div>
  );
}

function Counts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <ul className="divide-y divide-white/8 text-sm">
      {rows.map(([label, value]) => (
        <li key={label} className="flex items-baseline justify-between gap-4 py-2">
          <span className="min-w-0 text-ivory [overflow-wrap:anywhere]">{label}</span>
          <span className="shrink-0 tabular-nums text-gilt-hi">{value}</span>
        </li>
      ))}
    </ul>
  );
}

function Splits({ rows, name }: { rows: Split[]; name: (key: string) => string }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-mute">
        <tr>
          <th className="py-1.5 text-left font-normal"><span className="sr-only">Нэр</span></th>
          <th className="py-1.5 pl-3 text-right font-normal">Хүн</th>
          <th className="py-1.5 pl-3 text-right font-normal">Музей хийсэн</th>
          <th className="py-1.5 pl-3 text-right font-normal">Төлсөн</th>
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, 8).map((s) => (
          <tr key={s.key} className="border-t border-white/8 tabular-nums">
            <td className="py-2 text-ivory [overflow-wrap:anywhere]">{name(s.key)}</td>
            <td className="py-2 pl-3 text-right text-gilt-hi">{s.people}</td>
            <td className="py-2 pl-3 text-right text-blush">{s.made}</td>
            <td className="py-2 pl-3 text-right text-blush">{s.paid}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The way to a gift, step by step: how many came to each, how many went no further, and what stood in their way. */
export default function AdminJourney({ j, sources }: { j: Journey; sources: Record<string, string> }) {
  if (!j.people) return <p className="text-sm text-mute">{j.since ? "Энэ хугацаанд орсон хүн алга." : "Алхмуудыг дөнгөж тоолж эхэлсэн. Хүн ормогц энд гарна."}</p>;
  const worst = j.stops[0];
  return (
    <div className="space-y-6">
      <p className="text-sm leading-relaxed text-blush">
        <span className="tabular-nums text-gilt-hi">{j.people}</span> хүн орсон: {j.phones} утсаар, {j.people - j.phones} компьютероор.
        {j.here > 0 && ` Одоо ${j.here} хүн үзэж байна.`}
        {j.receivers > 0 && ` Бас ${j.receivers} хүн бэлэг нээж үзсэн.`}
        {j.owners > 0 && ` Өмнө нь авсан ${j.owners} хүн эргэж орсон.`} Тоолж эхэлсэн өдөр: {j.since}.
        {j.people < FEW_PEOPLE && <span className="mt-1 block text-ivory">Хүн цөөхөн байгаа тул эрт дүгнэж болохгүй.</span>}
      </p>

      <ol className="space-y-2.5">
        {j.way.map((w, i) => (
          <li key={i}>
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="text-ivory">{i + 1}. {WAY_WORDS[i].step}</span>
              <span className="shrink-0 tabular-nums text-gilt-hi">{w.people} хүн</span>
            </div>
            <div className="mt-1 h-2 rounded-sm bg-white/6">
              <div className="h-full rounded-sm bg-gilt/80" style={{ width: `${(w.people / j.people) * 100}%` }} />
            </div>
            {i < PAID && w.stopped > 0 && (
              <p className={`mt-1 text-xs leading-relaxed ${i === worst ? "text-rose-200" : "text-mute"}`}>
                {w.stopped} хүн эндээс цааш яваагүй{w.seconds > 0 && `, ихэвчлэн ${howLong(w.seconds)} үзсэн`}
              </p>
            )}
          </li>
        ))}
      </ol>

      {j.stops.length > 0 && (
        <Box title="Хамгийн олон хүн больсон газар" note="Шалтгаан нь таамаг. Тоо нь бодит.">
          <ul className="space-y-3 text-sm">
            {j.stops.slice(0, 3).map((i) => (
              <li key={i} className="border-l-2 border-gilt/40 pl-3">
                <div className="text-ivory"><span className="tabular-nums text-gilt-hi">{j.way[i].stopped} хүн:</span> {WAY_WORDS[i].stopped}</div>
                <div className="mt-0.5 text-blush">Магадгүй: {WAY_WORDS[i].maybe}{i === PAID - 1 && j.bankLeft > 0 && ` Үүнээс ${j.bankLeft} нь банкны апп руугаа орсон байсан.`}</div>
              </li>
            ))}
          </ul>
        </Box>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Box title="Хаана гацаж байна" note="Цааш явахад нь саад болсон зүйлс.">
          {j.hitches.length ? <Counts rows={j.hitches.slice(0, 10).map((h) => [HITCH_WORDS[h.key], h.gone ? `${h.people} хүн, ${h.gone} нь больсон` : `${h.people} хүн`])} /> : <p className="text-sm text-mute">Гацсан хүн алга.</p>}
        </Box>
        <Box title="Нүүр хуудаснаас гарсан хүн хаана хүртэл үзсэн">
          {j.homeEnds.length ? <Counts rows={j.homeEnds.map((e) => [PART_WORDS[e.part], e.people])} /> : <p className="text-sm text-mute">Нүүр хуудаснаас шууд гарсан хүн алга.</p>}
        </Box>
        <Box title="Аль хувилбарыг сонгож байна"><Splits rows={j.tiers} name={(k) => k.toUpperCase()} /></Box>
        <Box title="Хаанаас орж ирсэн"><Splits rows={j.sources} name={(k) => sources[k] ?? k} /></Box>
        <Box title="Утас ба компьютер"><Splits rows={j.devices} name={(k) => (k === "mobile" ? "Утас" : "Компьютер")} /></Box>
        <Box title="Юу сонирхож байна" note="Жишээ музей ба хамгийн их уншсан асуулт">
          {j.examples.length + j.faq.length ? (
            <Counts rows={[...j.examples.map((e): [string, number] => [`Жишээ ${e.tier.toUpperCase()}`, e.people]), ...j.faq.slice(0, 5).map((q): [string, number] => [FAQS[q.index]?.q ?? "Асуулт", q.people])]} />
          ) : (
            <p className="text-sm text-mute">Одоогоор алга.</p>
          )}
        </Box>
      </div>

      <Box title="Сүүлийн хүмүүс" note="Нэр, утас нь мэдэгдэхгүй. Зөвхөн хаана хүрснийг харуулна.">
        <ul className="max-h-96 divide-y divide-white/8 overflow-y-auto pr-1 text-sm">
          {j.latest.map((p, i) => (
            <li key={i} className="py-2">
              <div className="text-xs tabular-nums text-mute">
                {at(p.last)} · {p.phone ? "утас" : "компьютер"} · {sources[p.source] ?? p.source}{p.tier && ` · ${p.tier.toUpperCase()}`}{p.seconds > 0 && ` · ${howLong(p.seconds)}`}
              </div>
              <div className={p.reached === PAID ? "text-gilt-hi" : "text-ivory"}>{p.here ? `Одоо энд: ${WAY_WORDS[p.reached].step}` : WAY_WORDS[p.reached].stopped}</div>
              {p.hitches.length > 0 && <div className="text-blush">{p.hitches.map((h) => HITCH_WORDS[h]).join(". ")}</div>}
            </li>
          ))}
        </ul>
      </Box>
    </div>
  );
}
