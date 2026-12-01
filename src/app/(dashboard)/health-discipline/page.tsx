"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, FlaskConical, HeartPulse, Settings, Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { Skeleton } from "@/components/ui/skeleton";
import { WEEKDAY_NAMES, fmtClock, fmtDateAr } from "@/lib/health/time";
import { useHealthData } from "@/components/health/use-health";
import { HealthTab } from "@/components/health/health-tab";
import { HealthSettings } from "@/components/health/health-settings";
import { DisciplineTab } from "@/components/health/discipline-tab";
import { CoachInbox } from "@/components/health/coach-inbox";
import { CoachChat } from "@/components/health/coach-chat";
import { WeeklyTab } from "@/components/health/weekly-review";

/**
 * «صحتي وانضباطي» — قسم شخصي للمالك فقط.
 * الحماية: superOnly في القائمة + SUPER_ONLY_SLUGS في التخطيط + هنا + RLS (is_owner()).
 * اختبار بمحاكاة الوقت: /health-discipline?at=2026-12-08T17:45
 */

type Tab = "health" | "discipline" | "week" | "settings";

export default function HealthDisciplinePage() {
  const { user, isImpersonating, loading } = useAuth();
  const router = useRouter();
  const isOwner = !!user?.isSuperAdmin && !isImpersonating;

  useEffect(() => {
    if (!loading && !isOwner) router.replace("/my-day");
  }, [loading, isOwner, router]);

  if (loading || !isOwner) return null;
  return <OwnerView />;
}

function OwnerView() {
  const data = useHealthData();
  // روابط المدرب: ?tab=discipline (#review). OwnerView يُرسم بالمتصفح فقط (بعد تحميل الهوية).
  const [tab, setTab] = useState<Tab>(() => {
    const t = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tab");
    return t === "discipline" || t === "week" || t === "settings" ? t : "health";
  });
  const { clock } = data;

  return (
    <div dir="rtl" className="mx-auto max-w-5xl space-y-4 px-1 pb-20">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-foreground">
            <HeartPulse className="h-5 w-5 text-rose-400" /> صحتي وانضباطي
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {WEEKDAY_NAMES[clock.weekday]} · {fmtDateAr(clock.ymd, { day: "numeric", month: "long" })} · {fmtClock(clock.minutes)}
          </p>
        </div>
        {data.simulated && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
            <FlaskConical className="h-3.5 w-3.5" /> وقت محاكى
          </span>
        )}
      </header>

      <nav className="sticky top-0 z-10 -mx-1 flex gap-1 rounded-2xl border border-border bg-card/90 p-1 backdrop-blur" role="tablist">
        {([
          ["health", "الصحة", HeartPulse],
          ["discipline", "الانضباط", Timer],
          ["week", "الأسبوع", CalendarRange],
          ["settings", "الإعدادات", Settings],
        ] as const).map(([k, label, Icon]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn("flex min-w-0 flex-1 items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold transition-colors sm:gap-1.5 sm:text-sm",
              tab === k ? "bg-rose-500/15 text-rose-300" : "text-muted-foreground hover:text-foreground")}>
            <Icon className="h-4 w-4 shrink-0" /> <span className="truncate">{label}</span>
          </button>
        ))}
      </nav>

      <CoachInbox />

      {data.error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          {data.error} <button onClick={data.reload} className="underline">أعد المحاولة</button>
        </div>
      )}

      {data.loading && !data.goals ? (
        <div className="space-y-3"><Skeleton className="h-20 w-full" /><Skeleton className="h-72 w-full" /><Skeleton className="h-64 w-full" /></div>
      ) : tab === "health" ? (
        <HealthTab data={data} />
      ) : tab === "week" ? (
        <WeeklyTab health={data} />
      ) : tab === "settings" ? (
        <HealthSettings data={data} />
      ) : (
        <DisciplineTab health={data} />
      )}

      {!data.loading && (tab === "health" || tab === "discipline") && <CoachChat />}
    </div>
  );
}
