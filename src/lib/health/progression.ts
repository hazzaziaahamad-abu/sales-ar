// حسابات التدرّج والتوقعات — دوال نقية (بدون قاعدة بيانات) عشان تنختبر بوقت وهمي.
import type { BodyLog, DailyHabits, HealthGoals, ScheduleBlock } from "./types";
import { daysBetween, addDays, toMin } from "./time";

/* ─── هدف المشي ─── */
export interface WalkTarget { week: number; minutes: number; steps: number; stage: 1 | 2 | 3 }

/** الأسبوع ١–٢: ٢٥ د/٦٠٠٠ · ٣–٤: ٣٥ د/٨٠٠٠ · ٥+: ٤٥ د/١٠٠٠٠ */
export function walkTarget(startDate: string, today: string): WalkTarget {
  const week = Math.max(0, Math.floor(daysBetween(startDate, today) / 7)) + 1;
  if (week <= 2) return { week, minutes: 25, steps: 6000, stage: 1 };
  if (week <= 4) return { week, minutes: 35, steps: 8000, stage: 2 };
  return { week, minutes: 45, steps: 10000, stage: 3 };
}

export const walkDone = (h: Pick<DailyHabits, "walk_minutes" | "steps">, t: WalkTarget) =>
  h.walk_minutes >= t.minutes || h.steps >= t.steps;

/* ─── موعد النوم ─── */
/** دقائق «ليلية»: أي وقت قبل الظهر يُعتبر بعد منتصف الليل (00:00 ← 1440). */
const nightMin = (t: string) => { const m = toMin(t); return m < 12 * 60 ? m + 1440 : m; };

export interface Bedtime {
  minutes: number;      // ليلي (قد يتجاوز 1440)
  hhmm: string;
  atTarget: boolean;
  nextStepIn: number;   // أيام حتى التقديم القادم (0 لو وصل)
  daysToTarget: number;
}

/** يتقدّم ١٥ دقيقة كل ٣ أيام من sleep_current حتى sleep_target. */
export function bedtimeTonight(g: Pick<HealthGoals, "start_date" | "sleep_current" | "sleep_target">, today: string): Bedtime {
  const from = nightMin(g.sleep_current);
  const to = nightMin(g.sleep_target);
  const days = Math.max(0, daysBetween(g.start_date, today));
  const steps = Math.floor(days / 3);
  const minutes = Math.max(to, from - steps * 15);
  const totalSteps = Math.max(0, Math.ceil((from - to) / 15));
  const atTarget = minutes <= to;
  const hh = ((minutes % 1440) + 1440) % 1440;
  return {
    minutes,
    hhmm: `${String(Math.floor(hh / 60)).padStart(2, "0")}:${String(hh % 60).padStart(2, "0")}`,
    atTarget,
    nextStepIn: atTarget ? 0 : 3 - (days % 3),
    daysToTarget: Math.max(0, totalSteps * 3 - days),
  };
}

/* ─── الجدول اليومي ─── */
export interface TimelineItem extends ScheduleBlock { startMin: number; endMin: number; point: boolean }

/** بلوكات اليوم مرتّبة، مع نهاية فعلية للأحداث النقطية (= بداية البلوك التالي). */
export function dayTimeline(blocks: ScheduleBlock[], weekday: number): TimelineItem[] {
  const day = blocks.filter((b) => b.weekday === weekday).sort((a, b) => toMin(a.start_time) - toMin(b.start_time));
  return day.map((b, i) => {
    const startMin = toMin(b.start_time);
    const next = day[i + 1];
    const endMin = b.end_time ? toMin(b.end_time) || 1440 : next ? toMin(next.start_time) : 1440;
    return { ...b, startMin, endMin: Math.max(endMin, startMin), point: !b.end_time };
  });
}

/** البلوك الحالي. قبل أول بلوك = نوم من الليلة السابقة (null + sleeping=true). */
export function currentBlock(items: TimelineItem[], minutes: number): { current: TimelineItem | null; next: TimelineItem | null; sleeping: boolean } {
  const current = [...items].reverse().find((b) => minutes >= b.startMin && minutes < b.endMin) ?? null;
  const next = items.find((b) => b.startMin > minutes) ?? null;
  const sleeping = !current && !!items.length && minutes < items[0].startMin;
  return { current, next, sleeping };
}

/** هل الوقت داخل بلوك محمي (وقت الأسرة)؟ — يُستخدم لأوقات الصمت في المرحلة ٣. */
export function inProtectedBlock(blocks: ScheduleBlock[], weekday: number, minutes: number): ScheduleBlock | null {
  return dayTimeline(blocks, weekday).find((b) => b.protected && minutes >= b.startMin && minutes < b.endMin) ?? null;
}

/* ─── الوزن ─── */
export const sortLogs = (logs: BodyLog[]) => [...logs].sort((a, b) => a.date.localeCompare(b.date));

export interface WeightForecast {
  current: number;
  remaining: number;          // كجم متبقية للهدف (0 لو وصل)
  ratePerWeek: number | null; // نزول/أسبوع (موجب = نزول)
  eta: string | null;         // التاريخ المتوقع
  basisDays: number;
}

/** المتوقع من متوسط النزول آخر ٤ أسابيع (أو من أول قياس لو التاريخ أقصر). */
export function weightForecast(logs: BodyLog[], startWeight: number, target: number): WeightForecast {
  const s = sortLogs(logs);
  const last = s[s.length - 1];
  const current = last ? last.weight : startWeight;
  const remaining = Math.max(0, +(current - target).toFixed(1));
  if (!last || s.length < 2) return { current, remaining, ratePerWeek: null, eta: null, basisDays: 0 };
  const cutoff = addDays(last.date, -28);
  const base = [...s].reverse().find((l) => l.date <= cutoff) ?? s[0];
  const basisDays = daysBetween(base.date, last.date);
  if (basisDays < 7) return { current, remaining, ratePerWeek: null, eta: null, basisDays };
  const ratePerWeek = +(((base.weight - last.weight) / basisDays) * 7).toFixed(2);
  const eta = remaining === 0 ? last.date
    : ratePerWeek > 0.05 ? addDays(last.date, Math.ceil((remaining / ratePerWeek) * 7)) : null;
  return { current, remaining, ratePerWeek, eta, basisDays };
}

/** عدد الأسابيع المتتالية (الأخيرة) اللي كان النزول فيها أسرع من الحد. */
export function fastLossStreak(logs: BodyLog[], limitPerWeek = 1): number {
  const s = sortLogs(logs);
  let n = 0;
  for (let i = s.length - 1; i > 0; i--) {
    const days = daysBetween(s[i - 1].date, s[i].date);
    if (days <= 0) continue;
    const rate = ((s[i - 1].weight - s[i].weight) / days) * 7;
    if (rate > limitPerWeek) n++; else break;
  }
  return n;
}
/** ننبّه لو تكرر ٣ أسابيع متتالية أو أكثر. */
export const FAST_LOSS_WEEKS = 3;

/** المراحل اللي تحققت بأقل وزن مسجّل. */
export function reachedMilestones(logs: BodyLog[], milestones: number[]): number[] {
  if (!logs.length) return [];
  const min = Math.min(...logs.map((l) => l.weight));
  return milestones.filter((m) => min <= m);
}

/* ─── نسبة الالتزام ─── */
export interface HabitScore { done: number; total: number; pct: number; items: Record<string, boolean> }

/** المشي، الماء، الوجبات، الأسرة، النوم — وقت الأسرة يُحسب إنجاز مثل المشي. */
export function habitScore(h: DailyHabits, walk: WalkTarget, waterGoal: number): HabitScore {
  const items = {
    walk: walkDone(h, walk),
    water: h.water_cups >= waterGoal,
    meals: h.meals_ok,
    family: h.family_done,
    sleep: h.slept_on_time,
  };
  const done = Object.values(items).filter(Boolean).length;
  const total = Object.keys(items).length;
  return { done, total, pct: Math.round((done / total) * 100), items };
}
