// المراجعة الأسبوعية — دوال نقية. الأسبوع = السبت ← الجمعة (ينتهي بيوم القياس والمراجعة).
import type { BodyLog, DailyHabits, DailyPriority, FocusSessionRow, HealthGoals, PersonalTask, PostponeReason, ProcrastinationEntry } from "./types";
import { POSTPONE_REASONS, dailyCompliance, dayDiscipline, doneBy, type Compliance } from "./discipline";
import { emptyHabits } from "./defaults";
import { sortLogs } from "./progression";
import { addDays, riyadhClock, weekdayOf } from "./time";

/** الجمعة اللي ينتهي فيها أسبوع هذا اليوم. */
export const weekEndOf = (ymd: string) => addDays(ymd, (5 - weekdayOf(ymd) + 7) % 7);
export const weekDays = (end: string) => Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));

export interface WeekInput {
  goals: Pick<HealthGoals, "start_date" | "water_goal" | "start_weight">;
  habits: Record<string, DailyHabits>;
  priorities: DailyPriority[];
  tasks: PersonalTask[];
  logs: ProcrastinationEntry[];
  focus: FocusSessionRow[];
  bodyLogs: BodyLog[];
}

export interface DayStat { date: string; future: boolean; compliance: Compliance; disciplined: boolean; focusMin: number; sessions: number }

export interface WeekStats {
  end: string;
  days: DayStat[];
  compliancePct: number | null;       // متوسط الأيام اللي مرّت
  disciplinedDays: number;
  elapsedDays: number;
  focusMin: number;
  sessions: number;
  reasons: { reason: PostponeReason; label: string; count: number }[];
  postponed: number;
  split: number;
  weightStart: number | null;          // آخر قياس قبل الأسبوع
  weightEnd: number | null;            // آخر قياس داخل الأسبوع
  weightChange: number | null;
  topDone: number;                      // أيام انجزت فيها أهم مهمة
}

export function weekStats(input: WeekInput, end: string, today: string): WeekStats {
  const days = weekDays(end);
  const byId = new Map(input.tasks.map((t) => [t.id, t]));
  const topDone = (d: string) => {
    const p = input.priorities.find((x) => x.date === d && x.rank === 1);
    const t = p ? byId.get(p.task_id) : undefined;
    return !!t && doneBy(t, d);
  };
  const focusByDay = new Map<string, { min: number; n: number }>();
  for (const f of input.focus) {
    const d = riyadhClock(new Date(f.started_at)).ymd;
    const cur = focusByDay.get(d) ?? { min: 0, n: 0 };
    focusByDay.set(d, { min: cur.min + (f.actual_minutes ?? 0), n: cur.n + 1 });
  }
  const stats: DayStat[] = days.map((d) => ({
    date: d,
    future: d > today,
    compliance: dailyCompliance(d, input.goals, input.habits[d] ?? emptyHabits(d), topDone(d)),
    disciplined: dayDiscipline(d, input.goals, input.habits, input.priorities, byId).disciplined,
    focusMin: focusByDay.get(d)?.min ?? 0,
    sessions: focusByDay.get(d)?.n ?? 0,
  }));
  const past = stats.filter((s) => !s.future);

  const counts = new Map<PostponeReason, number>();
  let postponed = 0, split = 0;
  for (const l of input.logs) {
    const d = riyadhClock(new Date(l.postponed_at)).ymd;
    if (d < days[0] || d > end) continue;
    counts.set(l.reason, (counts.get(l.reason) ?? 0) + 1);
    if (l.split_into?.length) split++; else postponed++;
  }

  const logs = sortLogs(input.bodyLogs);
  const inWeek = logs.filter((l) => l.date >= days[0] && l.date <= end);
  const before = logs.filter((l) => l.date < days[0]);
  const weightEnd = inWeek.length ? inWeek[inWeek.length - 1].weight : null;
  const weightStart = before.length ? before[before.length - 1].weight : (inWeek.length > 1 ? inWeek[0].weight : (weightEnd != null ? input.goals.start_weight : null));

  return {
    end,
    days: stats,
    compliancePct: past.length ? Math.round(past.reduce((a, s) => a + s.compliance.pct, 0) / past.length) : null,
    disciplinedDays: past.filter((s) => s.disciplined).length,
    elapsedDays: past.length,
    focusMin: stats.reduce((a, s) => a + s.focusMin, 0),
    sessions: stats.reduce((a, s) => a + s.sessions, 0),
    reasons: (Object.keys(POSTPONE_REASONS) as PostponeReason[])
      .map((r) => ({ reason: r, label: POSTPONE_REASONS[r].label, count: counts.get(r) ?? 0 }))
      .sort((a, b) => b.count - a.count),
    postponed, split,
    weightStart, weightEnd,
    weightChange: weightStart != null && weightEnd != null ? +(weightEnd - weightStart).toFixed(1) : null,
    topDone: past.filter((s) => s.compliance.items.find((i) => i.key === "top")?.ok).length,
  };
}

/** خطوة اللون التسلسلي (٠–٤) لنسبة التزام — للخريطة الحرارية. */
export const heatStep = (pct: number) => (pct >= 85 ? 4 : pct >= 65 ? 3 : pct >= 45 ? 2 : pct >= 20 ? 1 : 0);
