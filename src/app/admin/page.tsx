import type { ReactNode } from "react";
import { adminKeySet, isAdmin } from "@/lib/admin";
import { errorWords } from "@/lib/error-words";
import { diskSpace, listBackups, recentErrors } from "@/lib/ops";
import { getAdminSnapshot, getVisitStats, listCoupons, listCustomerEmails } from "@/lib/supabase";
import { getEmailConfig } from "@/lib/email";
import { getTelegramConfig } from "@/lib/telegram";
import AdminCoupons from "@/components/AdminCoupons";
import AdminEmail from "@/components/AdminEmail";
import AdminTelegram from "@/components/AdminTelegram";
import AdminDashboardTabs from "@/components/AdminDashboardTabs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Админ — L'AMOUR", robots: { index: false, follow: false } };

const mnt = (n: number) => `${n.toLocaleString("en-US")}₮`;
const day = (iso: string) => iso.slice(0, 10);
const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

const SOURCE_LABELS: Record<string, string> = {
  direct: "Шууд линкээр орсон",
  instagram: "Instagram-аас",
  facebook: "Facebook-ээс",
  tiktok: "TikTok-оос",
  google: "Google хайлтаас",
  youtube: "YouTube-ээс",
  telegram: "Telegram-аас",
  messenger: "Messenger-ээс",
};

const TIER_LABELS: Record<string, string> = {
  "1d": "1D Цомог",
  "2d": "2D Музей",
  "3d": "3D Ордон",
};

function friendlyPageName(path: string): { title: string; sub?: string } {
  if (path === "/") return { title: "Нүүр хуудас", sub: "/" };
  if (path === "/create") return { title: "Музей бүтээх хуудас", sub: "/create" };
  if (path === "/demo") return { title: "Жишээ үзэх (Demo)", sub: "/demo" };
  if (path === "/terms") return { title: "Нөхцөл ба нууцлал", sub: "/terms" };
  if (path.startsWith("/s/")) return { title: `Музей: ${path.slice(3)}`, sub: path };
  return { title: path };
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-wall text-ivory">
      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-8">{children}</main>
    </div>
  );
}

function Card({ title, note, right, children }: { title: string; note?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-gilt/18 bg-black/20 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl text-ivory">{title}</h2>
          {note && <p className="mt-1 text-xs sm:text-sm text-mute leading-relaxed max-w-2xl">{note}</p>}
        </div>
        {right}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-mute">{children}</p>;
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;

  if (!adminKeySet()) {
    return (
      <Shell>
        <h1 className="font-display text-4xl">Админ</h1>
        <p className="text-blush max-w-prose">
          Админ хуудас түгжээтэй байна. Railway дээр <code className="text-gilt-hi">ADMIN_KEY</code> гэсэн хувьсагч нэмж, 12-оос дээш
          тэмдэгттэй нууц үг оруулаад сайтаа дахин deploy хийнэ үү.
        </p>
      </Shell>
    );
  }

  if (!(await isAdmin())) {
    return (
      <Shell>
        <div className="max-w-sm mx-auto pt-12 space-y-6">
          <div>
            <p className="text-xs tracking-[0.22em] uppercase text-gilt-hi/80">L&apos;AMOUR</p>
            <h1 className="mt-1 font-display text-4xl">Админ нэвтрэх</h1>
          </div>
          <form method="post" action="/api/admin/login" className="rounded-2xl border border-gilt/20 bg-black/25 p-6 space-y-4">
            <label className="block">
              <span className="text-sm text-mute">Нууц үг (ADMIN_KEY)</span>
              <input name="key" type="password" required autoComplete="current-password" className="field mt-1.5 w-full" />
            </label>
            {e === "bad" && <p role="alert" className="text-sm text-rose-200">Нууц үг буруу байна.</p>}
            {e === "wait" && <p role="alert" className="text-sm text-rose-200">Хэт олон оролдлого. 15 минут хүлээнэ үү.</p>}
            <button type="submit" className="btn btn-gilt w-full px-6 py-3">Нэвтрэх</button>
          </form>
        </div>
      </Shell>
    );
  }

  const [snap, visits, errors, backups, disk, coupons, customerEmails] = await Promise.all([
    getAdminSnapshot(),
    getVisitStats().catch(() => ({
      available: false,
      needsMigration: false,
      todayViews: 0,
      todayVisitors: 0,
      last7dViews: 0,
      last7dVisitors: 0,
      last30dViews: 0,
      last30dVisitors: 0,
      totalViews: 0,
      totalVisitors: 0,
      mobilePct: 0,
      daily: [],
      topPages: [],
      topSources: [],
    })),
    recentErrors(),
    listBackups(),
    diskSpace(),
    listCoupons().catch(() => []),
    listCustomerEmails().catch(() => []),
  ]);

  const tg = getTelegramConfig();
  const emailCfg = getEmailConfig();
  const open = snap.published.filter((p) => !p.closed);
  const closed = snap.published.filter((p) => p.closed);
  const maxDailyViews = Math.max(1, ...visits.daily.map((d) => d.views));
  const totalStarted = snap.drafts + snap.published.length;

  const kpis = [
    {
      label: "Өнөөдөр орсон хүн",
      value: visits.available ? `${visits.todayVisitors} хүн` : "—",
      hint: visits.available
        ? `Нийт ${visits.todayViews} удаа хуудас нээсэн · Бүгд ${visits.totalVisitors} хүн`
        : "Хандалтын хүснэгт идэвхжээгүй",
    },
    {
      label: "Нийт орлого",
      value: mnt(snap.revenueMnt),
      hint: `QPay-ээр амжилттай төлөгдсөн ${snap.paidCount} захиалга`,
    },
    {
      label: "Идэвхтэй музей",
      value: `${open.length} музей`,
      hint: closed.length > 0 ? `Хугацаа дууссан: ${closed.length}` : "Бүгд одоо нээлттэй ажиллаж байна",
    },
    {
      label: "Төлбөр төлөөгүй ноорог",
      value: `${snap.drafts} ширхэг`,
      hint: "Хийж эхэлсэн ч одоогоор QPay төлж нийтлээгүй музейнүүд",
    },
  ];

  const overviewPanel = (
    <div className="space-y-6">
      {/* Simple 3-step conversion summary */}
      <Card
        title="Хэрэглэгчийн замнал (Нийт)"
        note="Сайт руу орсон хүмүүсээс хэд нь музей бүтээж эхлээд, хэд нь төлбөрөө төлсөн бэ гэдгийг товч харуулна."
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3.5">
            <div className="text-xs text-mute">1. Сайт руу орсон</div>
            <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">
              {visits.available ? `${visits.totalVisitors} хүн` : "—"}
            </div>
            <div className="mt-0.5 text-xs text-mute">Давтагдаагүй нийт зочид</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3.5">
            <div className="text-xs text-mute">2. Музей хийж эхэлсэн</div>
            <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{totalStarted} музей</div>
            <div className="mt-0.5 text-xs text-mute">{snap.drafts} ноорог + {snap.published.length} нийтлэгдсэн</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3.5">
            <div className="text-xs text-mute">3. QPay төлж нийтэлсэн</div>
            <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{snap.paidCount} захиалга</div>
            <div className="mt-0.5 text-xs text-mute">Нийт орлого: {mnt(snap.revenueMnt)}</div>
          </div>
        </div>
      </Card>

      <Card
        title="Сайтын хандалт"
        note="«Хүн» гэдэг нь давтагдаагүй өөр өөр зочид, «үзэлт» гэдэг нь нийт хэдэн удаа хуудас нээснийг заана (Улаанбаатарын цагаар)."
        right={
          visits.available ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-gilt/25 bg-gilt/10 px-3 py-1 text-xs text-gilt-hi tabular-nums">
              {visits.mobilePct}% гар утас · {100 - visits.mobilePct}% компьютер
            </span>
          ) : null
        }
      >
        {!visits.available ? (
          <div className="rounded-xl border border-gilt/25 bg-gilt/5 px-4 py-3 text-sm text-blush">
            {visits.needsMigration ? (
              <>
                Supabase дээр <code className="text-gilt-hi">site_visits</code> хүснэгт үүсээгүй байна. Supabase SQL Editor дээр{" "}
                <code className="text-gilt-hi">supabase/migrations/013_site_visits.sql</code> файлыг ажиллуулмагц хандалт автоматаар харагдана.
              </>
            ) : (
              "Хандалтын мэдээлэл одоогоор ачаалагдсангүй."
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
                <div className="text-xs text-mute">Өнөөдөр</div>
                <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{visits.todayVisitors} хүн</div>
                <div className="text-xs text-mute tabular-nums">{visits.todayViews} хуудас үзэлт</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
                <div className="text-xs text-mute">Сүүлийн 7 хоног</div>
                <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{visits.last7dVisitors} хүн</div>
                <div className="text-xs text-mute tabular-nums">{visits.last7dViews} хуудас үзэлт</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
                <div className="text-xs text-mute">Сүүлийн 30 хоног</div>
                <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{visits.last30dVisitors} хүн</div>
                <div className="text-xs text-mute tabular-nums">{visits.last30dViews} хуудас үзэлт</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
                <div className="text-xs text-mute">Нийт бүх хугацаанд</div>
                <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{visits.totalVisitors} хүн</div>
                <div className="text-xs text-mute tabular-nums">{visits.totalViews} хуудас үзэлт</div>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center justify-between text-xs text-mute mb-3">
                <span>Сүүлийн 14 хоногийн өдрийн үзэлт (сар/өдөр)</span>
                <span className="tabular-nums">Хамгийн их: {maxDailyViews} үзэлт</span>
              </div>
              <div
                className="grid gap-1.5 items-end h-28"
                style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}
              >
                {visits.daily.map((d) => {
                  const pct = d.views === 0 ? 4 : Math.max(10, Math.round((d.views / maxDailyViews) * 100));
                  const label = `${d.dateUb.slice(5, 7)}/${d.dateUb.slice(8, 10)}`;
                  return (
                    <div
                      key={d.dateUb}
                      className="flex flex-col items-center gap-1 h-full justify-end"
                      title={`${d.dateUb}: ${d.visitors} хүн, ${d.views} үзэлт`}
                    >
                      <span className="text-[10px] text-mute tabular-nums">{d.views > 0 ? d.views : ""}</span>
                      <div
                        className={`w-full rounded-t-sm ${d.views > 0 ? "bg-gilt/80" : "bg-white/10"}`}
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[9px] sm:text-[10px] text-mute tabular-nums">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-6">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <h3 className="text-sm font-medium text-ivory mb-1">Хүмүүс аль хуудсанд хамгийн их орсон бэ?</h3>
                <p className="text-xs text-mute mb-3">Музей бүтээх хуудас руу хэдэн хүн орж байгааг эндээс харна.</p>
                {visits.topPages.length === 0 ? (
                  <Empty>Одоогоор бүртгэгдсэн хандалт алга.</Empty>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-mute">
                      <tr>
                        <th className="py-1.5 pr-3 font-normal">Хуудас</th>
                        <th className="py-1.5 pr-3 font-normal text-right">Хүн</th>
                        <th className="py-1.5 font-normal text-right">Үзэлт</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visits.topPages.map((p) => {
                        const info = friendlyPageName(p.path);
                        return (
                          <tr key={p.path} className="border-t border-white/8">
                            <td className="py-2 pr-3">
                              <div className="text-ivory text-xs sm:text-sm truncate max-w-[230px]">{info.title}</div>
                              {info.sub && <div className="font-mono text-[11px] text-mute truncate max-w-[230px]">{info.sub}</div>}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums text-gilt-hi">{p.visitors}</td>
                            <td className="py-2 text-right tabular-nums text-mute">{p.views}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <h3 className="text-sm font-medium text-ivory mb-1">Хаанаас орж ирсэн бэ?</h3>
                <p className="text-xs text-mute mb-3">Instagram, TikTok, Facebook-ээс ирж байгаа хандалт энд ялгарна.</p>
                {visits.topSources.length === 0 ? (
                  <Empty>Одоогоор эх үүсвэр бүртгэгдээгүй байна.</Empty>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-mute">
                      <tr>
                        <th className="py-1.5 pr-3 font-normal">Эх үүсвэр</th>
                        <th className="py-1.5 pr-3 font-normal text-right">Хүн</th>
                        <th className="py-1.5 font-normal text-right">Үзэлт</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visits.topSources.map((s) => (
                        <tr key={s.source} className="border-t border-white/8">
                          <td className="py-2 pr-3">{SOURCE_LABELS[s.source] || s.source}</td>
                          <td className="py-2 pr-3 text-right tabular-nums text-gilt-hi">{s.visitors}</td>
                          <td className="py-2 text-right tabular-nums text-mute">{s.views}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );

  const museumsPanel = (
    <div className="space-y-6">
      <Card
        title="Төлбөр төлж нийтлэгдсэн музейнүүд"
        note="QPay төлбөр нь баталгаажаад одоо ажиллаж байгаа болон хугацаа нь дууссан бүх музей. Хамгийн түрүүнд хугацаа дуусах нь дээрээ байрлана."
        right={
          <span className="text-xs text-mute tabular-nums">
            {open.length} идэвхтэй · {closed.length} хаагдсан
          </span>
        }
      >
        {snap.published.length === 0 ? (
          <Empty>Одоогоор нийтлэгдсэн музей алга.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-mute">
                <tr>
                  <th className="py-2 pr-4 font-normal">Музейн хаяг</th>
                  <th className="py-2 pr-4 font-normal">Загвар</th>
                  <th className="py-2 pr-4 font-normal">Төлөв</th>
                  <th className="py-2 pr-4 font-normal">Нийтэлсэн огноо</th>
                  <th className="py-2 pr-4 font-normal">Хугацаа дуусах</th>
                  <th className="py-2 font-normal text-right">Хугацаа сунгасан</th>
                </tr>
              </thead>
              <tbody>
                {snap.published.map((p) => (
                  <tr key={p.slug} className="border-t border-white/8">
                    <td className="py-2.5 pr-4">
                      <a
                        href={`/s/${p.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-gilt-hi underline underline-offset-2 hover:text-ivory"
                      >
                        /s/{p.slug} ↗
                      </a>
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="rounded bg-white/8 px-2 py-0.5 text-xs">{TIER_LABELS[p.tier] || p.tier.toUpperCase()}</span>
                    </td>
                    <td className="py-2.5 pr-4">
                      {p.closed ? (
                        <span className="inline-flex rounded-full bg-rose-500/20 text-rose-200 px-2.5 py-0.5 text-xs">Хугацаа дууссан</span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-500/20 text-emerald-200 px-2.5 py-0.5 text-xs">Идэвхтэй</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums text-mute">{day(p.publishedAt)}</td>
                    <td className={`py-2.5 pr-4 tabular-nums ${p.closed ? "text-rose-200" : ""}`}>{day(p.closesAt)}</td>
                    <td className="py-2.5 tabular-nums text-right">{p.renewals} удаа</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Төлбөр төлөх гээд орхисон нэхэмжлэх"
        note="Хэрэглэгч QPay QR код үүсгэсэн ч 15 минутаас дээш хугацаанд төлөөгүй захиалгууд. Хэрэв хэрэглэгч «мөнгө гарчихсан» гэж хэлбэл эндээс хараад Wire.mn дээрээ шалгаарай."
      >
        {snap.stuck.length === 0 ? (
          <Empty>Одоогоор орхигдсон эсвэл гацсан төлбөр алга.</Empty>
        ) : (
          <ul className="text-sm divide-y divide-white/8">
            {snap.stuck.map((s, i) => (
              <li key={i} className="py-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span>
                  <span className="text-gilt-hi font-mono">{s.slug}</span> · {TIER_LABELS[s.tier] || s.tier.toUpperCase()} ·{" "}
                  {s.kind === "renew" ? "хугацаа сунгалт" : "шинэ музей"}
                </span>
                <span className="text-xs text-mute">{when(s.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );

  const couponsPanel = (
    <Card
      title="Хөнгөлөлтийн кодууд"
      note="WELCOME27 гэх мэт хямдралын кодоо эндээс үүсгэж удирдана. Хэрэглэгч төлбөр дээрээ оруулахад үнэ автоматаар хямдарна."
    >
      <AdminCoupons initialCoupons={coupons} />
    </Card>
  );

  const systemPanel = (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-2 gap-6">
        <Card
          title="Telegram мэдэгдэл"
          note="Шинэ захиалга орох бүрд болон орой бүр 21:00 цагт өдрийн тайланг Telegram руу чинь автоматаар явуулна."
        >
          <AdminTelegram hasToken={Boolean(tg.token)} hasChatId={tg.chatIds.length > 0} />
        </Card>

        <Card
          title="Хэрэглэгчийн И-мэйл (Gmail)"
          note="Төлбөр төлсөн хэрэглэгч рүү музейн линк болон баримтыг автоматаар имэйлээр илгээнэ."
        >
          <AdminEmail
            gmailUser={emailCfg.user}
            hasPassword={Boolean(emailCfg.pass)}
            hasScriptUrl={Boolean(emailCfg.scriptUrl)}
            customerEmailCount={customerEmails.length}
          />
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Системийн алдааны бүртгэл" note="Сайт дээр ямар нэг техникийн алдаа гарвал энд цаг хугацаатайгаа бичигдэнэ.">
          {errors.length === 0 ? (
            <Empty>Сүүлийн үед ямар ч алдаа гараагүй байна.</Empty>
          ) : (
            <ul className="text-sm space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {errors.map((er, i) => {
                const w = errorWords(er.where, er.msg, er.about);
                return (
                  <li key={i} className={`border-l-2 pl-3 ${w.weight === "red" ? "border-rose-400" : w.weight === "orange" ? "border-amber-300/70" : "border-gilt/25"}`}>
                    <div className="text-xs text-mute tabular-nums">
                      {when(er.at)} · {w.place}
                    </div>
                    <div className="text-ivory">{w.title}</div>
                    <div className="text-blush">{w.cause}</div>
                    <div className="mt-0.5 break-words text-xs text-mute">{er.where} {er.msg}</div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          title="Өгөгдлийн нөөц хуулбар"
          note="Бүх музейн өгөгдлийг өдөр бүр автоматаар хуулж хадгалдаг. Долоо хоногт нэг удаа компьютер дээрээ татаж хадгалаарай."
          right={
            <span className="text-xs text-mute tabular-nums">
              Серверийн диск: {disk === null ? "—" : `${Math.round((disk.total - disk.free) / 1024 ** 2)} / ${Math.round(disk.total / 1024 ** 2)} MB`}
            </span>
          }
        >
          <a href="/api/admin/backup" className="btn btn-gilt px-5 py-2.5 text-sm inline-flex">
            Нөөц хуулбар татах
          </a>
          {backups.length > 0 && (
            <ul className="mt-4 text-sm space-y-1.5 max-h-56 overflow-y-auto">
              {backups.map((b) => (
                <li key={b}>
                  <a href={`/api/admin/backup?file=${b}`} className="text-gilt-hi underline underline-offset-2 tabular-nums">
                    {b}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );

  return (
    <Shell>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.22em] uppercase text-gilt-hi/80">L&apos;AMOUR</p>
          <h1 className="font-display text-3xl sm:text-4xl">Удирдлагын самбар</h1>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <a href="/" target="_blank" rel="noopener noreferrer" className="text-mute hover:text-gilt-hi transition-colors">
            Сайт үзэх ↗
          </a>
          <form method="post" action="/api/admin/login">
            <input type="hidden" name="logout" value="all" />
            <button type="submit" className="text-mute hover:text-ivory cursor-pointer">Бүх төхөөрөмжөөс гарах</button>
          </form>
          <form method="post" action="/api/admin/login">
            <input type="hidden" name="logout" value="1" />
            <button type="submit" className="rounded-full border border-gilt/25 px-3.5 py-1.5 text-ivory hover:border-gilt-hi cursor-pointer">
              Гарах
            </button>
          </form>
        </div>
      </header>

      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((item) => (
          <div key={item.label} className="rounded-2xl border border-gilt/20 bg-black/25 px-5 py-4">
            <dt className="text-xs font-medium text-ivory/80">{item.label}</dt>
            <dd className="mt-1.5 font-display text-3xl text-gilt-hi tabular-nums">{item.value}</dd>
            <p className="mt-1.5 text-xs text-mute leading-relaxed">{item.hint}</p>
          </div>
        ))}
      </dl>

      <AdminDashboardTabs
        tabs={[
          { id: "overview", label: "Хандалт & Тойм", badge: visits.available ? `${visits.todayVisitors} хүн` : undefined },
          { id: "museums", label: "Музей & Захиалга", badge: snap.published.length, alert: snap.stuck.length > 0 },
          { id: "coupons", label: "Купон кодууд", badge: coupons.length },
          { id: "system", label: "Тохиргоо & Систем", badge: errors.length > 0 ? errors.length : undefined, alert: errors.length > 0 },
        ]}
        panels={{
          overview: overviewPanel,
          museums: museumsPanel,
          coupons: couponsPanel,
          system: systemPanel,
        }}
      />
    </Shell>
  );
}
