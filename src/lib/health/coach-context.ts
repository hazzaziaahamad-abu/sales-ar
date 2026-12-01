// ملخص نصي لبيانات القسم — سياق «المدرب» (AI). بيانات القسم فقط.
import type { CoachState } from "./coach-plan";
import { weeklySummary } from "./coach-plan";
import { bedtimeTonight, dayTimeline, walkTarget, weightForecast } from "./progression";
import { dayKindLabel, emptyHabits } from "./defaults";
import { POSTPONE_REASONS, dailyCompliance, doneBy, openForDay } from "./discipline";
import { WEEKDAY_NAMES, fmtClock, riyadhClock } from "./time";

export function coachContext(s: CoachState, now: Date): string {
  const c = riyadhClock(now);
  const g = s.goals;
  const h = s.habits[c.ymd] ?? emptyHabits(c.ymd);
  const walk = walkTarget(g.start_date, c.ymd);
  const bed = bedtimeTonight(g, c.ymd);
  const f = weightForecast(s.bodyLogs, g.start_weight, g.target_weight);
  const byId = new Map(s.tasks.map((t) => [t.id, t]));
  const prios = s.priorities.filter((p) => p.date === c.ymd).sort((a, b) => a.rank - b.rank)
    .map((p) => { const t = byId.get(p.task_id); return t ? `${p.rank}. ${t.title}${doneBy(t, c.ymd) ? " ✓" : ""}` : null; }).filter(Boolean);
  const top = s.priorities.find((p) => p.date === c.ymd && p.rank === 1);
  const comp = dailyCompliance(c.ymd, g, h, !!top && !!byId.get(top.task_id) && doneBy(byId.get(top.task_id)!, c.ymd));
  const open = openForDay(s.tasks, c.ymd).filter((t) => !t.parent_id);
  const w = weeklySummary(s, c.ymd);
  const recentLogs = s.logs.slice(-5).map((l) => `- ${byId.get(l.task_id)?.title ?? "مهمة"}: ${POSTPONE_REASONS[l.reason].label}`);
  return [
    `الوقت: ${WEEKDAY_NAMES[c.weekday]} ${c.ymd} ${fmtClock(c.minutes)} (الرياض) — ${dayKindLabel(c.weekday)}`,
    `جدول اليوم: ${dayTimeline(s.blocks, c.weekday).map((b) => `${fmtClock(b.startMin)} ${b.title}${b.protected ? " (محمي)" : ""}`).join(" · ")}`,
    `الأهداف: وزن البداية ${g.start_weight}، الهدف ${g.target_weight}، المراحل ${g.milestones.join("/")}. الرياضة: ${g.exercise}.`,
    `هدف المشي اليوم (أسبوع ${walk.week}): ${walk.minutes} د أو ${walk.steps} خطوة. المسجّل: ${h.walk_minutes} د / ${h.steps} خطوة.`,
    `الماء ${h.water_cups}/${g.water_goal}، الوجبات ${h.meals_ok ? "✓" : "✗"}، الأسرة ${h.family_done ? "✓" : "✗"}، نوم الليلة المستهدف ${fmtClock(bed.minutes)}.`,
    `الوزن الحالي ${f.current} — المتبقي ${f.remaining} كجم — متوسط النزول ${f.ratePerWeek ?? "غير كافٍ"} كجم/أسبوع.`,
    `أهم مهام اليوم: ${prios.length ? prios.join(" | ") : "ما تحددت"}.`,
    `مهام مفتوحة أخرى: ${open.filter((t) => !prios.some((p) => p?.includes(t.title))).slice(0, 8).map((t) => t.title + (t.postpone_count ? ` (أُجّلت ×${t.postpone_count})` : "")).join(" | ") || "لا شيء"}.`,
    `الالتزام اليوم ${comp.pct}٪. آخر ٧ أيام: ${w.compliancePct}٪، أيام منضبطة ${w.disciplinedDays}/٧، streak ${w.streak}.`,
    recentLogs.length ? `آخر التأجيلات:\n${recentLogs.join("\n")}` : "ما فيه تأجيلات مؤخراً.",
  ].join("\n");
}
