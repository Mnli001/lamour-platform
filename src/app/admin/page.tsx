import type { ReactNode } from "react";
import { adminKeySet, isAdmin } from "@/lib/admin";
import { diskSpace, listBackups, recentErrors } from "@/lib/ops";
import { getAdminSnapshot, getVisitStats, listCoupons, listCustomerEmails } from "@/lib/supabase";
import { getEmailConfig } from "@/lib/email";
import { getTelegramConfig } from "@/lib/telegram";
import AdminCoupons from "@/components/AdminCoupons";
import AdminEmail from "@/components/AdminEmail";
import AdminTelegram from "@/components/AdminTelegram";

export const dynamic = "force-dynamic";
export const metadata = { title: "Админ — L'AMOUR", robots: { index: false, follow: false } };

const mnt = (n: number) => `${n.toLocaleString("en-US")}₮`;
const day = (iso: string) => iso.slice(0, 10);
const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

const SOURCE_LABELS: Record<string, string> = {
  direct: "Шууд хандалт",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  google: "Google",
  youtube: "YouTube",
  telegram: "Telegram",
  messenger: "Messenger",
};

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-wall text-ivory">
      <main className="max-w-5xl mx-auto px-5 sm:px-8 py-10 space-y-10">{children}</main>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="border-t border-gilt/20 pt-6">
      <h2 className="font-display text-2xl">{title}</h2>
      {note && <p className="mt-1 text-sm text-mute">{note}</p>}
      <div className="mt-4">{children}</div>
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
        <h1 className="font-display text-4xl">Админ</h1>
        <form method="post" action="/api/admin/login" className="max-w-sm space-y-4">
          <label className="block">
            <span className="text-sm text-mute">Нууц үг (ADMIN_KEY)</span>
            <input name="key" type="password" required autoComplete="current-password" className="field mt-1.5 w-full" />
          </label>
          {e === "bad" && <p role="alert" className="text-sm text-rose-200">Нууц үг буруу байна.</p>}
          {e === "wait" && <p role="alert" className="text-sm text-rose-200">Хэт олон оролдлого. 15 минут хүлээнэ үү.</p>}
          <button type="submit" className="btn btn-gilt px-6 py-3">Нэвтрэх</button>
        </form>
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
  const stats: [string, string][] = [
    ["Өнөөдрийн зочин", visits.available ? `${visits.todayVisitors} (${visits.todayViews} үзэлт)` : "—"],
    ["Нийт зочин", visits.available ? `${visits.totalVisitors} (${visits.totalViews} үзэлт)` : "—"],
    ["Нээлттэй музей", String(open.length)],
    ["Хаагдсан музей", String(closed.length)],
    ["Нийтлээгүй ноорог", String(snap.drafts)],
    ["Төлбөр", String(snap.paidCount)],
    ["Нийт орлого", mnt(snap.revenueMnt)],
    ["Диск ашигласан", disk === null ? "—" : `${Math.round((disk.total - disk.free) / 1024 ** 2)} / ${Math.round(disk.total / 1024 ** 2)} MB`],
  ];
  const maxDailyViews = Math.max(1, ...visits.daily.map((d) => d.views));

  return (
    <Shell>
      <header className="flex items-center justify-between gap-4">
        <h1 className="font-display text-4xl">Админ</h1>
        <div className="flex items-center gap-5">
          <form method="post" action="/api/admin/login">
            <input type="hidden" name="logout" value="all" />
            <button type="submit" className="text-sm text-mute hover:text-ivory">Бүх төхөөрөмжөөс гарах</button>
          </form>
          <form method="post" action="/api/admin/login">
            <input type="hidden" name="logout" value="1" />
            <button type="submit" className="text-sm text-mute hover:text-ivory">Гарах</button>
          </form>
        </div>
      </header>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-gilt/15 border border-gilt/15">
        {stats.map(([label, value]) => (
          <div key={label} className="bg-wall px-5 py-4">
            <dt className="text-sm text-mute">{label}</dt>
            <dd className="mt-1 font-display text-2xl sm:text-3xl text-gilt-hi tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <Section
        title="Сайтын хандалт (Зочид)"
        note="Улаанбаатарын цагаар өдөр бүр бүртгэнэ. IG/FB in-app хөтөч, утсаар орсон хувь, хамгийн их үзсэн хуудсуудыг харуулна."
      >
        {!visits.available ? (
          <div className="rounded border border-gilt/25 bg-gilt/5 px-4 py-3 text-sm text-blush">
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
              <div className="border border-gilt/15 bg-black/20 px-4 py-3">
                <div className="text-xs text-mute">Өнөөдөр</div>
                <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{visits.todayVisitors} зочин</div>
                <div className="text-xs text-mute tabular-nums">{visits.todayViews} хуудас үзэлт</div>
              </div>
              <div className="border border-gilt/15 bg-black/20 px-4 py-3">
                <div className="text-xs text-mute">Сүүлийн 7 хоног</div>
                <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{visits.last7dVisitors} зочин</div>
                <div className="text-xs text-mute tabular-nums">{visits.last7dViews} хуудас үзэлт</div>
              </div>
              <div className="border border-gilt/15 bg-black/20 px-4 py-3">
                <div className="text-xs text-mute">Сүүлийн 30 хоног</div>
                <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{visits.last30dVisitors} зочин</div>
                <div className="text-xs text-mute tabular-nums">{visits.last30dViews} хуудас үзэлт</div>
              </div>
              <div className="border border-gilt/15 bg-black/20 px-4 py-3">
                <div className="text-xs text-mute">Төхөөрөмж</div>
                <div className="mt-1 font-display text-2xl text-gilt-hi tabular-nums">{visits.mobilePct}% утас</div>
                <div className="text-xs text-mute tabular-nums">{100 - visits.mobilePct}% компьютер</div>
              </div>
            </div>

            {/* 14-day bar chart */}
            <div className="border border-gilt/15 bg-black/20 p-4">
              <div className="flex items-center justify-between text-xs text-mute mb-3">
                <span>Сүүлийн 14 хоногийн үзэлт (УБ цагаар)</span>
                <span className="tabular-nums">Дээд тал нь: {maxDailyViews}</span>
              </div>
              <div
                className="grid gap-1.5 items-end h-28"
                style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}
              >
                {visits.daily.map((d) => {
                  const pct = d.views === 0 ? 4 : Math.max(10, Math.round((d.views / maxDailyViews) * 100));
                  return (
                    <div key={d.dateUb} className="flex flex-col items-center gap-1 h-full justify-end" title={`${d.dateUb}: ${d.visitors} зочин, ${d.views} үзэлт`}>
                      <span className="text-[10px] text-mute tabular-nums">{d.views > 0 ? d.views : ""}</span>
                      <div
                        className={`w-full rounded-t-sm ${d.views > 0 ? "bg-gilt/75" : "bg-white/10"}`}
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[10px] text-mute tabular-nums">{d.dateUb.slice(8)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top pages & Top sources */}
            <div className="grid sm:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-medium text-ivory mb-2">Хамгийн их орсон хуудсууд</h3>
                {visits.topPages.length === 0 ? (
                  <Empty>Одоогоор бүртгэгдсэн хандалт алга.</Empty>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-left text-mute">
                      <tr>
                        <th className="py-1.5 pr-3 font-normal">Хуудас</th>
                        <th className="py-1.5 pr-3 font-normal text-right">Зочин</th>
                        <th className="py-1.5 font-normal text-right">Үзэлт</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visits.topPages.map((p) => (
                        <tr key={p.path} className="border-t border-white/8">
                          <td className="py-1.5 pr-3 font-mono text-xs text-gilt-hi truncate max-w-[220px]">{p.path}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{p.visitors}</td>
                          <td className="py-1.5 text-right tabular-nums text-mute">{p.views}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div>
                <h3 className="text-sm font-medium text-ivory mb-2">Хаанаас орж ирсэн бэ?</h3>
                {visits.topSources.length === 0 ? (
                  <Empty>Одоогоор эх үүсвэр бүртгэгдээгүй байна.</Empty>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-left text-mute">
                      <tr>
                        <th className="py-1.5 pr-3 font-normal">Эх үүсвэр</th>
                        <th className="py-1.5 pr-3 font-normal text-right">Зочин</th>
                        <th className="py-1.5 font-normal text-right">Үзэлт</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visits.topSources.map((s) => (
                        <tr key={s.source} className="border-t border-white/8">
                          <td className="py-1.5 pr-3">{SOURCE_LABELS[s.source] || s.source}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{s.visitors}</td>
                          <td className="py-1.5 text-right tabular-nums text-mute">{s.views}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}
      </Section>

      <Section
        title="Telegram Админ Бот"
        note="Шинэ худалдан авалт, серверийн алдаа болон өдөр бүрийн 21:00 цагийн тайланг Telegram руу шууд авна."
      >
        <AdminTelegram hasToken={Boolean(tg.token)} hasChatId={tg.chatIds.length > 0} />
      </Section>

      <Section
        title="Хэрэглэгчийн И-мэйл (Gmail)"
        note="Төлбөр төлсөн хэрэглэгч рүү бэлгийн холбоос, баримт автоматаар илгээх болон цугларсан имэйлүүд рүү мэдээлэл явуулна."
      >
        <AdminEmail
          gmailUser={emailCfg.user}
          hasPassword={Boolean(emailCfg.pass)}
          hasScriptUrl={Boolean(emailCfg.scriptUrl)}
          customerEmailCount={customerEmails.length}
        />
      </Section>

      <Section
        title="Хөнгөлөлтийн кодууд"
        note="Багцаар санамсаргүй код үүсгэх эсвэл өөрийн хүссэн кодоо зохионо. Төлбөр баталгаажмагц төлөв автоматаар «Ашигласан» болно."
      >
        <AdminCoupons initialCoupons={coupons} />
      </Section>

      <Section title="Нийтлэгдсэн музейнүүд" note="Хаагдах өдрөөр нь эрэмбэлсэн. Эхнийх нь хамгийн түрүүнд хаагдана.">
        {snap.published.length === 0 ? (
          <Empty>Одоогоор нийтлэгдсэн музей алга.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-mute">
                <tr>
                  <th className="py-2 pr-4 font-normal">Холбоос</th>
                  <th className="py-2 pr-4 font-normal">Загвар</th>
                  <th className="py-2 pr-4 font-normal">Нийтэлсэн</th>
                  <th className="py-2 pr-4 font-normal">Хаагдах</th>
                  <th className="py-2 font-normal">Сунгалт</th>
                </tr>
              </thead>
              <tbody>
                {snap.published.map((p) => (
                  <tr key={p.slug} className="border-t border-white/8">
                    <td className="py-2 pr-4">
                      <a href={`/s/${p.slug}`} target="_blank" rel="noopener noreferrer" className="text-gilt-hi underline underline-offset-2">
                        {p.slug}
                      </a>
                    </td>
                    <td className="py-2 pr-4 uppercase">{p.tier}</td>
                    <td className="py-2 pr-4 tabular-nums">{day(p.publishedAt)}</td>
                    <td className={`py-2 pr-4 tabular-nums ${p.closed ? "text-rose-200" : ""}`}>
                      {p.closed ? `Хаагдсан (${day(p.closesAt)})` : day(p.closesAt)}
                    </td>
                    <td className="py-2 tabular-nums">{p.renewals}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="Дуусаагүй төлбөр"
        note="15 минутаас удаан хүлээгдэж байгаа нэхэмжлэх. Ихэнх нь орхигдсон байдаг. Хэрэглэгч төлсөн гэж хэлвэл Wire.mn дээрээс шалгаарай."
      >
        {snap.stuck.length === 0 ? (
          <Empty>Байхгүй.</Empty>
        ) : (
          <ul className="text-sm space-y-1.5">
            {snap.stuck.map((s, i) => (
              <li key={i} className="tabular-nums">
                {when(s.createdAt)} · {s.slug} · {s.tier.toUpperCase()} · {s.kind === "renew" ? "сунгалт" : "нийтлэл"}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Сүүлийн алдаанууд" note="Хамгийн сүүлийнх нь дээрээ.">
        {errors.length === 0 ? (
          <Empty>Алдаа бүртгэгдээгүй байна.</Empty>
        ) : (
          <ul className="text-sm space-y-2">
            {errors.map((er, i) => (
              <li key={i} className="border-l-2 border-rose-400/60 pl-3">
                <span className="text-mute tabular-nums">{when(er.at)}</span> {er.where} <span className="text-blush">{er.msg}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Нөөц хуулбар"
        note="Өгөгдлийн сангийн хуулбар өдөр бүр автоматаар хадгалагдаж, сүүлийн 14 хоногийнх нь үлддэг. Энэ нь ижил диск дээр байдаг тул долоо хоногт нэг удаа компьютер дээрээ татаж аваарай."
      >
        <a href="/api/admin/backup" className="btn btn-gilt px-5 py-3 text-sm">
          Одоогийн өгөгдлийг татах
        </a>
        {backups.length > 0 && (
          <ul className="mt-4 text-sm space-y-1">
            {backups.map((b) => (
              <li key={b}>
                <a href={`/api/admin/backup?file=${b}`} className="text-gilt-hi underline underline-offset-2 tabular-nums">
                  {b}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Shell>
  );
}
