// «المدرب» — متى يرسل وماذا يقول. دوال نقية (القوالب ثابتة، بدون AI) عشان تنختبر بوقت وهمي.
// الشخصية: مباشر، صريح، مختصر — بدون مجاملة ولا نصائح طبية.
import type { BodyLog, DailyHabits, DailyPriority, HealthGoals, PersonalTask, ProcrastinationEntry, ScheduleBlock } from "./types";
import { bedtimeTonight, dayTimeline, sortLogs, walkDone, walkTarget } from "./progression";
import { POSTPONE_REASONS, dailyCompliance, dayDiscipline, disciplineStreak, doneBy, prioritySlots } from "./discipline";
import { emptyHabits } from "./defaults";
import { addDays, fmtClock, riyadhClock, toMin, weekdayOf } from "./time";
import { riyadhDate } from "./quiet";

const num = (n: number, d = 1) => n.toLocaleString("ar-SA", { maximumFractionDigits: d });

export interface CoachState {
  goals: HealthGoals;
  blocks: ScheduleBlock[];
  habits: Record<string, DailyHabits>;   // آخر ~٦٠ يوم
  priorities: DailyPriority[];
  tasks: PersonalTask[];                 // المفتوحة + المنجزة مؤخراً
  logs: ProcrastinationEntry[];          // آخر ~٦٠ يوم
  bodyLogs: BodyLog[];
}

export interface PlannedMessage {
  kind: string;          // مفتاح منع التكرار (مع day)
  day: string;           // اليوم اللي تخصه الرسالة
  type: "scheduled" | "behavior";
  title: string;
  content: string;
  url: string;           // مسار داخل التطبيق
  dueAt: Date;
  expiresAt: Date;
}

const PATH = "/health-discipline";

export function walkBlockOf(blocks: ScheduleBlock[], weekday: number) {
  return dayTimeline(blocks, weekday).find((b) => b.type === "health") ?? null;
}

function topTasks(s: CoachState, ymd: string): PersonalTask[] {
  const byId = new Map(s.tasks.map((t) => [t.id, t]));
  return s.priorities.filter((p) => p.date === ymd && p.rank <= prioritySlots(weekdayOf(ymd)))
    .sort((a, b) => a.rank - b.rank).map((p) => byId.get(p.task_id)).filter((t): t is PersonalTask => !!t);
}

/* ─── القوالب ─── */

export function morningText(s: CoachState, ymd: string): { title: string; content: string } {
  const wd = weekdayOf(ymd);
  const slots = prioritySlots(wd);
  const tops = topTasks(s, ymd);
  const walk = walkTarget(s.goals.start_date, ymd);
  const wb = walkBlockOf(s.blocks, wd);
  const bed = bedtimeTonight(s.goals, ymd);
  const lines: string[] = [];
  if (tops.length) {
    lines.push(slots === 1 ? "مهمة اليوم الوحيدة:" : "أهم ٣ اليوم:");
    tops.forEach((t, i) => lines.push(`${num(i + 1)}. ${t.title}${i === 0 && slots > 1 ? " ← ابدأ فيها" : ""}`));
  } else {
    lines.push(slots === 1 ? "ما حددت مهمة اليوم. حددها الحين — وحدة بس." : "ما حددت أهم ٣. حددها الحين، والأولى هي الأصعب.");
  }
  lines.push(`المشي: ${num(walk.minutes)} دقيقة أو ${num(walk.steps)} خطوة${wb ? ` (${fmtClock(wb.startMin)})` : ""}.`);
  lines.push(`نوم الليلة: ${fmtClock(bed.minutes)}.`);
  return { title: "خطة اليوم", content: lines.join("\n") };
}

export function walkSoonText(s: CoachState, ymd: string, startMin: number) {
  const w = walkTarget(s.goals.start_date, ymd);
  return { title: "المشي بعد ١٥ دقيقة", content: `${fmtClock(startMin)}: ${num(w.minutes)} دقيقة. جهّز حذاءك الحين.` };
}

export function windDownText(s: CoachState, ymd: string) {
  const bed = bedtimeTonight(s.goals, ymd);
  return { title: "تهدئة", content: `سكّر الشغل. المراجعة المسائية دقيقتين، وبعدها الجوال بعيد.\nنوم الليلة: ${fmtClock(bed.minutes)}.` };
}

export function walkMissingText(s: CoachState, ymd: string) {
  const w = walkTarget(s.goals.start_date, ymd);
  return { title: "المشي ما انسجّل", content: `ما سجلت مشي اليوم. ${num(w.minutes)} دقيقة — قبل وقت الأسرة لو تقدر، وسجّلها.` };
}

export function weighInText() {
  return { title: "قياس الجمعة", content: "سجّل وزنك الحين — قبل الأكل، بنفس الميزان." };
}

export function postponeTwiceText(t: PersonalTask) {
  return { title: "أجّلتها مرتين", content: `«${t.title}» — أجّلتها ${num(t.postpone_count)} مرات. وش السبب الحقيقي؟ لو كبيرة أو غامضة قطّعها لقطع ٢٥ دقيقة وابدأ بأول وحدة.` };
}

export interface WeeklySummary {
  weightChange: number | null; lastWeight: number | null; compliancePct: number; streak: number;
  topReason: string | null; disciplinedDays: number; days: number;
}

/** المراجعة الأسبوعية: آخر ٧ أيام تنتهي بـ ymd. */
export function weeklySummary(s: CoachState, ymd: string): WeeklySummary {
  const days = Array.from({ length: 7 }, (_, i) => addDays(ymd, -i));
  const byId = new Map(s.tasks.map((t) => [t.id, t]));
  const topDone = (d: string) => {
    const p = s.priorities.find((x) => x.date === d && x.rank === 1);
    const t = p ? byId.get(p.task_id) : undefined;
    return !!t && doneBy(t, d);
  };
  const comp = days.map((d) => dailyCompliance(d, s.goals, s.habits[d] ?? emptyHabits(d), topDone(d)).pct);
  const check = (d: string) => dayDiscipline(d, s.goals, s.habits, s.priorities, byId).disciplined;
  const logs = sortLogs(s.bodyLogs);
  const inWeek = logs.filter((l) => l.date > days[6] && l.date <= ymd);
  const before = logs.filter((l) => l.date <= days[6]);
  const last = inWeek[inWeek.length - 1] ?? null;
  const prev = before[before.length - 1] ?? null;
  const reasons = new Map<string, number>();
  for (const l of s.logs) {
    const d = riyadhClock(new Date(l.postponed_at)).ymd;
    if (d > days[6] && d <= ymd) reasons.set(l.reason, (reasons.get(l.reason) ?? 0) + 1);
  }
  const top = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    weightChange: last && prev ? +(last.weight - prev.weight).toFixed(1) : null,
    lastWeight: last?.weight ?? logs[logs.length - 1]?.weight ?? null,
    compliancePct: Math.round(comp.reduce((a, b) => a + b, 0) / comp.length),
    streak: disciplineStreak(ymd, check, 59),
    topReason: top ? POSTPONE_REASONS[top[0] as keyof typeof POSTPONE_REASONS].label : null,
    disciplinedDays: days.filter(check).length,
    days: 7,
  };
}

export function weeklyText(w: WeeklySummary) {
  const lines = [
    w.weightChange == null ? "الوزن: ما فيه قياسين للمقارنة — سجّل الجمعة." : `الوزن: ${w.weightChange > 0 ? "+" : ""}${num(w.weightChange)} كجم (الحين ${num(w.lastWeight!)}).`,
    `الالتزام: ${num(w.compliancePct, 0)}٪ — ${num(w.disciplinedDays, 0)} من ٧ أيام منضبطة.`,
    `الـ streak: ${num(w.streak, 0)} يوم.`,
    w.topReason ? `أكثر سبب للتأجيل: ${w.topReason}.` : "ما سجلت تأجيل هالأسبوع.",
  ];
  return { title: "المراجعة الأسبوعية", content: lines.join("\n") };
}

/* ─── الجدولة ─── */

/**
 * كل الرسائل المستحقة حتى `now` لليوم الحالي (ولأمس للي ممكن تتأجل).
 * منع التكرار مسؤولية المستدعي (kind + day في coach_messages).
 */
export function dueMessages(s: CoachState, now: Date): PlannedMessage[] {
  const c = riyadhClock(now);
  const out: PlannedMessage[] = [];
  const at = (ymd: string, min: number) => riyadhDate(ymd, min);
  const push = (m: Omit<PlannedMessage, "url"> & { url?: string }) => { if (m.dueAt <= now && now < m.expiresAt) out.push({ url: PATH, ...m }); };
  const wake = toMin(s.goals.wake_time);

  for (const ymd of [addDays(c.ymd, -1), c.ymd]) {
    const wd = weekdayOf(ymd);
    const h = s.habits[ymd] ?? emptyHabits(ymd);

    // ٠٥:٤٥ خطة اليوم — تنفع لين الظهر
    push({ kind: "morning", day: ymd, type: "scheduled", ...morningText(s, ymd), dueAt: at(ymd, wake), expiresAt: at(ymd, 12 * 60) });

    // قبل المشي بـ١٥ د (من الجدول نفسه — الجمعة صباحاً)
    const wb = walkBlockOf(s.blocks, wd);
    if (wb && !walkDone(h, walkTarget(s.goals.start_date, ymd))) {
      push({ kind: "walk_soon", day: ymd, type: "scheduled", ...walkSoonText(s, ymd, wb.startMin), dueAt: at(ymd, wb.startMin - 15), expiresAt: at(ymd, wb.startMin + 20) });
      // ما انسجّل المشي بعد نهاية البلوك بربع ساعة (١٧:٠٠) — تنبيه واحد
      push({ kind: "walk_missing", day: ymd, type: "behavior", ...walkMissingText(s, ymd), dueAt: at(ymd, wb.endMin + 15), expiresAt: at(ymd, wb.endMin + 15 + 120) });
    }

    // ٢١:١٥ تهدئة — قيمتها الليلة فقط
    push({ kind: "wind_down", day: ymd, type: "scheduled", ...windDownText(s, ymd), url: `${PATH}?tab=discipline#review`, dueAt: at(ymd, 21 * 60 + 15), expiresAt: at(ymd, 21 * 60 + 30) });

    if (wd === 5) {
      // الجمعة صباحاً: الوزن (لو ما انسجّل)
      if (!s.bodyLogs.some((l) => l.date === ymd)) {
        push({ kind: "weigh_in", day: ymd, type: "scheduled", ...weighInText(), dueAt: at(ymd, wake + 15), expiresAt: at(ymd, 12 * 60) });
      }
      // الجمعة مساءً: المراجعة الأسبوعية — الجمعة كلها محمية، فتتأجل تلقائياً لصباح السبت
      push({ kind: "weekly_review", day: ymd, type: "scheduled", ...weeklyText(weeklySummary(s, ymd)), url: `${PATH}?tab=week`, dueAt: at(ymd, 21 * 60), expiresAt: at(addDays(ymd, 1), 14 * 60) });
    }
  }

  // تأجيل المهمة نفسها مرتين ← سؤال + اقتراح تقطيع (مرة وحدة لكل مهمة)
  for (const t of s.tasks) {
    if (t.done_at || t.postpone_count < 2) continue;
    const last = s.logs.filter((l) => l.task_id === t.id).sort((a, b) => b.postponed_at.localeCompare(a.postponed_at))[0];
    const dueAt = last ? new Date(last.postponed_at) : now;
    push({ kind: `postpone_twice:${t.id}`, day: riyadhClock(dueAt).ymd, type: "behavior", ...postponeTwiceText(t), url: `${PATH}?tab=discipline`, dueAt, expiresAt: new Date(dueAt.getTime() + 3 * 86_400_000) });
  }
  return out;
}

/** هل الوقت بعد موعد نوم الليلة (ومن قبل الاستيقاظ)؟ — لتذكير «نشاط بعد موعد النوم». */
export function pastBedtime(goals: HealthGoals, now: Date): { past: boolean; night: string } {
  const c = riyadhClock(now);
  const wake = toMin(goals.wake_time);
  // بعد منتصف الليل وقبل الاستيقاظ ← الليلة تخص أمس
  const night = c.minutes < wake ? addDays(c.ymd, -1) : c.ymd;
  const bed = bedtimeTonight(goals, night).minutes; // ليلي (قد يتجاوز ١٤٤٠)
  const nowNight = c.minutes < wake ? c.minutes + 1440 : c.minutes;
  return { past: nowNight >= bed && nowNight < wake + 1440, night };
}
