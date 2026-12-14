"use client";

import { useEffect, useState, type ReactNode } from "react";

export type AdminTabId = "overview" | "museums" | "coupons" | "system";

interface TabDef {
  id: AdminTabId;
  label: string;
  badge?: string | number;
  alert?: boolean;
}

export default function AdminDashboardTabs({
  tabs,
  panels,
}: {
  tabs: TabDef[];
  panels: Record<AdminTabId, ReactNode>;
}) {
  const [active, setActive] = useState<AdminTabId>("overview");

  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.replace(/^#/, "") as AdminTabId;
      if (hash && hash in panels) setActive(hash);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [panels]);

  const select = (id: AdminTabId) => {
    setActive(id);
    try {
      window.history.replaceState(null, "", `#${id}`);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <nav
        aria-label="Админ хэсгүүд"
        className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-gilt/20"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => select(tab.id)}
              className={`shrink-0 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t-xl border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? "border-gilt-hi bg-gilt/12 text-gilt-hi"
                  : "border-transparent text-mute hover:text-ivory hover:bg-white/[0.03]"
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge !== "" && (
                <span
                  className={`inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-mono tabular-nums ${
                    tab.alert
                      ? "bg-rose-500/25 text-rose-200 border border-rose-400/35"
                      : isActive
                        ? "bg-gilt/25 text-gilt-hi"
                        : "bg-white/10 text-mute"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div>{panels[active]}</div>
    </div>
  );
}
