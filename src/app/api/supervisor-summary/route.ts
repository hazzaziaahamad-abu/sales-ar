// البند 11: GET /api/supervisor-summary?date=YYYY-MM-DD — نقطة بيانات واحدة لتقرير المشرف (قراءة فقط).
// المصادقة: جلسة مدير/مشرف أو توكن قراءة (lib/supervisor-auth). بدونها 401 بدون أي بيانات.
// الأرقام من نفس الدوال اللي تستخدمها الصفحات: fetchHuddleKpis (المتابعة اليومية) و sales-metrics (المبيعات).
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { authorizeSupervisor } from "@/lib/supervisor-auth";
import { loadSettings } from "@/lib/daily-tasks/server";
import { effectiveWorkDays, prevWorkday, riyadhDate, type DailyPlan } from "@/lib/daily-tasks/shared";
import { shiftFor } from "@/lib/shifts";
import {
  DEFAULT_KPI_TARGETS, KPI_DEFS, MEMBER_ROLES, fetchHuddleKpis, kpiStatus, lastNotesFor, memberOf, targetOf,
  type KpiKey, type KpiTargets,
} from "@/lib/huddle-kpis";
import { monthBounds } from "@/lib/sales-metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY_MS = 86400000;
const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const KPI_TARGETS_KEY = "huddle_menu_kpi_targets";
const OPEN_RENEWAL = ["مجدول", "مجدول تجديد", "جاري المتابعة", "انتظار الدفع", "تواصل وقت آخر", "متردد", "مافي تجاوب"];

export async function GET(req: NextRequest) {
  const auth = await authorizeSupervisor(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const orgId = auth.orgId;
  const ctx = { client: supabaseAdmin, orgId };

  const today = riyadhDate();
  const qd = req.nextUrl.searchParams.get("date");
  const date = isDay(qd) && qd <= today ? qd : today;
  const [monthStart, monthEnd] = monthBounds(date);

  const settings = await loadSettings(orgId);
  const orgDays = effectiveWorkDays(settings.workDays);
  const lastWorkdayOf = (name?: string | null) => {
    const custom = name && Object.keys(settings.shifts.byName).some((k) => memberOf(k) === memberOf(name));
    return prevWorkday(date, custom ? shiftFor(name, settings.shifts).days : orgDays);
  };
  const teamLastWorkday = prevWorkday(date, orgDays);
  // متابعات آخر أسبوع تكفي لآخر يوم عمل لكل موظف (حتى بعد إجازة)
  const fromDay = [teamLastWorkday, addDays(date, -7)].sort()[0];

  const startIso = (d: string) => new Date(`${d}T00:00:00+03:00`).toISOString();
  const nowMs = Date.now();
  const daysSince = (iso?: string | null) => (iso ? Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / DAY_MS)) : null);

  const [kpis, targetsRow, plansRes, waitingRes, negotiationRes, renewalsRes, tasksRes, managersRes] = await Promise.all([
    fetchHuddleKpis(date, fromDay, ctx),
    supabaseAdmin.from("sales_guide_settings").select("setting_value").eq("org_id", orgId).eq("setting_key", KPI_TARGETS_KEY).maybeSingle(),
    supabaseAdmin.from("rep_daily_plans").select("user_id, user_name, plan_date, priorities, started_at, finished_at, report, blocker_note, unfinished_reason")
      .eq("org_id", orgId).gte("plan_date", addDays(date, -14)).lte("plan_date", date),
    supabaseAdmin.from("deals").select("id, client_name, deal_value, assigned_rep_name, created_at, stage").eq("org_id", orgId).eq("stage", "انتظار الدفع").limit(300),
    supabaseAdmin.from("deals").select("id, client_name, deal_value, assigned_rep_name, created_at, stage").eq("org_id", orgId).eq("stage", "تفاوض").limit(500),
    supabaseAdmin.from("renewals").select("id, customer_name, plan_price, assigned_rep, renewal_date, status, created_at").eq("org_id", orgId)
      .in("status", OPEN_RENEWAL).gte("renewal_date", addDays(date, -60)).lte("renewal_date", addDays(date, 6)).limit(1000),
    supabaseAdmin.from("employee_tasks").select("id, title, assigned_to_name, due_date, priority, status, client_name").eq("org_id", orgId)
      .lt("due_date", date).not("status", "in", '("completed","cancelled")').order("due_date").limit(300),
    supabaseAdmin.from("user_profiles").select("name, is_super_admin, is_active, roles(name)").eq("org_id", orgId),
  ]);

  const targets: KpiTargets = { ...DEFAULT_KPI_TARGETS, ...((targetsRow.data?.setting_value as KpiTargets | null) ?? {}) };
  const tgt = (member: string, k: KpiKey) => targetOf(targets, member, k);

  // أيام بلا تواصل = منذ آخر ملاحظة تنحسب نشاطاً (نفس قاعدة المتابعة اليومية)، وإلا منذ الإنشاء
  const listIds = [
    ...(waitingRes.data ?? []).map((d) => d.id),
    ...(negotiationRes.data ?? []).map((d) => d.id),
    ...(renewalsRes.data ?? []).map((r) => r.id),
  ];
  const lastNotes = await lastNotesFor(listIds, ctx);
  const idle = (id: string, base: string) => daysSince(lastNotes.get(id)?.activityAt ?? base);

  const dealRow = (d: { id: string; client_name: string; deal_value: number; assigned_rep_name: string | null; created_at: string; stage: string }) => ({
    id: d.id, name: d.client_name, value: Number(d.deal_value) || 0, owner: d.assigned_rep_name, stage: d.stage,
    days_without_contact: idle(d.id, d.created_at),
  });
  const renewalRow = (r: { id: string; customer_name: string; plan_price: number; assigned_rep: string | null; renewal_date: string; status: string; created_at: string }) => ({
    id: r.id, name: r.customer_name, value: Number(r.plan_price) || 0, owner: r.assigned_rep, status: r.status, renewal_date: r.renewal_date,
    days_without_contact: idle(r.id, startIso(r.renewal_date) < new Date().toISOString() ? startIso(r.renewal_date) : r.created_at),
  });

  // الخطط: اليوم وآخر يوم عمل لكل موظف
  const plans = (plansRes.data ?? []) as (Pick<DailyPlan, "user_id" | "user_name" | "plan_date" | "priorities" | "started_at" | "finished_at" | "report" | "blocker_note" | "unfinished_reason">)[];
  const planOf = (member: string, day: string) => plans.find((p) => p.plan_date === day && memberOf(p.user_name) === member) ?? null;
  const prioritiesView = (p: ReturnType<typeof planOf>) => p ? (p.priorities ?? []).map((x) => ({
    title: x.title, done: typeof x.done === "boolean" ? x.done : null, reason: x.reason ?? null,
  })) : null;

  const employees = Object.entries(MEMBER_ROLES).map(([member, role]) => {
    const k = kpis.members[member];
    const v = k?.values;
    const lastWd = lastWorkdayOf(member);
    const monthly = (key: KpiKey) => {
      const value = v?.[key] ?? 0;
      const target = tgt(member, key);
      const s = kpiStatus(KPI_DEFS[key], value, target, kpis);
      return { value, target, need_today: s.needToday, on_track: s.ok };
    };
    const lastPlan = planOf(member, lastWd);
    const todayPlan = planOf(member, date);
    return {
      member,
      role: role.title,
      kpis: role.kpis,
      followups_last_workday: { date: lastWd, value: k?.followupsByDay[lastWd] ?? 0, target: tgt(member, "followups") },
      followups_today: { value: k?.followupsByDay[date] ?? 0, target: tgt(member, "followups") },
      closes_month: monthly("closes"),
      sales_month: monthly("closesValue"),
      renewals_paid_month: role.kpis.includes("renewalsPaid") ? monthly("renewalsPaid") : null,
      renewals_value_month: role.kpis.includes("renewalsValue") ? monthly("renewalsValue") : null,
      stale_advanced_deals: v?.staleDeals ?? 0,
      overdue_renewals: role.kpis.includes("overdueRenewals") ? v?.overdueRenewals ?? 0 : null,
      priorities_today: { started: !!todayPlan, items: prioritiesView(todayPlan) },
      priorities_last_workday: { date: lastWd, finished: !!lastPlan?.finished_at, items: prioritiesView(lastPlan) },
      report_last_workday: lastPlan?.report ? {
        queue_done: lastPlan.report.queue_done, queue_total: lastPlan.report.queue_total,
        priorities_done: lastPlan.report.priorities_done, priorities_total: lastPlan.report.priorities_total,
        paid_count: lastPlan.report.paid_count, paid_amount: lastPlan.report.paid_amount,
        unfinished_reason: lastPlan.unfinished_reason, blocker: lastPlan.blocker_note,
      } : null,
    };
  });

  const sum = (f: (e: (typeof employees)[number]) => number) => employees.reduce((s, e) => s + f(e), 0);
  const team = {
    month: date.slice(0, 7),
    followups_today: { value: sum((e) => e.followups_today.value), target: sum((e) => e.followups_today.target) },
    followups_last_workday: { date: teamLastWorkday, value: sum((e) => e.followups_last_workday.value), target: sum((e) => e.followups_last_workday.target) },
    closes: { value: sum((e) => e.closes_month.value), target: sum((e) => e.closes_month.target) },
    sales: { value: sum((e) => e.sales_month.value), target: sum((e) => e.sales_month.target) },
    renewals: {
      count: sum((e) => e.renewals_paid_month?.value ?? 0), count_target: sum((e) => e.renewals_paid_month?.target ?? 0),
      value: sum((e) => e.renewals_value_month?.value ?? 0), value_target: sum((e) => e.renewals_value_month?.target ?? 0),
    },
  };

  const renewals = (renewalsRes.data ?? []);
  const lists = {
    waiting_payment: (waitingRes.data ?? []).map(dealRow).sort((a, b) => (b.days_without_contact ?? 0) - (a.days_without_contact ?? 0)),
    negotiation_no_contact_3d: (negotiationRes.data ?? []).map(dealRow).filter((d) => (d.days_without_contact ?? 0) >= 3)
      .sort((a, b) => (b.days_without_contact ?? 0) - (a.days_without_contact ?? 0)),
    renewals_overdue: renewals.filter((r) => r.renewal_date < date).map(renewalRow).sort((a, b) => a.renewal_date.localeCompare(b.renewal_date)),
    renewals_this_week: renewals.filter((r) => r.renewal_date >= date && r.renewal_date <= addDays(date, 6)).map(renewalRow)
      .sort((a, b) => a.renewal_date.localeCompare(b.renewal_date)),
    overdue_tasks: (tasksRes.data ?? []).map((t) => ({
      id: t.id, title: t.title, owner: t.assigned_to_name, due_date: t.due_date, priority: t.priority, status: t.status, client: t.client_name,
      days_late: daysSince(t.due_date ? startIso(t.due_date) : null),
    })),
  };

  // منشنات المدراء غير المقروءة + «تحتاج قرار» (البند 10)
  const managers = (managersRes.data ?? []).filter((u) => {
    const role = (Array.isArray(u.roles) ? u.roles[0] : u.roles) as { name?: string } | null;
    return u.is_active !== false && (u.is_super_admin === true || role?.name === "مدير" || role?.name === "admin");
  }).map((u) => (u.name as string)?.trim()).filter(Boolean) as string[];
  let unread: unknown[] = [];
  let decisions: unknown[] = [];
  if (managers.length) {
    const cols = "id, mentioned_name, author_name, entity_type, entity_id, entity_name, note_text, created_at";
    const [u, d] = await Promise.all([
      supabaseAdmin.from("mention_notifications").select(cols).eq("org_id", orgId).in("mentioned_name", managers).eq("is_read", false)
        .order("created_at", { ascending: false }).limit(100),
      supabaseAdmin.from("mention_notifications").select(`${cols}, decision_type`).eq("org_id", orgId).in("mentioned_name", managers)
        .eq("needs_decision", true).eq("decision_status", "pending").order("created_at").limit(100),
    ]);
    unread = u.data ?? [];
    decisions = d.error ? [] : d.data ?? []; // قبل migration البند 10 ترجع خطأ عمود → قائمة فاضية
  }

  return NextResponse.json({
    generated_at: new Date().toISOString(),
    date,
    last_workday: teamLastWorkday,
    month: { start: monthStart, end: monthEnd, day: kpis.dayOfMonth, days: kpis.daysInMonth },
    rules: {
      sales: "صفقات «مكتملة» بتاريخ الدفع داخل الشهر (المكتملة بلا تاريخ دفع لا تُحسب)",
      renewals: "تجديدات «مكتمل» بتاريخ الدفع داخل الشهر",
      followups: "عملاء مختلفون كتب عنهم الموظف في سجل المتابعة",
    },
    team,
    employees,
    lists,
    manager_mentions: { managers, unread, needs_decision: decisions },
  }, { headers: { "Cache-Control": "no-store" } });
}
