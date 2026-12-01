"use client";

import { Lock, Moon } from "lucide-react";
import { cn } from "@/lib/utils";
import { bedtimeTonight, currentBlock, dayTimeline } from "@/lib/health/progression";
import { SHORT_DAYS } from "@/lib/health/defaults";
import { WEEKDAY_NAMES, fmtClock, type RiyadhClock } from "@/lib/health/time";
import type { HealthGoals, ScheduleBlock } from "@/lib/health/types";
import { BLOCK_STYLE } from "./block-style";

const num = (n: number) => n.toLocaleString("ar-SA");

/** جدول اليوم — يتبدّل تلقائياً بين النسخة العادية ونسخة الاثنين/الثلاثاء (من schedule_blocks). */
export function DayTimeline({ blocks, clock, goals }: { blocks: ScheduleBlock[]; clock: RiyadhClock; goals: HealthGoals }) {
  const items = dayTimeline(blocks, clock.weekday);
  const { current, next, sleeping } = currentBlock(items, clock.minutes);
  const bed = bedtimeTonight(goals, clock.ymd);
  const short = SHORT_DAYS.includes(clock.weekday);

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">جدول {WEEKDAY_NAMES[clock.weekday]}</h2>
          <p className="text-xs text-muted-foreground">
            {short ? "يوم مختصر: وقت أسرة أطول + أهم مهمة واحدة فقط" : "اليوم العادي"}
          </p>
        </div>
        {current?.protected ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-400">
            <Lock className="h-3 w-3" /> وقت محمي — لا إشعارات
          </span>
        ) : next ? (
          <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-xs text-muted-foreground">
            التالي: <b className="text-foreground">{next.title}</b> {fmtClock(next.startMin)}
          </span>
        ) : null}
      </header>

      {!items.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">ما فيه بلوكات لهذا اليوم — أضفها من الإعدادات.</p>
      ) : (
        <ol className="relative space-y-1.5">
          {sleeping && (
            <li className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-sm text-indigo-300">
              <Moon className="h-4 w-4" /> وقت نوم — اليوم يبدأ {fmtClock(items[0].startMin)}
            </li>
          )}
          {items.map((b) => {
            const st = BLOCK_STYLE[b.type];
            const Icon = st.icon;
            const isNow = current?.id === b.id;
            const past = !isNow && clock.minutes >= b.endMin;
            const pct = isNow && b.endMin > b.startMin ? Math.round(((clock.minutes - b.startMin) / (b.endMin - b.startMin)) * 100) : 0;
            const isSleep = b.type === "sleep";
            return (
              <li
                key={b.id}
                aria-current={isNow ? "true" : undefined}
                className={cn(
                  "relative overflow-hidden rounded-xl border px-3 py-2.5 transition-colors",
                  isNow ? cn(st.border, st.bg, "ring-1 ring-inset", st.border) : "border-transparent",
                  past && "opacity-45",
                )}
              >
                <div className="flex items-center gap-3">
                  <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", st.bg, st.text)}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className={cn("text-sm font-bold", isNow ? "text-foreground" : "text-foreground/90")}>{b.title}</span>
                      {b.protected && <Lock className="h-3 w-3 text-rose-400" aria-label="محمي" />}
                      {isNow && <span className={cn("rounded-full px-1.5 text-[10px] font-bold", st.bg, st.text)}>الحين</span>}
                    </div>
                    {isSleep && (
                      <div className="text-[11px] text-muted-foreground">
                        {bed.atTarget
                          ? <>وصلت للهدف — نوم {fmtClock(bed.minutes)}</>
                          : <>موعد نوم الليلة (متدرّج): <b className="text-indigo-300">{fmtClock(bed.minutes)}</b></>}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-left text-xs tabular-nums text-muted-foreground" dir="ltr">
                    {fmtClock(b.startMin)}
                    {!b.point && <> – {fmtClock(b.endMin)}</>}
                  </div>
                </div>
                {isNow && !b.point && (
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.08]">
                    <div className={cn("h-full rounded-full", st.bar)} style={{ width: `${pct}%` }} />
                  </div>
                )}
                {isNow && !b.point && (
                  <div className="mt-1 text-[10px] text-muted-foreground">باقي {num(b.endMin - clock.minutes)} دقيقة</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
