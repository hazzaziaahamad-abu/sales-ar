"use client";

import { useMemo, useState } from "react";
import { Footprints, Moon, Target } from "lucide-react";
import { bedtimeTonight, reachedMilestones, walkTarget, weightForecast } from "@/lib/health/progression";
import { fmtClock } from "@/lib/health/time";
import type { HealthData } from "./use-health";
import { DayTimeline } from "./day-timeline";
import { HabitsChecklist } from "./habits-checklist";
import { WeeklyMeasure } from "./weekly-measure";
import { MilestoneCelebration, MilestonePath } from "./milestones";

const num = (n: number, d = 1) => n.toLocaleString("ar-SA", { maximumFractionDigits: d });

export function HealthTab({ data }: { data: HealthData }) {
  const { goals, clock, logs } = data;
  const [dismissed, setDismissed] = useState<number[]>([]);

  // مرحلة تحققت وما انعرض احتفالها
  const pending = useMemo(() => {
    if (!goals) return null;
    const done = new Set([...goals.celebrated_milestones, ...dismissed]);
    return reachedMilestones(logs, goals.milestones).filter((m) => !done.has(m)).sort((a, b) => a - b)[0] ?? null;
  }, [goals, logs, dismissed]);

  if (!goals) return null;
  const walk = walkTarget(goals.start_date, clock.ymd);
  const bed = bedtimeTonight(goals, clock.ymd);
  const f = weightForecast(logs, goals.start_weight, goals.target_weight);

  const closeCelebration = () => {
    if (pending == null) return;
    setDismissed((d) => [...d, pending]);
    // نختم كل المراحل المحققة حتى الآن (لو قفز مرحلتين ما نعرض احتفالين ورا بعض)
    const all = Array.from(new Set([...goals.celebrated_milestones, ...reachedMilestones(logs, goals.milestones)]));
    data.updateGoals({ celebrated_milestones: all });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
          <Footprints className="mb-1 h-4 w-4 text-emerald-400" />
          <div className="text-sm font-extrabold text-foreground">{num(walk.minutes)} د</div>
          <div className="text-[10px] text-muted-foreground">هدف المشي · أسبوع {num(walk.week)}</div>
        </div>
        <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/[0.06] p-3">
          <Moon className="mb-1 h-4 w-4 text-indigo-400" />
          <div className="text-sm font-extrabold text-foreground">{fmtClock(bed.minutes)}</div>
          <div className="text-[10px] text-muted-foreground">نوم الليلة</div>
        </div>
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-3">
          <Target className="mb-1 h-4 w-4 text-amber-400" />
          <div className="text-sm font-extrabold text-foreground">{f.remaining ? `${num(f.remaining)} كجم` : "وصلت"}</div>
          <div className="text-[10px] text-muted-foreground">المتبقي للهدف</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DayTimeline blocks={data.blocks} clock={clock} goals={goals} />
        <HabitsChecklist goals={goals} habits={data.habits} clock={clock} onChange={data.updateHabits} />
      </div>
      <MilestonePath goals={goals} logs={logs} />
      <WeeklyMeasure goals={goals} logs={logs} today={clock.ymd} onSave={data.addLog} onDelete={data.removeLog} />

      {pending != null && (
        <MilestoneCelebration milestone={pending} isTarget={pending === goals.target_weight} onClose={closeCelebration} />
      )}
    </div>
  );
}
