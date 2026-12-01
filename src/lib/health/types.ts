// «صحتي وانضباطي» — الأنواع المشتركة.

export type BlockType = "planning" | "job" | "health" | "work" | "family" | "review" | "sleep" | "other";

export interface HealthGoals {
  user_id: string;
  start_weight: number;
  target_weight: number;
  milestones: number[];
  celebrated_milestones: number[];
  start_date: string; // YYYY-MM-DD
  exercise: string;
  sleep_current: string; // HH:MM
  sleep_target: string;
  wake_time: string;
  water_goal: number;
  last_meal_time: string;
  focus_minutes: number;
  whatsapp_phone: string | null;
}

export interface ScheduleBlock {
  id: string;
  weekday: number; // 0=الأحد … 6=السبت
  start_time: string; // HH:MM
  end_time: string | null; // null = حدث نقطي
  type: BlockType;
  title: string;
  protected: boolean;
}

export interface DailyHabits {
  date: string;
  walk_minutes: number;
  steps: number;
  water_cups: number;
  meals_ok: boolean;
  family_done: boolean;
  slept_on_time: boolean;
}

export interface BodyLog {
  id: string;
  date: string;
  weight: number;
  waist: number | null;
}

/* ─── المرحلة ٢: الانضباط ─── */
export type PostponeReason = "big" | "vague" | "boring" | "anxious" | "not_now";

export interface PersonalTask {
  id: string;
  title: string;
  quick: boolean;
  parent_id: string | null;
  planned_for: string | null;
  done_at: string | null;
  postpone_count: number;
  created_at: string;
}

export interface DailyPriority { date: string; rank: number; task_id: string }

export interface FocusSessionRow {
  id: string;
  task_id: string | null;
  started_at: string;
  ended_at: string | null;
  planned_minutes: number;
  actual_minutes: number | null;
  completed: boolean;
}

export interface ProcrastinationEntry {
  id: string;
  task_id: string;
  reason: PostponeReason;
  postponed_at: string;
  postponed_to: string | null;
  split_into: string[] | null;
}

export interface DailyReview {
  date: string;
  done_text: string;
  postponed_text: string;
  why: string;
  tomorrow_top: string;
}
