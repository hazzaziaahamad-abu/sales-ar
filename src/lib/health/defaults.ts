// القيم الافتراضية — نفس بذرة الـ migration (20261201_health_discipline.sql).
import type { BlockType, DailyHabits, ScheduleBlock } from "./types";

export const DEFAULT_GOALS = {
  start_weight: 100,
  target_weight: 85,
  milestones: [95, 90, 85],
  celebrated_milestones: [] as number[],
  start_date: "2026-12-01",
  exercise: "مشي",
  sleep_current: "00:00",
  sleep_target: "22:00",
  wake_time: "05:45",
  water_goal: 8,
  last_meal_time: "20:00",
  focus_minutes: 25,
  whatsapp_phone: null as string | null,
};

type Seed = Omit<ScheduleBlock, "id" | "weekday">;
const b = (start_time: string, end_time: string | null, type: BlockType, title: string, prot = false): Seed =>
  ({ start_time, end_time, type, title, protected: prot });

/** الأحد، الأربعاء، الخميس. */
export const REGULAR_DAYS = [0, 3, 4];
/** الاثنين والثلاثاء: وقت أسرة أطول + مهمة واحدة. */
export const SHORT_DAYS = [1, 2];
/** الجمعة: إجازة — يوم الأسرة، والصحة فيه مشي + أكل صحي. */
export const FAMILY_DAYS = [5];
/** السبت: يوم البزنس (MENU) أغلبه. */
export const BUSINESS_DAYS = [6];

/** وصف نوع اليوم في رأس الجدول. */
export function dayKindLabel(weekday: number): string {
  if (SHORT_DAYS.includes(weekday)) return "يوم مختصر: وقت أسرة أطول + أهم مهمة واحدة فقط";
  if (FAMILY_DAYS.includes(weekday)) return "يوم الأسرة: إجازة من الشغل — مشي وأكل صحي";
  if (BUSINESS_DAYS.includes(weekday)) return "يوم البزنس: أغلبه شغل MENU";
  return "اليوم العادي";
}

export const REGULAR_SCHEDULE: Seed[] = [
  b("05:45", null, "planning", "خطة اليوم"),
  b("07:00", "15:30", "job", "الدوام"),
  b("16:00", "16:45", "health", "مشي"),
  b("16:45", "17:30", "work", "شغل MENU"),
  b("17:30", "18:30", "family", "وقت الأسرة", true),
  b("18:30", "21:30", "work", "شغل MENU — بلوكات تركيز"),
  b("21:30", "22:00", "review", "تسليم للفريق + مراجعة مسائية + تهدئة"),
  b("22:00", null, "sleep", "نوم"),
];

export const SHORT_SCHEDULE: Seed[] = [
  b("05:45", null, "planning", "خطة اليوم"),
  b("07:00", "15:30", "job", "الدوام"),
  b("16:00", "16:45", "health", "مشي"),
  b("16:45", "17:30", "work", "شغل MENU"),
  b("17:30", "20:30", "family", "وقت الأسرة", true),
  b("20:30", "21:30", "work", "أهم مهمة واحدة فقط"),
  b("21:30", "22:00", "review", "مراجعة + تهدئة"),
  b("22:00", null, "sleep", "نوم"),
];

export const FAMILY_SCHEDULE: Seed[] = [
  b("05:45", null, "planning", "خطة اليوم + قياس الوزن الأسبوعي"),
  b("07:00", "07:45", "health", "مشي صباحي"),
  b("08:00", "21:30", "family", "يوم الأسرة — أكل صحي بدون شغل", true),
  b("21:30", "22:00", "review", "مراجعة + تهدئة"),
  b("22:00", null, "sleep", "نوم"),
];

export const BUSINESS_SCHEDULE: Seed[] = [
  b("05:45", null, "planning", "خطة اليوم"),
  b("07:00", "12:00", "work", "MENU — بلوكات تركيز عميق"),
  b("12:00", "13:00", "other", "غداء واستراحة"),
  b("13:00", "16:00", "work", "MENU — اجتماعات ومتابعات"),
  b("16:00", "16:45", "health", "مشي"),
  b("16:45", "17:30", "work", "شغل MENU"),
  b("17:30", "18:30", "family", "وقت الأسرة", true),
  b("18:30", "21:30", "work", "MENU — خطة الأسبوع وبلوكات تركيز"),
  b("21:30", "22:00", "review", "مراجعة أسبوعية + تهدئة"),
  b("22:00", null, "sleep", "نوم"),
];

export function defaultScheduleRows(): Omit<ScheduleBlock, "id">[] {
  const rows = (days: number[], seed: Seed[]) => days.flatMap((weekday) => seed.map((s) => ({ ...s, weekday })));
  return [
    ...rows(REGULAR_DAYS, REGULAR_SCHEDULE),
    ...rows(SHORT_DAYS, SHORT_SCHEDULE),
    ...rows(FAMILY_DAYS, FAMILY_SCHEDULE),
    ...rows(BUSINESS_DAYS, BUSINESS_SCHEDULE),
  ];
}

export const emptyHabits = (date: string): DailyHabits => ({
  date, walk_minutes: 0, steps: 0, water_cups: 0, meals_ok: false, family_done: false, slept_on_time: false,
});

export const BLOCK_TYPE_LABEL: Record<BlockType, string> = {
  planning: "تخطيط", job: "الدوام", health: "صحة", work: "شغل", family: "أسرة", review: "مراجعة", sleep: "نوم", other: "أخرى",
};
