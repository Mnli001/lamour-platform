"use client";
import { useMemo, useState } from "react";
import type { CouponRow } from "@/lib/db/coupons";

type Filter = "all" | "active" | "used";
type Tab = "batch" | "custom";

function statusOf(c: CouponRow): { key: "active" | "used" | "expired" | "disabled"; label: string; cls: string } {
  if (c.disabled) return { key: "disabled", label: "Идэвхгүй", cls: "text-mute border-white/15 bg-white/5" };
  if (c.max_uses !== null && c.used_count >= c.max_uses) {
    return { key: "used", label: "Ашигласан", cls: "text-amber-200 border-amber-400/35 bg-amber-500/10" };
  }
  if (c.expires_at && Date.parse(c.expires_at) <= Date.now()) {
    return { key: "expired", label: "Хугацаа дууссан", cls: "text-rose-200 border-rose-400/35 bg-rose-500/10" };
  }
  return { key: "active", label: "Идэвхтэй", cls: "text-emerald-200 border-emerald-400/35 bg-emerald-500/10" };
}

const day = (iso: string) => iso.slice(0, 10);

/** Formats typed digits/separators into YYYY-MM-DD without Safari's native date-input year reset bug. */
function formatDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

function parseOptionalDate(v: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const s = v.trim();
  if (!s) return { ok: true, value: null };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return { ok: false, error: "Дуусах огноог ЖЖЖЖ-СС-ӨӨ хэлбэрээр оруулна уу (жишээ нь 2027-12-31)." };
  const [, ys, ms, ds] = m;
  const y = Number(ys), mo = Number(ms), d = Number(ds);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (y < 2024 || y > 2100 || dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) {
    return { ok: false, error: "Дуусах огноо буруу байна." };
  }
  return { ok: true, value: s };
}

export default function AdminCoupons({ initialCoupons }: { initialCoupons: CouponRow[] }) {
  const [coupons, setCoupons] = useState<CouponRow[]>(initialCoupons);
  const [tab, setTab] = useState<Tab>("batch");
  const [filter, setFilter] = useState<Filter>("all");

  // Batch generator state
  const [batchDiscount, setBatchDiscount] = useState("20");
  const [batchCount, setBatchCount] = useState("5");
  const [batchExpires, setBatchExpires] = useState("");

  // Custom code state
  const [customCode, setCustomCode] = useState("");
  const [customDiscount, setCustomDiscount] = useState("20");
  const [customMaxUses, setCustomMaxUses] = useState("1");
  const [customExpires, setCustomExpires] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const counts = useMemo(() => {
    let active = 0;
    let used = 0;
    for (const c of coupons) {
      const s = statusOf(c).key;
      if (s === "active") active++;
      if (s === "used") used++;
    }
    return { all: coupons.length, active, used };
  }, [coupons]);

  const visible = useMemo(() => {
    if (filter === "all") return coupons;
    return coupons.filter((c) => statusOf(c).key === filter);
  }, [coupons, filter]);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      setError("Хуулах боломжгүй байна.");
    }
  }

  async function handleBatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsedDate = parseOptionalDate(batchExpires);
    if (!parsedDate.ok) { setError(parsedDate.error); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "batch",
          discountPercent: Number(batchDiscount),
          count: Number(batchCount),
          maxUses: 1,
          expiresAt: parsedDate.value,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Код үүсгэж чадсангүй.");
      const created = (data.created ?? []) as CouponRow[];
      setCoupons((prev) => [...created, ...prev]);
      setRecentCodes(created.map((c) => c.code));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Алдаа гарлаа.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsedDate = parseOptionalDate(customExpires);
    if (!parsedDate.ok) { setError(parsedDate.error); return; }
    setBusy(true);
    try {
      const maxUsesVal = customMaxUses.trim() === "" ? null : Number(customMaxUses);
      const res = await fetch("/api/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "custom",
          code: customCode,
          discountPercent: Number(customDiscount),
          maxUses: maxUsesVal,
          expiresAt: parsedDate.value,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Код үүсгэж чадсангүй.");
      const created = (data.created ?? []) as CouponRow[];
      setCoupons((prev) => [...created, ...prev]);
      setRecentCodes(created.map((c) => c.code));
      setCustomCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Алдаа гарлаа.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleDisabled(c: CouponRow) {
    setError("");
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: c.code, disabled: !c.disabled }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Төлөв өөрчилж чадсангүй.");
      setCoupons((prev) => prev.map((x) => (x.code === c.code ? data.coupon : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Алдаа гарлаа.");
    }
  }

  async function removeCoupon(code: string) {
    setError("");
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Устгаж чадсангүй.");
      setCoupons((prev) => prev.filter((x) => x.code !== code));
      setRecentCodes((prev) => prev.filter((x) => x !== code));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Алдаа гарлаа.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Mode switcher + creation form */}
      <div className="border border-gilt/20 bg-black/20 p-5 space-y-5">
        <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
          <button
            type="button"
            onClick={() => { setTab("batch"); setError(""); }}
            className={`px-3.5 py-1.5 text-sm transition-colors cursor-pointer ${
              tab === "batch" ? "bg-gilt/20 text-gilt-hi border border-gilt/40" : "text-mute hover:text-ivory border border-transparent"
            }`}
          >
            Багцаар үүсгэх (автомат)
          </button>
          <button
            type="button"
            onClick={() => { setTab("custom"); setError(""); }}
            className={`px-3.5 py-1.5 text-sm transition-colors cursor-pointer ${
              tab === "custom" ? "bg-gilt/20 text-gilt-hi border border-gilt/40" : "text-mute hover:text-ivory border border-transparent"
            }`}
          >
            Өөрөө зохиох
          </button>
        </div>

        {tab === "batch" ? (
          <form onSubmit={handleBatchSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            <label className="block">
              <span className="text-xs text-mute">Хөнгөлөлт (%)</span>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={batchDiscount}
                onChange={(e) => setBatchDiscount(e.target.value)}
                className="field mt-1 w-full tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs text-mute">Ширхэг (1–100)</span>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={batchCount}
                onChange={(e) => setBatchCount(e.target.value)}
                className="field mt-1 w-full tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs text-mute">Дуусах огноо (заавал биш)</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="2027-12-31"
                value={batchExpires}
                onChange={(e) => setBatchExpires(formatDateInput(e.target.value))}
                className="field mt-1 w-full font-mono tabular-nums"
              />
            </label>
            <button type="submit" disabled={busy} className="btn btn-gilt px-5 py-3 text-sm w-full">
              {busy ? "Үүсгэж байна…" : "Код үүсгэх"}
            </button>
            <p className="sm:col-span-4 text-xs text-mute">
              Санамсаргүй том үсэг + сүүлдээ тоотой (жишээ нь <code className="text-gilt-hi">HKMPR4829</code>), тус бүр 1 удаагийн кодууд үүснэ.
            </p>
          </form>
        ) : (
          <form onSubmit={handleCustomSubmit} className="grid grid-cols-1 sm:grid-cols-5 gap-4 items-end">
            <label className="block sm:col-span-2">
              <span className="text-xs text-mute">Купон код (латин үсэг, тоо)</span>
              <input
                type="text"
                required
                minLength={3}
                maxLength={32}
                placeholder="VALENTINE20"
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                className="field mt-1 w-full font-mono uppercase"
              />
            </label>
            <label className="block">
              <span className="text-xs text-mute">Хөнгөлөлт (%)</span>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={customDiscount}
                onChange={(e) => setCustomDiscount(e.target.value)}
                className="field mt-1 w-full tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs text-mute">Хязгаар (хоосон = ∞)</span>
              <input
                type="number"
                min={1}
                max={100000}
                placeholder="Хязгааргүй"
                value={customMaxUses}
                onChange={(e) => setCustomMaxUses(e.target.value)}
                className="field mt-1 w-full tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs text-mute">Дуусах огноо (ЖЖЖЖ-СС-ӨӨ)</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="2027-12-31"
                value={customExpires}
                onChange={(e) => setCustomExpires(formatDateInput(e.target.value))}
                className="field mt-1 w-full font-mono tabular-nums"
              />
            </label>
            <div className="sm:col-span-5 flex items-center justify-between gap-4">
              <p className="text-xs text-mute">
                100% гэж оруулбал хэрэглэгч QPay төлөхгүйгээр шууд музейгээ нийтэлнэ.
              </p>
              <button type="submit" disabled={busy || !customCode.trim()} className="btn btn-gilt px-6 py-3 text-sm shrink-0">
                {busy ? "Хадгалж байна…" : "Код хадгалах"}
              </button>
            </div>
          </form>
        )}

        {error && (
          <p role="alert" className="text-sm text-rose-200 border-l-2 border-rose-400 pl-3">
            {error}
          </p>
        )}

        {recentCodes.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm">
            <span className="text-emerald-200">
              {recentCodes.length} шинэ код үүслээ:{" "}
              <code className="font-mono text-ivory">{recentCodes.slice(0, 4).join(", ")}{recentCodes.length > 4 ? "…" : ""}</code>
            </span>
            <button
              type="button"
              onClick={() => copyText("recent", recentCodes.join("\n"))}
              className="text-xs px-3 py-1.5 border border-emerald-300/40 text-emerald-100 hover:bg-emerald-400/15 cursor-pointer"
            >
              {copiedKey === "recent" ? "Хууллаа ✓" : "Бүгдийг хуулах"}
            </button>
          </div>
        )}
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(
          [
            ["all", `Бүгд (${counts.all})`],
            ["active", `Идэвхтэй (${counts.active})`],
            ["used", `Ашигласан (${counts.used})`],
          ] as [Filter, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`px-3 py-1.5 border transition-colors cursor-pointer ${
              filter === k ? "border-gilt/50 text-gilt-hi bg-gilt/10" : "border-white/10 text-mute hover:text-ivory"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Coupons table */}
      {visible.length === 0 ? (
        <p className="text-sm text-mute">Энэ ангилалд купон код алга.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-mute">
              <tr>
                <th className="py-2 pr-4 font-normal">Код</th>
                <th className="py-2 pr-4 font-normal">Хөнгөлөлт</th>
                <th className="py-2 pr-4 font-normal">Ашиглалт</th>
                <th className="py-2 pr-4 font-normal">Музей</th>
                <th className="py-2 pr-4 font-normal">Үүсгэсэн</th>
                <th className="py-2 pr-4 font-normal">Үйлдэл</th>
                <th className="py-2 text-right font-normal">Төлөв</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((c) => {
                const st = statusOf(c);
                const isRecent = recentCodes.includes(c.code);
                return (
                  <tr
                    key={c.code}
                    className={`border-t border-white/8 ${isRecent ? "bg-gilt/5" : ""}`}
                  >
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <code className="font-mono text-gilt-hi tracking-wide">{c.code}</code>
                      <button
                        type="button"
                        onClick={() => copyText(c.code, c.code)}
                        className="ml-2.5 text-xs text-mute hover:text-ivory underline underline-offset-2 cursor-pointer"
                      >
                        {copiedKey === c.code ? "Хууллаа" : "Хуулах"}
                      </button>
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums font-medium">{c.discount_percent}%</td>
                    <td className="py-2.5 pr-4 tabular-nums text-mute">
                      {c.used_count} / {c.max_uses === null ? "∞" : c.max_uses}
                    </td>
                    <td className="py-2.5 pr-4">
                      {c.last_museum_slug ? (
                        <a
                          href={`/s/${c.last_museum_slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gilt-hi underline underline-offset-2"
                        >
                          {c.last_museum_slug}
                        </a>
                      ) : (
                        <span className="text-mute">—</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums text-mute whitespace-nowrap">
                      {day(c.created_at)}
                      {c.expires_at && <span className="ml-1.5 text-xs">({day(c.expires_at)} хүртэл)</span>}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap space-x-3 text-xs">
                      {st.key !== "used" && (
                        <button
                          type="button"
                          onClick={() => toggleDisabled(c)}
                          className="text-mute hover:text-ivory underline underline-offset-2 cursor-pointer"
                        >
                          {c.disabled ? "Идэвхжүүлэх" : "Зогсоох"}
                        </button>
                      )}
                      {c.used_count === 0 && (
                        <button
                          type="button"
                          onClick={() => removeCoupon(c.code)}
                          className="text-rose-300/80 hover:text-rose-200 underline underline-offset-2 cursor-pointer"
                        >
                          Устгах
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-0.5 text-xs border ${st.cls}`}>
                        {st.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
