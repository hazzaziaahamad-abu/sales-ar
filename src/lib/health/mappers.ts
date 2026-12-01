// تحويل صفوف Supabase ← أنواع القسم (مشترك بين المتصفح والخادم).
import { DEFAULT_GOALS } from "./defaults";
import type { HealthGoals, ScheduleBlock } from "./types";

export const BLOCK_COLS = "id, weekday, start_time, end_time, type, title, protected";
export const HABIT_COLS = "date, walk_minutes, steps, water_cups, meals_ok, family_done, slept_on_time";
export const TASK_COLS = "id, title, quick, parent_id, planned_for, done_at, postpone_count, created_at";
export const LOG_COLS = "id, task_id, reason, postponed_at, postponed_to, split_into";

const hm = (t: string | null) => (t ? t.slice(0, 5) : null);
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n)) : []);

export function rowToGoals(r: Record<string, unknown>): HealthGoals {
  return {
    user_id: String(r.user_id),
    start_weight: Number(r.start_weight),
    target_weight: Number(r.target_weight),
    milestones: nums(r.milestones).sort((a, b) => b - a),
    celebrated_milestones: nums(r.celebrated_milestones),
    start_date: String(r.start_date),
    exercise: String(r.exercise ?? DEFAULT_GOALS.exercise),
    sleep_current: hm(r.sleep_current as string)!,
    sleep_target: hm(r.sleep_target as string)!,
    wake_time: hm(r.wake_time as string)!,
    water_goal: Number(r.water_goal),
    last_meal_time: hm(r.last_meal_time as string)!,
    focus_minutes: Number(r.focus_minutes),
    whatsapp_phone: (r.whatsapp_phone as string | null) ?? null,
  };
}

export const rowToBlock = (r: Record<string, unknown>): ScheduleBlock => ({
  id: String(r.id),
  weekday: Number(r.weekday),
  start_time: hm(r.start_time as string)!,
  end_time: hm(r.end_time as string | null),
  type: r.type as ScheduleBlock["type"],
  title: String(r.title),
  protected: !!r.protected,
});

