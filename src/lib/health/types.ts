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
