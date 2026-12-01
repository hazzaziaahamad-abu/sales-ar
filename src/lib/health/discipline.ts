// منطق «الانضباط» — دوال نقية تنختبر بوقت وهمي.
import type { DailyHabits, DailyPriority, HealthGoals, PersonalTask, PostponeReason } from "./types";
import { walkDone, walkTarget } from "./progression";
import { SHORT_DAYS, emptyHabits } from "./defaults";
import { addDays, riyadhClock, weekdayOf } from "./time";

export const POSTPONE_REASONS: Record<PostponeReason, { label: string; split: boolean; hint: string }> = {
  big: { label: "كبيرة", split: true, hint: "قطّعها لقطع صغيرة — كل قطعة ≤ ٢٥ دقيقة" },
  vague: { label: "غامضة", split: true, hint: "اكتب أول خطوة واضحة — وش أول شي تسويه بالضبط؟" },
  boring: { label: "مملة", split: false, hint: "شغّل ٢٥ دقيقة بس، وبعدها قرر" },
  anxious: { label: "متوتر منها", split: false, hint: "ابدأ بأصغر جزء — ٥ دقائق تكفي تكسر الحاجز" },
  not_now: { label: "مو وقتها", split: false, hint: "حدد لها يوم واضح" },
};

/** عدد خانات «أهم ٣»: الاثنين والثلاثاء مهمة وحدة فقط. */
export const prioritySlots = (weekday: number) => (SHORT_DAYS.includes(weekday) ? 1 : 3);

/** تاريخ الإنجاز بتوقيت الرياض. */
export const doneDay = (t: Pick<PersonalTask, "done_at">) => (t.done_at ? riyadhClock(new Date(t.done_at)).ymd : null);

/** منجزة في هذا اليوم أو قبله. */
export const doneBy = (t: Pick<PersonalTask, "done_at">, ymd: string) => { const d = doneDay(t); return !!d && d <= ymd; };

/** مهام اليوم المفتوحة: المخطط لها اليوم أو قبله (المتأخرة تُرحَّل تلقائياً). */
export function openForDay(tasks: PersonalTask[], ymd: string): PersonalTask[] {
  return tasks.filter((t) => !t.done_at && t.planned_for != null && t.planned_for <= ymd);
}

/** أهم مهمة (rank 1) لليوم. */
export const topTaskOf = (prios: DailyPriority[], ymd: string) => prios.find((p) => p.date === ymd && p.rank === 1) ?? null;

export interface DayDiscipline { date: string; top: boolean; walk: boolean; sleep: boolean; disciplined: boolean; hasTop: boolean }

/** يوم منضبط = أهم مهمة منجزة + المشي + النوم في الموعد. */
export function dayDiscipline(ymd: string, goals: Pick<HealthGoals, "start_date">, habits: Record<string, DailyHabits>,
  prios: DailyPriority[], tasksById: Map<string, PersonalTask>): DayDiscipline {
  const h = habits[ymd] ?? emptyHabits(ymd);
  const p = topTaskOf(prios, ymd);
  const task = p ? tasksById.get(p.task_id) : undefined;
  const top = !!task && doneBy(task, ymd);
  const walk = walkDone(h, walkTarget(goals.start_date, ymd));
  const sleep = h.slept_on_time;
  return { date: ymd, top, walk, sleep, hasTop: !!p, disciplined: top && walk && sleep };
}

/**
 * الـ streak: أيام منضبطة متتالية تنتهي أمس — واليوم يُضاف لو اكتمل
 * (اليوم ما يكسر السلسلة قبل ما يخلص).
 */
export function disciplineStreak(today: string, check: (ymd: string) => boolean, maxDays = 365): number {
  let n = check(today) ? 1 : 0;
  for (let d = addDays(today, -1), i = 0; i < maxDays && check(d); d = addDays(d, -1), i++) n++;
  return n;
}

export interface Compliance { done: number; total: number; pct: number; items: { key: string; label: string; ok: boolean }[] }

/** نسبة الالتزام اليومية — وقت الأسرة يُحسب إنجاز مثل المشي. */
export function dailyCompliance(ymd: string, goals: Pick<HealthGoals, "start_date" | "water_goal">, h: DailyHabits, topDone: boolean): Compliance {
  const items = [
    { key: "top", label: "أهم مهمة", ok: topDone },
    { key: "walk", label: "المشي", ok: walkDone(h, walkTarget(goals.start_date, ymd)) },
    { key: "family", label: "وقت الأسرة", ok: h.family_done },
    { key: "sleep", label: "النوم", ok: h.slept_on_time },
    { key: "water", label: "الماء", ok: h.water_cups >= goals.water_goal },
    { key: "meals", label: "الوجبات", ok: h.meals_ok },
  ];
  const done = items.filter((i) => i.ok).length;
  return { done, total: items.length, pct: Math.round((done / items.length) * 100), items };
}

/** خيارات «لمتى؟» عند التأجيل. */
export function postponeTargets(today: string) {
  return [
    { label: "بكرة", date: addDays(today, 1) },
    { label: "بعد بكرة", date: addDays(today, 2) },
    { label: "الأسبوع الجاي", date: addDays(today, 7) },
  ];
}

export const isShortDay = (ymd: string) => SHORT_DAYS.includes(weekdayOf(ymd));
