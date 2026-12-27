"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Headphones, HandCoins, Handshake, RefreshCw, TrendingUp, type LucideIcon } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { isSupportSalesMerged } from "@/lib/sales-merge";
import { cn } from "@/lib/utils";

type SectionTab = { href: string; slug: string; label: string; icon: LucideIcon; active: string; alwaysVisible?: boolean };

const SECTION_TABS: SectionTab[] = [
  { href: "/sales", slug: "sales", label: "مبيعات المكتب", icon: TrendingUp, active: "border-emerald-500/40 bg-emerald-500/15 text-emerald-500" },
  { href: "/support-sales", slug: "support-sales", label: "مبيعات الدعم", icon: HandCoins, active: "border-orange-500/40 bg-orange-500/15 text-orange-500" },
  { href: "/q-sales", slug: "q-sales", label: "مبيعات Q", icon: Handshake, active: "border-violet-500/40 bg-violet-500/15 text-violet-500" },
  { href: "/ai-sales", slug: "ai-sales", label: "مبيعات AI", icon: Bot, active: "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-500", alwaysVisible: true },
  { href: "/support", slug: "support", label: "الدعم", icon: Headphones, active: "border-amber-500/40 bg-amber-500/15 text-amber-500" },
  { href: "/renewals", slug: "renewals", label: "التجديدات", icon: RefreshCw, active: "border-sky-500/40 bg-sky-500/15 text-sky-500" },
];

/** الصفحات اللي يظهر فيها الشريط: الأقسام نفسها + السكرتير كنقطة انطلاق */
const SHOW_ON = new Set([...SECTION_TABS.map((t) => t.href), "/secretary"]);

/** تنقّل سريع بين المبيعات والدعم والتجديدات بدون فتح القائمة الجانبية */
export function SectionTabs() {
  const pathname = usePathname();
  const { user, activeOrgId } = useAuth();
  if (!user || !SHOW_ON.has(pathname)) return null;

  const merged = isSupportSalesMerged(activeOrgId);
  const tabs = SECTION_TABS
    .filter((t) => !(merged && (t.slug === "support-sales" || t.slug === "q-sales" || t.slug === "ai-sales")))
    .filter((t) => user.isSuperAdmin || t.alwaysVisible || user.allowedPages.includes(t.slug))
    .map((t) => (merged && t.slug === "sales" ? { ...t, label: "المبيعات" } : t));

  return <SectionTabsBar tabs={tabs} pathname={pathname} />;
}

export function SectionTabsBar({ tabs, pathname }: { tabs: SectionTab[]; pathname: string }) {
  // قسم واحد وأنت فيه = ما فيه شي تنتقل له
  if (!tabs.some((t) => t.href !== pathname)) return null;
  return (
    <nav aria-label="أقسام المبيعات والدعم" className="glass-surface flex gap-1 rounded-2xl p-1.5">
      {tabs.map(({ href, label, icon: Icon, active }) => {
        const isActive = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] border px-1 py-2 text-center text-[11px] font-bold leading-tight transition-colors sm:flex-row sm:gap-2 sm:py-2.5 sm:text-sm",
              isActive ? active : "border-transparent text-muted-foreground hover:bg-white/[0.05] hover:text-foreground",
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" />
            <span className="whitespace-nowrap">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
