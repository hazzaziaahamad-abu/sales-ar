// مؤشرات «الفريق اليوم» التلقائية — تُقرأ من اللوحة بدون ما يكتب الموظف أي رقم:
// - المتابعات: عدد العملاء المختلفين اللي كتب عنهم الموظف في «سجل المتابعة» (صفقة/تجديد/تذكرة) خلال اليوم.
//   الملاحظة التلقائية («📝 تحديث تلقائي») تنحسب فقط لو فيها تغيير مرحلة/حالة — تعديل القيمة أو الاحتمالية مو تواصل.
// - «بلا متابعة»: آخر نشاط = آخر ملاحظة تنحسب (بنفس القاعدة) أو تاريخ الإنشاء/الاستحقاق — مجرد حفظ الصفقة ما يصفّر العدّاد.
// - الإغلاقات: صفقات «مكتملة» باسم الموظف خلال الشهر (هدف شهري + المطلوب اليوم).
// - المساعدة في الإغلاق: صفقة مقفلة باسم غيره وله ملاحظة في سجل متابعتها (مثل تحويل الدعم لمنال).
// - تذاكر مفتوحة / صفقات متقدمة بدون متابعة / تجديدات متأخرة: لقطة «الآن» والهدف صفر.
import { createClient } from "@/lib/supabase/client";
import { getOrgId } from "@/lib/supabase/db";
import { saudiDateStr } from "@/lib/utils/format";
import { HOT_STAGES } from "@/lib/team-reminders";
// البند 9: نفس قاعدة المبيعات الموحّدة (مكتملة + تاريخ الدفع) — lib/sales-metrics
import { dealPaymentDay } from "@/lib/sales-metrics";

export type KpiKey =
  | "followups"
  | "openTickets"
  | "closes"
  | "closesValue"
  | "assists"
  | "renewalsPaid"
  | "renewalsValue"
  | "overdueRenewals"
  | "staleDeals";

export interface KpiDef {
  label: string;
  /** day = هدف يومي · month = هدف شهري (نعرض المطلوب اليوم) · now = لقطة حالية والأقل أفضل */
  period: "day" | "month" | "now";
  money?: boolean;
  hint: string;
}

export const KPI_DEFS: Record<KpiKey, KpiDef> = {
  followups: { label: "متابعات اليوم", period: "day", hint: "عملاء مختلفين كتبت عنهم في سجل المتابعة اليوم" },
  openTickets: { label: "تذاكر مفتوحة", period: "now", hint: "تذاكر الدعم المسندة لك ولم تُحل بعد" },
  closes: { label: "إغلاقات الشهر", period: "month", hint: "صفقات مكتملة باسمك هذا الشهر" },
  closesValue: { label: "مبيعات الشهر", period: "month", money: true, hint: "قيمة صفقاتك المكتملة هذا الشهر" },
  assists: { label: "ساعدت في إغلاق", period: "month", hint: "صفقات أقفلها زميل ولك ملاحظة في سجل متابعتها" },
  renewalsPaid: { label: "تجديدات محصّلة", period: "month", hint: "تجديدات مكتملة الدفع هذا الشهر" },
  renewalsValue: { label: "قيمة التجديدات", period: "month", money: true, hint: "قيمة التجديدات المحصّلة هذا الشهر" },
  overdueRenewals: { label: "تجديدات متأخرة بلا متابعة", period: "now", hint: "فات موعدها خلال آخر 30 يوم ولا متابعة لها من 3 أيام" },
  staleDeals: { label: "صفقات متقدمة بلا متابعة", period: "now", hint: "تفاوض/عرض/دفع/تجريبي/تجهيز بدون أي تحديث من 3 أيام" },
};

export interface MemberRole {
  title: string;
  /** الأسماء اللي تنحسب لهذا الكرت (اسم أول، عربي أو إنجليزي). */
  names: string[];
  kpis: KpiKey[];
}

export const MEMBER_ROLES: Record<string, MemberRole> = {
  علي: { title: "واتس الدعم · دعم + مبيعات", names: ["علي"], kpis: ["followups", "openTickets", "closes", "closesValue", "staleDeals"] },
  مريم: { title: "واتس الدعم · دعم + مبيعات", names: ["مريم"], kpis: ["followups", "openTickets", "closes", "closesValue", "staleDeals"] },
  تغريد: { title: "التجديدات", names: ["تغريد"], kpis: ["followups", "renewalsPaid", "renewalsValue", "overdueRenewals"] },
  منال: { title: "مبيعات بالاتصال · مساعدة إغلاق", names: ["منال", "manal"], kpis: ["followups", "assists", "closes", "staleDeals"] },
  عواطف: { title: "مبيعات المكتب", names: ["عواطف"], kpis: ["followups", "closes", "closesValue", "staleDeals"] },
  هنا: { title: "مبيعات المكتب", names: ["هنا"], kpis: ["followups", "closes", "closesValue", "staleDeals"] },
};

export type KpiTargets = Record<string, Partial<Record<KpiKey, number>>>;

/** أرقام مبدئية مبنية على متوسط آخر 30 يوم — يعدّلها المدير من «أهداف الفريق». */
export const DEFAULT_KPI_TARGETS: KpiTargets = {
  علي: { followups: 25, openTickets: 0, closes: 20, closesValue: 10000, staleDeals: 0 },
  مريم: { followups: 12, openTickets: 0, closes: 8, closesValue: 3000, staleDeals: 0 },
  تغريد: { followups: 15, renewalsPaid: 35, renewalsValue: 10000, overdueRenewals: 0 },
  منال: { followups: 12, assists: 10, closes: 3, staleDeals: 0 },
  // كانت كرت واحد (20 متابعة · 25 إغلاق · 10,000) — انقسمت بالنص بين عواطف وهنا
  عواطف: { followups: 10, closes: 13, closesValue: 5000, staleDeals: 0 },
  هنا: { followups: 10, closes: 12, closesValue: 5000, staleDeals: 0 },
};

export function targetOf(targets: KpiTargets, member: string, key: KpiKey): number {
  return targets[member]?.[key] ?? DEFAULT_KPI_TARGETS[member]?.[key] ?? 0;
}

const firstName = (name?: string | null) => (name ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";

/** أي كرت في المتابعة اليومية يخص هذا الاسم؟ */
export function memberOf(name?: string | null): string | null {
  const f = firstName(name);
  if (!f) return null;
  for (const [member, role] of Object.entries(MEMBER_ROLES)) {
    if (role.names.some((n) => n.toLowerCase() === f)) return member;
  }
  return null;
}

export interface ClosedDealInfo {
  id: string;
  client_name: string;
  deal_value: number;
  day: string;
  owner: string | null;
  /** كروت أخرى ساعدت (كتبت في سجل متابعة الصفقة) */
  helpers: string[];
}

export interface MemberKpis {
  /** المتابعات لكل يوم في نطاق الجلب (YYYY-MM-DD → عدد العملاء) */
  followupsByDay: Record<string, number>;
  /** الكيانات (صفقة/تجديد/تذكرة) اللي تابعها في كل يوم — لتقييم أولويات «مهام اليوم» */
  followedByDay: Record<string, string[]>;
  values: Record<KpiKey, number>;
  /** إغلاقات اليوم المحدد */
  closesToday: number;
  /** صفقاته المقفلة هذا الشهر اللي ساعده فيها زميل: اسم الزميل → عدد */
  helpedBy: Record<string, number>;
  resolvedToday: number;
}

/** بند في «قائمة الإجراءات»: صفقة متقدمة بلا متابعة / تجديد متأخر بلا متابعة / تذكرة مفتوحة. */
export type ActionType = "deal" | "renewal" | "ticket";

export interface ActionItem {
  type: ActionType;
  id: string;
  /** كرت الموظف المسؤول في المتابعة اليومية */
  member: string;
  /** اسم المسؤول كما هو في السجل */
  owner: string;
  /** المؤشر اللي ينحسب فيه البند (staleDeals / overdueRenewals / openTickets) */
  kpi: KpiKey;
  client: string;
  phone: string | null;
  /** مرحلة الصفقة / حالة التجديد / حالة التذكرة */
  status: string;
  value: number;
  /** أيام بلا نشاط (صفقة/تجديد) أو عمر التذكرة */
  idleDays: number;
  /** آخر نشاط معروف (ISO) */
  lastActivity: string;
  /** أولوية التذكرة أو ملخص مشكلتها */
  priority?: string;
  detail?: string;
  ticketNumber?: number | string | null;
  lastNote?: { text: string; author: string | null; at: string } | null;
  /** 0 = عاجل جداً (انتظار الدفع / تذكرة عاجلة)، 1 = مهم، 2 = عادي */
  rank: number;
}

export interface HuddleKpis {
  date: string;
  monthStart: string;
  daysInMonth: number;
  dayOfMonth: number;
  members: Record<string, MemberKpis>;
  closedDeals: ClosedDealInfo[];
  /** البنود اللي وراء أرقام «تحتاج انتباه» — نفس التعريف بالضبط عشان الرقم يطابق القائمة. */
  actions: ActionItem[];
}

const DAY_MS = 86400000;
/** التذاكر والصفقات القديمة ما تنعرض في المتابعة اليومية: بس اللي تاريخها أو تاريخ إنشائها خلال آخر كذا يوم. */
export const RECENT_DAYS = 45;
const startIso = (day: string) => new Date(`${day}T00:00:00+03:00`).toISOString();
const endIso = (day: string) => new Date(new Date(`${day}T00:00:00+03:00`).getTime() + DAY_MS).toISOString();
const saudiDay = (iso: string) => saudiDateStr(new Date(iso));
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** يجلب كل الصفوف على دفعات (حد Supabase الافتراضي 1000 صف). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchAll<T>(build: () => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

const AUTO_PREFIX = "📝 تحديث تلقائي";
/** هل الملاحظة تنحسب نشاطاً؟ اليدوية دائماً، والتلقائية فقط لو غيّرت المرحلة (صفقة) أو الحالة (تجديد). */
export function countsAsActivity(note: string | null | undefined): boolean {
  const t = note ?? "";
  if (!t.startsWith(AUTO_PREFIX)) return true;
  return /(^|\n)(المرحلة|الحالة):/.test(t);
}
const isAutoNote = (note: string | null | undefined) => (note ?? "").startsWith(AUTO_PREFIX);

/**
 * سياق الاستعلام: افتراضياً عميل المتصفح ومنشأة المستخدم. مسار الخادم (تقرير المشرف — البند 11)
 * يمرّر عميل service role ومنشأته عشان الأرقام تطلع بنفس الحساب حرفياً.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface KpiCtx { client: any; orgId: string }
const ctxOf = (c?: KpiCtx): KpiCtx => c ?? { client: createClient(), orgId: getOrgId() };

async function notesFor(ids: string[], since?: string, onlyActivity = false, ctx?: KpiCtx): Promise<{ entity_id: string; author_name: string | null; created_at: string }[]> {
  const { client: supabase, orgId } = ctxOf(ctx);
  const out: { entity_id: string; author_name: string | null; created_at: string; note?: string | null }[] = [];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  const results: { data: unknown[] | null; error: unknown }[] = await Promise.all(chunks.map((chunk) => {
    let q = supabase.from("follow_up_notes").select("entity_id, author_name, created_at, note").eq("org_id", orgId).in("entity_id", chunk);
    if (since) q = q.gte("created_at", since);
    return q;
  }));
  for (const { data, error } of results) {
    if (error) throw error;
    out.push(...((data ?? []) as typeof out).filter((n) => !onlyActivity || countsAsActivity(n.note)));
  }
  return out;
}

interface TicketRow {
  id: string;
  ticket_number: number | string | null;
  client_name: string | null;
  client_phone: string | null;
  issue: string | null;
  priority: string | null;
  open_date: string | null;
  created_at: string | null;
  assigned_agent_name: string | null;
  status: string;
  resolved_date: string | null;
}
interface RenewalRow {
  id: string;
  customer_name: string | null;
  customer_phone: string | null;
  plan_price: number | null;
  status: string;
  renewal_date: string;
  assigned_rep: string | null;
  updated_at: string;
}
interface DealRow {
  id: string;
  client_name: string | null;
  client_phone: string | null;
  stage: string;
  deal_value: number | null;
  assigned_rep_name: string | null;
  updated_at: string;
  created_at: string;
}

interface NoteRow { entity_id: string; note: string; author_name: string | null; created_at: string }

/**
 * لكل كيان: آخر ملاحظة يدوية (للعرض — التلقائية مو تواصل مع العميل)
 * وآخر ملاحظة تنحسب نشاطاً (يدوية أو تغيير مرحلة/حالة) لحساب أيام الإهمال.
 */
export async function lastNotesFor(ids: string[], ctx?: KpiCtx): Promise<Map<string, { manual?: NoteRow; activityAt?: string }>> {
  const { client: supabase, orgId } = ctxOf(ctx);
  const out = new Map<string, { manual?: NoteRow; activityAt?: string }>();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  const results: { data: unknown[] | null; error: unknown }[] = await Promise.all(chunks.map((chunk) =>
    supabase.from("follow_up_notes").select("entity_id, note, author_name, created_at").eq("org_id", orgId)
      .in("entity_id", chunk).order("created_at", { ascending: false }).limit(3000)
  ));
  for (const { data, error } of results) {
    if (error) throw error;
    for (const n of (data ?? []) as NoteRow[]) {
      const cur = out.get(n.entity_id) ?? {};
      if (!cur.manual && !isAutoNote(n.note)) cur.manual = n;
      if (!cur.activityAt && countsAsActivity(n.note)) cur.activityAt = n.created_at;
      out.set(n.entity_id, cur);
    }
  }
  return out;
}

/**
 * كل مؤشرات المتابعة اليومية ليوم محدد.
 * @param fromDay أول يوم نحتاج متابعاته (بداية الأسبوع أو أمس) — لعرض أمس ولوحة الأسبوع.
 */
export async function fetchHuddleKpis(date: string, fromDay: string, ctx?: KpiCtx): Promise<HuddleKpis> {
  const { client: supabase, orgId } = ctxOf(ctx);
  const monthStart = `${date.slice(0, 8)}01`;
  const [y, m] = date.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dayOfMonth = Number(date.slice(8, 10));
  const closedFrom = [monthStart, addDays(date, -1)].sort()[0];
  const staleSince = new Date(Date.now() - 3 * DAY_MS).toISOString();
  const recentDay = addDays(saudiDateStr(), -RECENT_DAYS);
  const recentIso = startIso(recentDay);
  const isRecent = (day?: string | null, createdAt?: string | null) =>
    (!!day && day.slice(0, 10) >= recentDay) || (!!createdAt && new Date(createdAt).getTime() >= new Date(recentIso).getTime());

  const [notes, closed, tickets, renewalsPaid, overdue, hot] = await Promise.all([
    fetchAll<{ author_name: string | null; entity_id: string; created_at: string; note: string | null }>(() =>
      supabase.from("follow_up_notes").select("author_name, entity_id, created_at, note").eq("org_id", orgId)
        .gte("created_at", startIso(fromDay)).lt("created_at", endIso(date)).order("created_at")
    ),
    fetchAll<{ id: string; client_name: string; deal_value: number; close_date: string; assigned_rep_name: string | null }>(() =>
      supabase.from("deals").select("id, client_name, deal_value, close_date, assigned_rep_name").eq("org_id", orgId)
        .eq("stage", "مكتملة").gte("close_date", startIso(closedFrom)).lt("close_date", endIso(date)).order("close_date")
    ),
    fetchAll<TicketRow>(() =>
      supabase.from("tickets").select("id, ticket_number, client_name, client_phone, issue, priority, open_date, created_at, assigned_agent_name, status, resolved_date").eq("org_id", orgId)
        .or(`status.neq.محلول,resolved_date.eq.${date}`).order("id")
    ),
    fetchAll<{ assigned_rep: string | null; plan_price: number }>(() =>
      supabase.from("renewals").select("assigned_rep, plan_price").eq("org_id", orgId).eq("status", "مكتمل")
        .gte("payment_date", startIso(monthStart)).lt("payment_date", endIso(date)).order("id")
    ),
    fetchAll<RenewalRow>(() =>
      supabase.from("renewals").select("id, customer_name, customer_phone, plan_price, status, renewal_date, assigned_rep, updated_at").eq("org_id", orgId)
        .gte("renewal_date", addDays(saudiDateStr(), -30)).lt("renewal_date", saudiDateStr())
        .not("status", "in", '("مكتمل","ملغي بسبب","إيقاف مؤقت","مؤجل مؤقتاً")').order("id")
    ),
    fetchAll<DealRow>(() =>
      supabase.from("deals").select("id, client_name, client_phone, stage, deal_value, assigned_rep_name, updated_at, created_at").eq("org_id", orgId)
        .in("stage", HOT_STAGES).or(`deal_date.gte.${recentDay},created_at.gte."${recentIso}"`).order("id")
    ),
  ]);

  // ملاحظات على الصفقات المقفلة (أي وقت) لمعرفة من ساعد، وملاحظات آخر 3 أيام للصفقات/التجديدات المهملة.
  // نقطة البداية لو ما فيه أي ملاحظة: إنشاء الصفقة / موعد استحقاق التجديد (لا updated_at — أي حفظ يغيّره).
  const baseOf = new Map<string, string>();
  for (const d of hot) baseOf.set(d.id, d.created_at);
  for (const r of overdue) baseOf.set(r.id, startIso(r.renewal_date));
  const staleCandidates = [...baseOf.entries()].filter(([, at]) => at < staleSince).map(([id]) => id);
  const [closedNotes, recentNotes] = await Promise.all([
    notesFor(closed.map((d) => d.id), undefined, false, ctx),
    notesFor(staleCandidates, staleSince, true, ctx),
  ]);
  const recentlyNoted = new Set(recentNotes.map((n) => n.entity_id));
  const isStale = (r: { id: string }) => (baseOf.get(r.id) ?? "") < staleSince && !recentlyNoted.has(r.id);

  const members: Record<string, MemberKpis> = {};
  for (const name of Object.keys(MEMBER_ROLES)) {
    members[name] = {
      followupsByDay: {},
      followedByDay: {},
      values: Object.fromEntries(Object.keys(KPI_DEFS).map((k) => [k, 0])) as Record<KpiKey, number>,
      closesToday: 0,
      helpedBy: {},
      resolvedToday: 0,
    };
  }

  // المتابعات: عملاء مختلفين لكل موظف لكل يوم
  const seen = new Set<string>();
  for (const n of notes) {
    if (!countsAsActivity(n.note)) continue;
    const member = memberOf(n.author_name);
    if (!member) continue;
    const day = saudiDay(n.created_at);
    const k = `${member}|${day}|${n.entity_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    members[member].followupsByDay[day] = (members[member].followupsByDay[day] ?? 0) + 1;
    (members[member].followedByDay[day] ??= []).push(n.entity_id);
  }
  for (const name of Object.keys(members)) members[name].values.followups = members[name].followupsByDay[date] ?? 0;

  // الإغلاقات + المساعدة
  const helpersByDeal = new Map<string, Set<string>>();
  for (const n of closedNotes) {
    const member = memberOf(n.author_name);
    if (!member) continue;
    if (!helpersByDeal.has(n.entity_id)) helpersByDeal.set(n.entity_id, new Set());
    helpersByDeal.get(n.entity_id)!.add(member);
  }
  const closedDeals: ClosedDealInfo[] = closed.map((d) => {
    const owner = memberOf(d.assigned_rep_name);
    return {
      id: d.id,
      client_name: d.client_name,
      deal_value: Number(d.deal_value) || 0,
      day: dealPaymentDay({ stage: "مكتملة", close_date: d.close_date }) ?? saudiDay(d.close_date),
      owner,
      helpers: [...(helpersByDeal.get(d.id) ?? [])].filter((h) => h !== owner),
    };
  });
  for (const d of closedDeals) {
    const inMonth = d.day >= monthStart && d.day <= date;
    if (d.owner && inMonth) {
      members[d.owner].values.closes += 1;
      members[d.owner].values.closesValue += d.deal_value;
      for (const h of d.helpers) members[d.owner].helpedBy[h] = (members[d.owner].helpedBy[h] ?? 0) + 1;
    }
    if (d.owner && d.day === date) members[d.owner].closesToday += 1;
    if (inMonth) for (const h of d.helpers) members[h].values.assists += 1;
  }

  const actions: ActionItem[] = [];
  const nowMs = Date.now();
  const daysSince = (iso?: string | null) => (iso ? Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / DAY_MS)) : 0);

  for (const t of tickets) {
    const member = memberOf(t.assigned_agent_name);
    if (!member) continue;
    if (t.status !== "محلول" && t.status !== "مغلق") {
      if (!isRecent(t.open_date, t.created_at)) continue; // تذكرة قديمة — لها خطة لاحقاً
      members[member].values.openTickets += 1;
      const opened = t.created_at ?? (t.open_date ? startIso(t.open_date) : null);
      actions.push({
        type: "ticket", id: t.id, member, owner: t.assigned_agent_name ?? member, kpi: "openTickets",
        client: t.client_name || "—", phone: t.client_phone ?? null,
        status: t.status, value: 0,
        idleDays: daysSince(opened), lastActivity: opened ?? "",
        priority: t.priority ?? undefined, detail: t.issue ?? undefined, ticketNumber: t.ticket_number ?? null,
        rank: t.priority === "عاجل" || t.status === "متأخر" ? 0 : t.priority === "مرتفع" ? 1 : 2,
      });
    } else if (t.status === "محلول" && t.resolved_date === date) members[member].resolvedToday += 1;
  }

  for (const r of renewalsPaid) {
    const member = memberOf(r.assigned_rep);
    if (!member) continue;
    members[member].values.renewalsPaid += 1;
    members[member].values.renewalsValue += Number(r.plan_price) || 0;
  }
  for (const r of overdue) {
    const member = memberOf(r.assigned_rep);
    if (member && isStale(r)) {
      members[member].values.overdueRenewals += 1;
      actions.push({
        type: "renewal", id: r.id, member, owner: r.assigned_rep ?? member, kpi: "overdueRenewals",
        client: r.customer_name || "—", phone: r.customer_phone ?? null,
        status: r.status, value: Number(r.plan_price) || 0,
        idleDays: daysSince(baseOf.get(r.id)), lastActivity: baseOf.get(r.id) ?? "",
        detail: `موعد التجديد ${r.renewal_date}`,
        rank: r.status === "انتظار الدفع" ? 0 : 1,
      });
    }
  }
  for (const d of hot) {
    const member = memberOf(d.assigned_rep_name);
    if (member && isStale(d)) {
      members[member].values.staleDeals += 1;
      actions.push({
        type: "deal", id: d.id, member, owner: d.assigned_rep_name ?? member, kpi: "staleDeals",
        client: d.client_name || "—", phone: d.client_phone ?? null,
        status: d.stage, value: Number(d.deal_value) || 0,
        idleDays: daysSince(d.created_at), lastActivity: d.created_at,
        rank: d.stage === "انتظار الدفع" ? 0 : d.stage === "تفاوض" || d.stage === "تم إرسال العرض" ? 1 : 2,
      });
    }
  }

  // آخر ملاحظة لكل بند (لعرضها في القائمة بدل ما يفتح المدير كل بند)
  const lastNotes = await lastNotesFor(actions.map((a) => a.id), ctx);
  for (const a of actions) {
    const n = lastNotes.get(a.id);
    if (!n) continue;
    if (n.manual) a.lastNote = { text: n.manual.note, author: n.manual.author_name, at: n.manual.created_at };
    if (a.type !== "ticket" && n.activityAt && n.activityAt > a.lastActivity) {
      a.lastActivity = n.activityAt;
      a.idleDays = daysSince(n.activityAt);
    }
  }
  actions.sort((a, b) => a.rank - b.rank || b.idleDays - a.idleDays || b.value - a.value);

  return { date, monthStart, daysInMonth, dayOfMonth, members, closedDeals, actions };
}

/** حالة المؤشر مقابل هدفه: نسبة التقدم، وهل هو على المسار، والمطلوب اليوم للمؤشرات الشهرية. */
export function kpiStatus(def: KpiDef, value: number, target: number, k: Pick<HuddleKpis, "daysInMonth" | "dayOfMonth">) {
  if (def.period === "now") {
    return { pct: value <= target ? 100 : Math.max(0, 100 - (value - target) * 10), ok: value <= target, needToday: null as number | null };
  }
  const pct = target ? Math.min(100, Math.round((value / target) * 100)) : 100;
  if (def.period === "day") return { pct, ok: value >= target, needToday: null as number | null };
  // شهري: على المسار إذا المحقق ≥ نصيب الأيام اللي مضت
  const expected = (target * k.dayOfMonth) / k.daysInMonth;
  const remainingDays = k.daysInMonth - k.dayOfMonth + 1;
  const needToday = value >= target ? 0 : Math.ceil((target - value) / remainingDays);
  return { pct, ok: value >= expected, needToday };
}
