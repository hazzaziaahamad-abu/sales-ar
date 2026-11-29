import { createClient } from "./client";
import { isSupportSalesMerged } from "@/lib/sales-merge";
import { todayLocal, saudiDateStr } from "@/lib/utils/format";
import { buildSubscriberCandidates, diffAgainstExisting, type SubscriberCandidate } from "@/lib/targeting-subscribers";
import type { Deal, Ticket, Employee, Project, Partnership, KPISnapshot, Review, Renewal, Referral, MonthlyExpense, MonthlyBudget, StartupCost, Marketer, SalesActivity, SalesTarget, RepWeeklyScore, PipPlan, SalesGuideSetting, SalesMessage, SalesMessageRating, FollowUpNote, MentionNotification, PendingDeal, TargetClient, TargetClientLog, GiftOffer, EmployeeTask, Package, AcademyContent, LearningStage, LearningLesson, LearningQuiz, ActivityLog, TrainingKnowledge, ProductFeature, TrainingSessionLog, MarketingPlan, PlanAxis, PlanIdea, DealKpiStage } from "@/types";

const DEFAULT_ORG = "00000000-0000-0000-0000-000000000001";

export function getOrgId(): string {
  if (typeof window === "undefined") return DEFAULT_ORG;
  return localStorage.getItem("cc_org_id") || DEFAULT_ORG;
}

// ─── محتوى قابل للتحرير (مفتاح/قيمة عام) ─────────────────────────────────────
// يخزّن محتوى الصفحات القابل لتعديل الأدمن في جدول sales_guide_settings (KV).
// القراءة متاحة لكل الفريق؛ الكتابة يحرسها وضع «العرض فقط» + التحقق من الأدمن في الواجهة.

export async function getEditableContent<T = unknown>(key: string): Promise<T | null> {
  const supabase = createClient();
  const orgId = getOrgId();
  const { data } = await supabase
    .from("sales_guide_settings")
    .select("setting_value")
    .eq("org_id", orgId)
    .eq("setting_key", key)
    .single();
  return (data?.setting_value as T) ?? null;
}

export async function saveEditableContent(key: string, value: unknown): Promise<void> {
  const supabase = createClient();
  const orgId = getOrgId();
  const { error } = await supabase.from("sales_guide_settings").upsert(
    { org_id: orgId, setting_key: key, setting_value: value, updated_at: new Date().toISOString() },
    { onConflict: "org_id,setting_key" }
  );
  if (error) throw error;
}

/** يجلب كل مفاتيح المحتوى ضمن نطاق [fromKey, toKey] (ترتيب نصّي) — مثل سجلات يوم/أسبوع بمفاتيح مؤرّخة. */
export async function getEditableContentRange<T = unknown>(
  fromKey: string,
  toKey: string
): Promise<{ key: string; value: T }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_guide_settings")
    .select("setting_key, setting_value")
    .eq("org_id", getOrgId())
    .gte("setting_key", fromKey)
    .lte("setting_key", toKey);
  if (error) throw error;
  return (data ?? []).map((r) => ({ key: r.setting_key as string, value: r.setting_value as T }));
}

// ─── ACTIVITY LOG ───────────────────────────────────────────────────────────

export async function logActivity(entry: {
  action: "create" | "update" | "delete";
  section: string;
  section_label: string;
  entity_id?: string;
  entity_title?: string;
  user_name?: string;
  details?: string;
}): Promise<void> {
  try {
    const supabase = createClient();
    let userName = entry.user_name;
    if (!userName) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase
          .from("user_profiles")
          .select("name")
          .eq("id", user.id)
          .single();
        userName = profile?.name || user.email || undefined;
      }
    }
    await supabase.from("activity_logs").insert({
      ...entry,
      user_name: userName,
      org_id: getOrgId(),
    });
  } catch {
    // Logging should never break the main operation
  }
}

// ─── USER LOGIN LOGS ────────────────────────────────────────────────────────

export interface UserLoginLog {
  id: string;
  org_id: string;
  user_id: string;
  user_name: string;
  login_at: string;
  user_agent?: string;
}

export async function fetchUserLoginLogs(limit = 200): Promise<UserLoginLog[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("user_login_logs")
    .select("*")
    .eq("org_id", getOrgId())
    .order("login_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as UserLoginLog[];
}

export async function fetchActivityLogs(options?: {
  section?: string;
  limit?: number;
  offset?: number;
}): Promise<ActivityLog[]> {
  const supabase = createClient();
  let query = supabase
    .from("activity_logs")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });

  if (options?.section) query = query.eq("section", options.section);
  if (options?.limit) query = query.limit(options.limit);
  if (options?.offset) query = query.range(options.offset, options.offset + (options?.limit || 50) - 1);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as ActivityLog[];
}

/** الصفقات المكتملة (المغلقة) في يوم محدد YYYY-MM-DD بتوقيت السعودية. */
export async function fetchClosedDealsOn(day: string): Promise<Deal[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("deals")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("stage", "مكتملة")
    // close_date مخزّن كـ timestamp — نأخذ اليوم كاملاً بتوقيت السعودية.
    .gte("close_date", new Date(`${day}T00:00:00+03:00`).toISOString())
    .lt("close_date", new Date(new Date(`${day}T00:00:00+03:00`).getTime() + 86400000).toISOString())
    .order("deal_value", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Deal[];
}

/** كل نشاط الفريق في يوم محدد (YYYY-MM-DD بتوقيت السعودية): العمليات + الدخول + ملاحظات المتابعة. */
export async function fetchTeamActivityForDay(day: string): Promise<{
  logs: ActivityLog[];
  logins: UserLoginLog[];
  notes: (FollowUpNote & { entity_name?: string })[];
}> {
  const supabase = createClient();
  const orgId = getOrgId();
  const from = new Date(`${day}T00:00:00+03:00`).toISOString();
  const to = new Date(new Date(`${day}T00:00:00+03:00`).getTime() + 86400000).toISOString();

  const [logsRes, loginsRes, notesRes] = await Promise.all([
    supabase.from("activity_logs").select("*").eq("org_id", orgId)
      .gte("created_at", from).lt("created_at", to)
      .order("created_at", { ascending: false }).limit(2000),
    supabase.from("user_login_logs").select("*").eq("org_id", orgId)
      .gte("login_at", from).lt("login_at", to)
      .order("login_at", { ascending: false }).limit(1000),
    supabase.from("follow_up_notes").select("*").eq("org_id", orgId)
      .gte("created_at", from).lt("created_at", to)
      .order("created_at", { ascending: false }).limit(1000),
  ]);
  if (logsRes.error) throw logsRes.error;
  if (loginsRes.error) throw loginsRes.error;
  if (notesRes.error) throw notesRes.error;

  const notes = (notesRes.data ?? []) as FollowUpNote[];
  const dealIds = notes.filter(n => n.entity_type === "deal").map(n => n.entity_id);
  const renewalIds = notes.filter(n => n.entity_type === "renewal").map(n => n.entity_id);
  const ticketIds = notes.filter(n => n.entity_type === "ticket").map(n => n.entity_id);
  const nameMap: Record<string, string> = {};
  await Promise.all([
    dealIds.length > 0 && supabase.from("deals").select("id, client_name").in("id", dealIds)
      .then(({ data }) => data?.forEach(d => { nameMap[d.id] = d.client_name; })),
    renewalIds.length > 0 && supabase.from("renewals").select("id, customer_name").in("id", renewalIds)
      .then(({ data }) => data?.forEach(r => { nameMap[r.id] = r.customer_name; })),
    ticketIds.length > 0 && supabase.from("tickets").select("id, client_name").in("id", ticketIds)
      .then(({ data }) => data?.forEach(t => { nameMap[t.id] = t.client_name; })),
  ]);

  return {
    logs: (logsRes.data ?? []) as ActivityLog[],
    logins: (loginsRes.data ?? []) as UserLoginLog[],
    notes: notes.map(n => ({ ...n, entity_name: nameMap[n.entity_id] || "" })),
  };
}

// ─── CLIENT CODE GENERATOR ──────────────────────────────────────────────────

async function getNextClientCode(table: "deals" | "renewals", prefix: "S" | "R" | "D"): Promise<string> {
  const supabase = createClient();
  let query = supabase
    .from(table)
    .select("client_code")
    .eq("org_id", getOrgId())
    .not("client_code", "is", null);
  if (table === "deals") {
    query = query.like("client_code", `${prefix}-%`);
  }
  const { data } = await query.order("client_code", { ascending: false }).limit(1);

  let nextNum = 1;
  if (data && data.length > 0 && data[0].client_code) {
    const match = data[0].client_code.match(/\d+$/);
    if (match) nextNum = parseInt(match[0], 10) + 1;
  }
  return `${prefix}-${String(nextNum).padStart(4, "0")}`;
}

// ─── CLIENT PROFILE ─────────────────────────────────────────────────────────

export interface ClientProfileData {
  deals: Deal[];
  renewals: Renewal[];
  tickets: Ticket[];
  notes: FollowUpNote[];
}

// يحوّل نص البحث لصيغة آمنة داخل فلتر .or() في PostgREST:
// «*» و«%» عندهم wildcard (اسم عميل «*» كان يرجّع كل بيانات الشركة)،
// و«, ( ) " \» تكسر صياغة الفلتر، ورموز الاتجاه (⁦ ⁩) غير مرئية.
export function sanitizeClientSearch(query: string): string {
  return query
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[*%,()"\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// اسم عميل لازم يحتوي حرف أو رقم واحد على الأقل (يمنع أسماء مثل «*» أو «/»)
export function isValidClientName(name: string | null | undefined): boolean {
  return /[\p{L}\p{N}]/u.test(name ?? "");
}

// اسم من رموز فقط (مثل «.» أو «*») يُستبدل بجوال العميل — عشان يبقى قابل للبحث وما يكسر الملخص.
// بدون جوال: عند الإنشاء نرفض، وعند التعديل نخلي القيمة كما هي (ما نكسر تعديل سجلات قديمة).
function normalizeClientName(
  name: string | null | undefined,
  phone: string | null | undefined,
  mode: "create" | "update",
): string | null | undefined {
  if (isValidClientName(name)) return name!.trim();
  const cleanPhone = sanitizeClientSearch(phone || "");
  if (/\d/.test(cleanPhone)) return cleanPhone;
  if (mode === "create") {
    throw new Error("اسم العميل لازم يحتوي حروف أو أرقام — الرموز وحدها مثل «*» أو «/» غير مقبولة (أو أضف رقم الجوال)");
  }
  return name;
}

// يرجّع أفضل نص لفتح ملخص العميل لكيان معيّن: الجوال أولاً (أدق من الاسم)، وإلا الاسم.
// للصفقات يرجّع نوعها كمان (مكتب/دعم) عشان المنشن يفتح الصفحة اللي فيها الصفقة فعلاً.
export async function resolveClientProfileTarget(
  entityType: "deal" | "renewal" | "ticket",
  entityId: string,
  fallbackName = "",
): Promise<{ query: string; salesType?: "office" | "support" }> {
  const supabase = createClient();
  const table = entityType === "deal" ? "deals" : entityType === "renewal" ? "renewals" : "tickets";
  const phoneCol = entityType === "renewal" ? "customer_phone" : "client_phone";
  const nameCol = entityType === "renewal" ? "customer_name" : "client_name";
  const cols = entityType === "deal" ? `${phoneCol}, ${nameCol}, sales_type` : `${phoneCol}, ${nameCol}`;
  try {
    const { data } = await supabase.from(table).select(cols)
      .eq("org_id", getOrgId()).eq("id", entityId).maybeSingle();
    const row = data as Record<string, string | null> | null;
    const salesType = row?.sales_type === "support" ? "support" : row?.sales_type === "office" ? "office" : undefined;
    const phone = sanitizeClientSearch(row?.[phoneCol] || "");
    return { query: phone || row?.[nameCol] || fallbackName, salesType };
  } catch {
    return { query: fallbackName };
  }
}

export async function fetchClientProfile(query: string): Promise<ClientProfileData> {
  const supabase = createClient();
  const orgId = getOrgId();
  const q = sanitizeClientSearch(query);

  // بحث بدون أي حرف أو رقم كان يطابق كل السجلات — نرجّع نتيجة فاضية بدل بيانات الشركة كاملة
  if (!/[\p{L}\p{N}]/u.test(q)) return { deals: [], renewals: [], tickets: [], notes: [] };

  const [dealsRes, renewalsRes, ticketsRes] = await Promise.all([
    supabase.from("deals").select("*").eq("org_id", orgId)
      .or(`client_name.ilike.%${q}%,client_phone.ilike.%${q}%`)
      .order("created_at", { ascending: false }),
    supabase.from("renewals").select("*").eq("org_id", orgId)
      .or(`customer_name.ilike.%${q}%,customer_phone.ilike.%${q}%`)
      .order("created_at", { ascending: false }),
    supabase.from("tickets").select("*").eq("org_id", orgId)
      .or(`client_name.ilike.%${q}%,client_phone.ilike.%${q}%`)
      .order("created_at", { ascending: false }),
  ]);

  const deals = (dealsRes.data ?? []) as Deal[];
  const renewals = (renewalsRes.data ?? []) as Renewal[];
  const tickets = (ticketsRes.data ?? []) as Ticket[];

  const entityIds: { type: "deal" | "renewal" | "ticket"; id: string }[] = [
    ...deals.map(d => ({ type: "deal" as const, id: d.id })),
    ...renewals.map(r => ({ type: "renewal" as const, id: r.id })),
    ...tickets.map(t => ({ type: "ticket" as const, id: t.id })),
  ];

  let notes: FollowUpNote[] = [];
  if (entityIds.length > 0) {
    const ids = entityIds.map(e => e.id);
    const { data } = await supabase
      .from("follow_up_notes")
      .select("*")
      .eq("org_id", orgId)
      .in("entity_id", ids)
      .order("created_at", { ascending: false });
    notes = (data ?? []) as FollowUpNote[];
  }

  return { deals, renewals, tickets, notes };
}

// ─── MANAGEMENT CHAT (محادثات الإدارة) ──────────────────────────────────────
export type ManagementMessage = {
  id: string;
  org_id: string;
  entity_type: "deal" | "renewal" | "client";
  entity_id: string;
  entity_name?: string;
  sender_id?: string;
  sender_name: string;
  recipient_name?: string;
  body: string;
  created_at: string;
};

export async function fetchManagementMessages(entityType: string, entityId: string): Promise<ManagementMessage[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("management_messages")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: true });
  return (data ?? []) as ManagementMessage[];
}

export async function sendManagementMessage(input: {
  entityType: "deal" | "renewal" | "client";
  entityId: string;
  entityName?: string;
  body: string;
  senderId?: string;
  senderName: string;
  recipientName?: string;
}): Promise<ManagementMessage | null> {
  const supabase = createClient();
  // لا نُشعِر المُرسِل نفسه.
  const recipient = input.recipientName && input.recipientName.trim() && input.recipientName.trim() !== input.senderName.trim()
    ? input.recipientName.trim()
    : null;
  const { data } = await supabase
    .from("management_messages")
    .insert({
      org_id: getOrgId(),
      entity_type: input.entityType,
      entity_id: input.entityId,
      entity_name: input.entityName ?? null,
      sender_id: input.senderId ?? null,
      sender_name: input.senderName,
      recipient_name: recipient,
      body: input.body,
    })
    .select("*")
    .single();
  return (data as ManagementMessage) ?? null;
}

type ClientPhoneData = {
  verified?: boolean;
  secondary?: string;
  primaryOverride?: string;
  primaryComment?: string;
  secondaryComment?: string;
  subscriptionStart?: string;
  subscriptionEnd?: string;
};

export async function fetchClientBio(clientKey: string): Promise<{ bio: string; menuUrl: string; phoneVerified: boolean; secondaryPhone: string; primaryOverride: string; primaryComment: string; secondaryComment: string; subscriptionStart: string; subscriptionEnd: string }> {
  const supabase = createClient();
  const orgId = getOrgId();
  const [bioRes, phoneRes] = await Promise.all([
    supabase.from("client_bios").select("bio, menu_url").eq("org_id", orgId).eq("client_key", clientKey).single(),
    supabase.from("sales_guide_settings").select("setting_value").eq("org_id", orgId).eq("setting_key", `client_phones_${clientKey}`).single(),
  ]);
  const phoneData = phoneRes.data?.setting_value as ClientPhoneData | null;
  return {
    bio: bioRes.data?.bio || "",
    menuUrl: bioRes.data?.menu_url || "",
    phoneVerified: phoneData?.verified || false,
    secondaryPhone: phoneData?.secondary || "",
    primaryOverride: phoneData?.primaryOverride || "",
    primaryComment: phoneData?.primaryComment || "",
    secondaryComment: phoneData?.secondaryComment || "",
    subscriptionStart: phoneData?.subscriptionStart || "",
    subscriptionEnd: phoneData?.subscriptionEnd || "",
  };
}

export async function upsertClientPhoneVerified(clientKey: string, phoneVerified: boolean): Promise<void> {
  const supabase = createClient();
  const orgId = getOrgId();
  const key = `client_phones_${clientKey}`;
  const { data: existing } = await supabase.from("sales_guide_settings").select("setting_value").eq("org_id", orgId).eq("setting_key", key).single();
  const prev = (existing?.setting_value as { verified?: boolean; secondary?: string }) || {};
  const { error } = await supabase.from("sales_guide_settings").upsert(
    { org_id: orgId, setting_key: key, setting_value: { ...prev, verified: phoneVerified }, updated_at: new Date().toISOString() },
    { onConflict: "org_id,setting_key" }
  );
  if (error) throw error;
}

export async function upsertClientSecondaryPhone(clientKey: string, secondaryPhone: string): Promise<void> {
  const supabase = createClient();
  const orgId = getOrgId();
  const key = `client_phones_${clientKey}`;
  const { data: existing } = await supabase.from("sales_guide_settings").select("setting_value").eq("org_id", orgId).eq("setting_key", key).single();
  const prev = (existing?.setting_value as { verified?: boolean; secondary?: string }) || {};
  const { error } = await supabase.from("sales_guide_settings").upsert(
    { org_id: orgId, setting_key: key, setting_value: { ...prev, secondary: secondaryPhone }, updated_at: new Date().toISOString() },
    { onConflict: "org_id,setting_key" }
  );
  if (error) throw error;
}

export async function upsertClientPhoneData(clientKey: string, fields: Partial<ClientPhoneData>): Promise<void> {
  const supabase = createClient();
  const orgId = getOrgId();
  const key = `client_phones_${clientKey}`;
  const { data: existing } = await supabase.from("sales_guide_settings").select("setting_value").eq("org_id", orgId).eq("setting_key", key).single();
  const prev = (existing?.setting_value as ClientPhoneData) || {};
  const { error } = await supabase.from("sales_guide_settings").upsert(
    { org_id: orgId, setting_key: key, setting_value: { ...prev, ...fields }, updated_at: new Date().toISOString() },
    { onConflict: "org_id,setting_key" }
  );
  if (error) throw error;
}

export async function upsertClientBio(clientKey: string, bio: string, userName?: string): Promise<void> {
  const supabase = createClient();
  const orgId = getOrgId();
  const { error } = await supabase
    .from("client_bios")
    .upsert(
      { org_id: orgId, client_key: clientKey, bio, updated_by: userName || null, updated_at: new Date().toISOString() },
      { onConflict: "org_id,client_key" }
    );
  if (error) throw error;
}

export async function upsertClientMenuUrl(clientKey: string, menuUrl: string, userName?: string): Promise<void> {
  const supabase = createClient();
  const orgId = getOrgId();
  const { error } = await supabase
    .from("client_bios")
    .upsert(
      { org_id: orgId, client_key: clientKey, menu_url: menuUrl, updated_by: userName || null, updated_at: new Date().toISOString() },
      { onConflict: "org_id,client_key" }
    );
  if (error) throw error;
}

// ─── SUPERVISOR TEAMS (مشرف AI) ─────────────────────────────────────────────
// أسماء فريق الواتساب (متابعة) وفريق الاتصال (مساعدو الإغلاق) — قابلة للتعديل من صفحة مشرف AI.
export type SupervisorTeams = { wa: string[]; call: string[] };

const DEFAULT_SUPERVISOR_TEAMS: SupervisorTeams = {
  wa: ["علي", "مريم", "عواطف"],
  call: ["منال", "تغريد"],
};

export async function fetchSupervisorTeams(): Promise<SupervisorTeams> {
  const supabase = createClient();
  const { data } = await supabase
    .from("sales_guide_settings")
    .select("setting_value")
    .eq("org_id", getOrgId())
    .eq("setting_key", "supervisor_teams")
    .single();
  const v = data?.setting_value as Partial<SupervisorTeams> | null;
  return {
    wa: Array.isArray(v?.wa) ? v!.wa.filter(Boolean) : DEFAULT_SUPERVISOR_TEAMS.wa,
    call: Array.isArray(v?.call) ? v!.call.filter(Boolean) : DEFAULT_SUPERVISOR_TEAMS.call,
  };
}

export async function saveSupervisorTeams(teams: SupervisorTeams): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("sales_guide_settings").upsert(
    {
      org_id: getOrgId(),
      setting_key: "supervisor_teams",
      setting_value: {
        wa: teams.wa.map((s) => s.trim()).filter(Boolean),
        call: teams.call.map((s) => s.trim()).filter(Boolean),
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "org_id,setting_key" }
  );
  if (error) throw error;
}

// ─── DEALS ───────────────────────────────────────────────────────────────────

export async function fetchDeals(salesType?: "office" | "support"): Promise<Deal[]> {
  const supabase = createClient();
  // Supabase يرجّع 1000 صف كحد أقصى لكل طلب — نجلب على صفحات حتى لا تسقط الصفقات الأقدم
  const PAGE = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from("deals")
      .select("*")
      .eq("org_id", getOrgId());
    // نحجز: «مبيعات الدعم» مدموجة مع «المبيعات» — المبيعات تجيب كل الصفقات
    const merged = salesType === "office" && isSupportSalesMerged(getOrgId());
    if (salesType && !merged) query = query.eq("sales_type", salesType);
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows.map((d) => ({ ...d, cycle_days: computeCycleDays(d as { created_at?: string; close_date?: string }) })) as Deal[];
}

/**
 * البند 8: معرّفات التجديدات اللي لها ملاحظة في سجل المتابعة خلال الفترة (= «تم التواصل»).
 * نستثني ملاحظات «النظام» الآلية فقط.
 */
export async function fetchRenewalIdsWithNotes(fromIso: string, toIso: string): Promise<Set<string>> {
  const supabase = createClient();
  const ids = new Set<string>();
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("follow_up_notes")
      .select("entity_id, author_name")
      .eq("org_id", getOrgId())
      .eq("entity_type", "renewal")
      .gte("created_at", fromIso)
      .lte("created_at", toIso)
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data ?? []) if ((r.author_name || "") !== "النظام") ids.add(r.entity_id as string);
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

/** خفيف: جوالات كل تجديدات المنظمة — لفحص «الرقم مسجل مسبقاً» (البند 3). */
export type RenewalPhoneRow = Pick<Renewal, "id" | "customer_name" | "customer_phone" | "client_code" | "status" | "assigned_rep" | "renewal_date">;
export async function fetchRenewalPhones(): Promise<RenewalPhoneRow[]> {
  const supabase = createClient();
  const PAGE = 1000;
  const rows: RenewalPhoneRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("renewals")
      .select("id, customer_name, customer_phone, client_code, status, assigned_rep, renewal_date")
      .eq("org_id", getOrgId())
      .not("customer_phone", "is", null)
      .neq("customer_phone", "")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as RenewalPhoneRow[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/** خفيف: جوالات كل صفقات المنظمة (مكتب + دعم) — لفحص «الرقم مسجل مسبقاً» عند إضافة صفقة. */
export type DealPhoneRow = Pick<Deal, "id" | "client_name" | "client_phone" | "client_code" | "stage" | "sales_type" | "assigned_rep_name" | "deal_date">;

export async function fetchDealPhones(): Promise<DealPhoneRow[]> {
  const supabase = createClient();
  const PAGE = 1000;
  const rows: DealPhoneRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("deals")
      .select("id, client_name, client_phone, client_code, stage, sales_type, assigned_rep_name, deal_date")
      .eq("org_id", getOrgId())
      .not("client_phone", "is", null)
      .neq("client_phone", "")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as DealPhoneRow[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

function computeCycleDays(d: { created_at?: string; close_date?: string }): number {
  if (!d.created_at) return 0;
  const start = new Date(d.created_at).getTime();
  const end = d.close_date ? new Date(d.close_date).getTime() : Date.now();
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

export async function createDeal(
  deal: Omit<Deal, "id" | "org_id" | "created_at" | "updated_at">
): Promise<Deal> {
  const supabase = createClient();
  const prefix = deal.sales_type === "support" ? "D" : "S";
  deal = { ...deal, client_name: normalizeClientName(deal.client_name, deal.client_phone, "create") as string };
  const client_code = await getNextClientCode("deals", prefix);
  // Auto-trim name fields to prevent duplicates
  const trimmed = {
    ...deal,
    client_name: deal.client_name?.trim(),
    assigned_rep_name: deal.assigned_rep_name?.trim(),
    added_by_name: deal.added_by_name?.trim(),
    marketer_name: deal.marketer_name?.trim(),
  };
  const { data, error } = await supabase
    .from("deals")
    .insert({ ...trimmed, org_id: getOrgId(), client_code })
    .select()
    .single();
  if (error) throw error;
  const result = data as Deal;
  logActivity({ action: "create", section: "sales", section_label: "المبيعات", entity_id: result.id, entity_title: result.client_name, details: `صفقة جديدة بقيمة ${result.deal_value}` });
  return result;
}

export async function updateDeal(
  id: string,
  deal: Partial<Omit<Deal, "id" | "org_id">>
): Promise<Deal> {
  const supabase = createClient();
  // Auto-trim name fields
  const trimmed = { ...deal };
  if (deal.client_name !== undefined) trimmed.client_name = normalizeClientName(deal.client_name, deal.client_phone, "update") as string;
  if (trimmed.client_name) trimmed.client_name = trimmed.client_name.trim();
  if (trimmed.assigned_rep_name) trimmed.assigned_rep_name = trimmed.assigned_rep_name.trim();
  if (trimmed.marketer_name) trimmed.marketer_name = trimmed.marketer_name.trim();
  const { data, error } = await supabase
    .from("deals")
    .update({ ...trimmed, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  const result = data as Deal;
  logActivity({ action: "update", section: "sales", section_label: "المبيعات", entity_id: id, entity_title: result.client_name, details: deal.stage ? `تغيير المرحلة إلى ${deal.stage}` : "تحديث بيانات الصفقة" });
  return result;
}

export async function deleteDeal(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("deals")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
  logActivity({ action: "delete", section: "sales", section_label: "المبيعات", entity_id: id, details: "حذف صفقة" });
}

// ─── TICKETS ─────────────────────────────────────────────────────────────────

export async function fetchTickets(): Promise<Ticket[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tickets")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Ticket[];
}

export async function createTicket(
  ticket: Omit<Ticket, "id" | "org_id" | "created_at" | "updated_at">
): Promise<Ticket> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tickets")
    .insert({ ...ticket, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  const result = data as Ticket;
  logActivity({ action: "create", section: "support", section_label: "الدعم", entity_id: result.id, entity_title: result.client_name, details: `تذكرة جديدة: ${result.issue}` });
  return result;
}

export async function updateTicket(
  id: string,
  ticket: Partial<Omit<Ticket, "id" | "org_id">>
): Promise<Ticket> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({ ...ticket, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  const result = data as Ticket;
  logActivity({ action: "update", section: "support", section_label: "الدعم", entity_id: id, entity_title: result.client_name, details: ticket.status ? `تغيير الحالة إلى ${ticket.status}` : "تحديث التذكرة" });
  return result;
}

export async function deleteTicket(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("tickets")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
  logActivity({ action: "delete", section: "support", section_label: "الدعم", entity_id: id, details: "حذف تذكرة" });
}

// ─── EMPLOYEES ───────────────────────────────────────────────────────────────

export async function fetchEmployees(): Promise<Employee[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employees")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Employee[];
}

export async function createEmployee(
  emp: Omit<Employee, "id" | "org_id" | "created_at">
): Promise<Employee> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employees")
    .insert({ ...emp, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  const result = data as Employee;
  logActivity({ action: "create", section: "team", section_label: "الفريق", entity_id: result.id, entity_title: result.name, details: "إضافة موظف جديد" });
  return result;
}

export async function updateEmployee(
  id: string,
  emp: Partial<Omit<Employee, "id" | "org_id">>
): Promise<Employee> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employees")
    .update(emp)
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  const result = data as Employee;
  logActivity({ action: "update", section: "team", section_label: "الفريق", entity_id: id, entity_title: result.name, details: "تحديث بيانات الموظف" });
  return result;
}

export async function deleteEmployee(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("employees")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
  logActivity({ action: "delete", section: "team", section_label: "الفريق", entity_id: id, details: "حذف موظف" });
}

// ─── PROJECTS ────────────────────────────────────────────────────────────────

export async function fetchProjects(): Promise<Project[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Project[];
}

export async function createProject(
  proj: Omit<Project, "id" | "org_id" | "created_at" | "updated_at">
): Promise<Project> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("projects")
    .insert({ ...proj, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  const result = data as Project;
  logActivity({ action: "create", section: "development", section_label: "التطويرات", entity_id: result.id, entity_title: result.name, details: "مشروع جديد" });
  return result;
}

export async function updateProject(
  id: string,
  proj: Partial<Omit<Project, "id" | "org_id">>
): Promise<Project> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("projects")
    .update({ ...proj, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  const result = data as Project;
  logActivity({ action: "update", section: "development", section_label: "التطويرات", entity_id: id, entity_title: result.name, details: proj.progress !== undefined ? `تقدم المشروع ${proj.progress}%` : "تحديث المشروع" });
  return result;
}

// ─── PARTNERSHIPS ─────────────────────────────────────────────────────────────

export async function fetchPartnerships(): Promise<Partnership[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("partnerships")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Partnership[];
}

export async function createPartnership(
  p: Omit<Partnership, "id" | "org_id" | "created_at" | "updated_at">
): Promise<Partnership> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("partnerships")
    .insert({ ...p, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  const result = data as Partnership;
  logActivity({ action: "create", section: "partnerships", section_label: "الشراكات", entity_id: result.id, entity_title: result.name, details: "شراكة جديدة" });
  return result;
}

export async function updatePartnership(
  id: string,
  p: Partial<Omit<Partnership, "id" | "org_id">>
): Promise<Partnership> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("partnerships")
    .update({ ...p, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  const result = data as Partnership;
  logActivity({ action: "update", section: "partnerships", section_label: "الشراكات", entity_id: id, entity_title: result.name, details: "تحديث الشراكة" });
  return result;
}

export async function deletePartnership(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("partnerships")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
  logActivity({ action: "delete", section: "partnerships", section_label: "الشراكات", entity_id: id, details: "حذف شراكة" });
}

// ─── REVIEWS ─────────────────────────────────────────────────────────────────

export async function fetchReviews(): Promise<Review[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("reviews")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Review[];
}

export async function createReview(
  review: Omit<Review, "id" | "org_id" | "created_at" | "updated_at">
): Promise<Review> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("reviews")
    .insert({ ...review, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  const result = data as Review;
  logActivity({ action: "create", section: "satisfaction", section_label: "رضا العملاء", entity_id: result.id, entity_title: result.customer_name, details: `تقييم ${result.stars} نجوم` });
  return result;
}

export async function updateReview(
  id: string,
  review: Partial<Omit<Review, "id" | "org_id">>
): Promise<Review> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("reviews")
    .update({ ...review, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  const result = data as Review;
  logActivity({ action: "update", section: "satisfaction", section_label: "رضا العملاء", entity_id: id, entity_title: result.customer_name, details: "تحديث التقييم" });
  return result;
}

export async function deleteReview(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("reviews")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
  logActivity({ action: "delete", section: "satisfaction", section_label: "رضا العملاء", entity_id: id, details: "حذف تقييم" });
}

// ─── RENEWALS ────────────────────────────────────────────────────────────────

export async function fetchRenewals(): Promise<Renewal[]> {
  const supabase = createClient();
  // Supabase يرجّع 1000 صف كحد أقصى لكل طلب — نجلب على صفحات حتى لا تسقط تجديدات
  const PAGE = 1000;
  const rows: Renewal[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("renewals")
      .select("*")
      .eq("org_id", getOrgId())
      .order("renewal_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as Renewal[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export async function createRenewal(
  renewal: Omit<Renewal, "id" | "org_id" | "created_at" | "updated_at">
): Promise<Renewal> {
  const supabase = createClient();
  renewal = { ...renewal, customer_name: normalizeClientName(renewal.customer_name, renewal.customer_phone, "create") as string };
  const client_code = await getNextClientCode("renewals", "R");
  // Auto-trim name fields
  const trimmed = {
    ...renewal,
    customer_name: renewal.customer_name?.trim(),
    assigned_rep: renewal.assigned_rep?.trim(),
  };
  const { data, error } = await supabase
    .from("renewals")
    .insert({ ...trimmed, org_id: getOrgId(), client_code })
    .select()
    .single();
  if (error) throw error;
  const result = data as Renewal;
  logActivity({ action: "create", section: "renewals", section_label: "التجديدات", entity_id: result.id, entity_title: result.customer_name, details: `تجديد ${result.plan_name}` });
  return result;
}

export async function updateRenewal(
  id: string,
  renewal: Partial<Omit<Renewal, "id" | "org_id">>
): Promise<Renewal> {
  const supabase = createClient();
  // Auto-trim name fields
  const trimmed = { ...renewal };
  if (renewal.customer_name !== undefined) trimmed.customer_name = normalizeClientName(renewal.customer_name, renewal.customer_phone, "update") as string;
  if (trimmed.customer_name) trimmed.customer_name = trimmed.customer_name.trim();
  if (trimmed.assigned_rep) trimmed.assigned_rep = trimmed.assigned_rep.trim();
  const { data, error } = await supabase
    .from("renewals")
    .update({ ...trimmed, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  const result = data as Renewal;
  logActivity({ action: "update", section: "renewals", section_label: "التجديدات", entity_id: id, entity_title: result.customer_name, details: renewal.status ? `تغيير الحالة إلى ${renewal.status}` : "تحديث التجديد" });
  return result;
}

export async function deleteRenewal(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("renewals")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
  logActivity({ action: "delete", section: "renewals", section_label: "التجديدات", entity_id: id, details: "حذف تجديد" });
}

// ─── BATCH INSERTS ───────────────────────────────────────────────────────────

export async function insertManyDeals(
  deals: Omit<Deal, "id" | "org_id" | "created_at" | "updated_at">[]
): Promise<number> {
  if (deals.length === 0) return 0;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("deals")
    .insert(deals.map((d) => ({ ...d, org_id: getOrgId() })))
    .select("id");
  if (error) throw error;
  return data?.length ?? 0;
}

export async function insertManyTickets(
  tickets: Omit<Ticket, "id" | "org_id" | "created_at" | "updated_at">[]
): Promise<number> {
  if (tickets.length === 0) return 0;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tickets")
    .insert(tickets.map((t) => ({ ...t, org_id: getOrgId() })))
    .select("id");
  if (error) throw error;
  return data?.length ?? 0;
}

export async function insertManyRenewals(
  renewals: Omit<Renewal, "id" | "org_id" | "created_at" | "updated_at">[]
): Promise<number> {
  if (renewals.length === 0) return 0;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("renewals")
    .insert(renewals.map((r) => ({ ...r, org_id: getOrgId() })))
    .select("id");
  if (error) throw error;
  return data?.length ?? 0;
}

// ─── EXCEL UPLOAD HISTORY ────────────────────────────────────────────────────

export interface UploadRecord {
  id: string;
  filename: string;
  deals_imported: number;
  tickets_imported: number;
  renewals_imported: number;
  status: string;
  created_at: string;
}

export async function saveUploadRecord(record: {
  filename: string;
  sheets_count: number;
  deals_imported: number;
  tickets_imported: number;
  renewals_imported: number;
  status: string;
}): Promise<void> {
  const supabase = createClient();
  await supabase
    .from("excel_uploads")
    .insert({ ...record, org_id: getOrgId() });
}

export async function fetchUploadHistory(): Promise<UploadRecord[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("excel_uploads")
    .select("id, filename, deals_imported, tickets_imported, renewals_imported, status, created_at")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []) as UploadRecord[];
}

// ─── KPI SNAPSHOTS ───────────────────────────────────────────────────────────

export async function fetchKpiSnapshots(): Promise<KPISnapshot[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("kpi_snapshots")
    .select("*")
    .eq("org_id", getOrgId())
    .order("year", { ascending: true })
    .order("month", { ascending: true });
  if (error) throw error;
  return (data ?? []) as KPISnapshot[];
}

// ─── SALES ACTIVITIES ─────────────────────────────────────────────────────────

export async function fetchSalesActivities(dateFrom?: string, dateTo?: string): Promise<SalesActivity[]> {
  const supabase = createClient();
  let query = supabase
    .from("sales_activities")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (dateFrom) query = query.gte("activity_date", dateFrom);
  if (dateTo) query = query.lte("activity_date", dateTo);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as SalesActivity[];
}

export async function createSalesActivity(
  activity: Omit<SalesActivity, "id" | "org_id" | "created_at">
): Promise<SalesActivity> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_activities")
    .insert({ ...activity, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as SalesActivity;
}

export async function deleteSalesActivity(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("sales_activities")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
}

// ─── SALES TARGETS ──────────────────────────────────────────────────────────

export async function fetchSalesTargets(): Promise<SalesTarget[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_targets")
    .select("*")
    .eq("org_id", getOrgId())
    .order("period_type");
  if (error) throw error;
  return (data ?? []) as SalesTarget[];
}

export async function upsertSalesTarget(
  target: Omit<SalesTarget, "id" | "org_id" | "created_at" | "updated_at">
): Promise<SalesTarget> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_targets")
    .upsert(
      { ...target, org_id: getOrgId(), updated_at: new Date().toISOString() },
      { onConflict: "org_id,period_type,target_key" }
    )
    .select()
    .single();
  if (error) throw error;
  return data as SalesTarget;
}

// ─── REP WEEKLY SCORES ──────────────────────────────────────────────────────

export async function fetchRepWeeklyScores(weekStart?: string): Promise<RepWeeklyScore[]> {
  const supabase = createClient();
  let query = supabase
    .from("rep_weekly_scores")
    .select("*")
    .eq("org_id", getOrgId())
    .order("total_points", { ascending: false });
  if (weekStart) query = query.eq("week_start", weekStart);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as RepWeeklyScore[];
}

export async function createRepWeeklyScore(
  score: Omit<RepWeeklyScore, "id" | "org_id" | "created_at">
): Promise<RepWeeklyScore> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("rep_weekly_scores")
    .insert({ ...score, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as RepWeeklyScore;
}

// ─── PIP PLANS ──────────────────────────────────────────────────────────────

export async function fetchPipPlans(): Promise<PipPlan[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pip_plans")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as PipPlan[];
}

export async function createPipPlan(
  plan: Omit<PipPlan, "id" | "org_id" | "created_at" | "updated_at">
): Promise<PipPlan> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pip_plans")
    .insert({ ...plan, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as PipPlan;
}

export async function updatePipPlan(
  id: string,
  plan: Partial<Omit<PipPlan, "id" | "org_id">>
): Promise<PipPlan> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("pip_plans")
    .update({ ...plan, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  return data as PipPlan;
}

// ─── SALES GUIDE SETTINGS ──────────────────────────────────────────────────

export async function fetchSalesGuideSettings(): Promise<SalesGuideSetting[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_guide_settings")
    .select("*")
    .eq("org_id", getOrgId());
  if (error) throw error;
  return (data ?? []) as SalesGuideSetting[];
}

export async function upsertSalesGuideSetting(
  setting_key: string,
  setting_value: unknown
): Promise<SalesGuideSetting> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_guide_settings")
    .upsert(
      { setting_key, setting_value, org_id: getOrgId(), updated_at: new Date().toISOString() },
      { onConflict: "org_id,setting_key" }
    )
    .select()
    .single();
  if (error) throw error;
  return data as SalesGuideSetting;
}

// ─── SALES MESSAGES & SCRIPTS ──────────────────────────────────────────────

export async function fetchSalesMessages(msgType?: string, product?: string): Promise<SalesMessage[]> {
  const supabase = createClient();
  let query = supabase
    .from("sales_messages")
    .select("*")
    .eq("org_id", getOrgId())
    .order("avg_rating", { ascending: false });
  if (msgType) query = query.eq("msg_type", msgType);
  if (product) query = query.eq("product", product);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as SalesMessage[];
}

export async function createSalesMessage(
  msg: Omit<SalesMessage, "id" | "org_id" | "avg_rating" | "ratings_count" | "created_at" | "updated_at">
): Promise<SalesMessage> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_messages")
    .insert({ ...msg, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as SalesMessage;
}

export async function updateSalesMessage(
  id: string,
  msg: Partial<Pick<SalesMessage, "title" | "content" | "category">>
): Promise<SalesMessage> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_messages")
    .update({ ...msg, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  return data as SalesMessage;
}

export async function deleteSalesMessage(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("sales_messages")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
}

export async function fetchMessageRatings(messageId: string): Promise<SalesMessageRating[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_message_ratings")
    .select("*")
    .eq("message_id", messageId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SalesMessageRating[];
}

export async function addMessageRating(
  messageId: string,
  rating: number,
  comment?: string,
  ratedBy?: string
): Promise<SalesMessageRating> {
  const supabase = createClient();

  // Insert rating
  const { data, error } = await supabase
    .from("sales_message_ratings")
    .insert({ message_id: messageId, org_id: getOrgId(), rating, comment, rated_by: ratedBy })
    .select()
    .single();
  if (error) throw error;

  // Update average on the message
  const { data: allRatings } = await supabase
    .from("sales_message_ratings")
    .select("rating")
    .eq("message_id", messageId);

  if (allRatings && allRatings.length > 0) {
    const avg = allRatings.reduce((s, r) => s + r.rating, 0) / allRatings.length;
    await supabase
      .from("sales_messages")
      .update({ avg_rating: Math.round(avg * 10) / 10, ratings_count: allRatings.length })
      .eq("id", messageId);
  }

  return data as SalesMessageRating;
}

// ─── Referrals ─────────────────────────────────────────────────────────────

export async function fetchReferrals(): Promise<Referral[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("referrals")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  return (data || []) as Referral[];
}

export async function createReferral(
  referral: Omit<Referral, "id" | "org_id" | "created_at" | "updated_at">
): Promise<Referral> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("referrals")
    .insert({ ...referral, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as Referral;
}

export async function updateReferral(
  id: string,
  referral: Partial<Omit<Referral, "id" | "org_id">>
): Promise<Referral> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("referrals")
    .update({ ...referral, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as Referral;
}

// ─── Weekly Retention Stats (computed from real data) ──────────────────────

export async function fetchWeeklyRetentionStats(): Promise<{
  renewed: number;
  expiring: number;
  contacted: number;
  upsell: number;
  renewRate: number;
}> {
  const supabase = createClient();
  const orgId = getOrgId();
  const now = new Date();
  const dayOfWeek = now.getDay();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
  weekStart.setHours(0, 0, 0, 0);
  const weekStartStr = saudiDateStr(weekStart);
  const todayStr = saudiDateStr(now);

  // Next 14 days for expiring
  const expiringEnd = new Date(now);
  expiringEnd.setDate(now.getDate() + 14);
  const expiringEndStr = saudiDateStr(expiringEnd);

  // Renewals completed this week
  const { data: renewedData } = await supabase
    .from("renewals")
    .select("id")
    .eq("org_id", orgId)
    .eq("status", "مكتمل")
    .gte("updated_at", weekStartStr);
  const renewed = renewedData?.length || 0;

  // Subscriptions expiring in next 14 days
  const { data: expiringData } = await supabase
    .from("renewals")
    .select("id")
    .eq("org_id", orgId)
    .neq("status", "مكتمل")
    .neq("status", "ملغي بسبب")
    .gte("renewal_date", todayStr)
    .lte("renewal_date", expiringEndStr);
  const expiring = expiringData?.length || 0;

  // Contacted this week (status = جاري المتابعة and updated this week)
  const { data: contactedData } = await supabase
    .from("renewals")
    .select("id")
    .eq("org_id", orgId)
    .eq("status", "جاري المتابعة")
    .gte("updated_at", weekStartStr);
  const contacted = contactedData?.length || 0;

  // Upsell: deals closed this week with source "جديد لعميل حالي"
  const { data: upsellData } = await supabase
    .from("deals")
    .select("id")
    .eq("org_id", orgId)
    .eq("stage", "مكتملة")
    .eq("source", "جديد لعميل حالي")
    .gte("updated_at", weekStartStr);
  const upsell = upsellData?.length || 0;

  // Renewal rate: completed / (completed + cancelled) this month
  const monthStart = saudiDateStr(new Date(now.getFullYear(), now.getMonth(), 1));
  const { data: allDueData } = await supabase
    .from("renewals")
    .select("status")
    .eq("org_id", orgId)
    .gte("renewal_date", monthStart)
    .lte("renewal_date", todayStr);
  const allDue = allDueData || [];
  const completedCount = allDue.filter((r) => r.status === "مكتمل").length;
  const renewRate = allDue.length > 0 ? Math.round((completedCount / allDue.length) * 100) : 0;

  return { renewed, expiring, contacted, upsell, renewRate };
}

export async function fetchWeeklyReferralStats(): Promise<{
  active: number;
  newRefs: number;
  converted: number;
  rewards: number;
  convRate: number;
}> {
  const supabase = createClient();
  const orgId = getOrgId();
  const now = new Date();
  const dayOfWeek = now.getDay();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
  weekStart.setHours(0, 0, 0, 0);
  const weekStartStr = saudiDateStr(weekStart);

  // All referrals for org
  const { data: allRefs } = await supabase
    .from("referrals")
    .select("*")
    .eq("org_id", orgId);
  const refs = (allRefs || []) as Referral[];

  // Active referrers (unique referrer names)
  const activeReferrers = new Set(refs.map((r) => r.referrer_name));
  const active = activeReferrers.size;

  // New referrals this week
  const newRefs = refs.filter((r) => r.created_at >= weekStartStr).length;

  // Converted
  const convertedCount = refs.filter((r) => r.converted).length;

  // Rewards paid
  const rewards = refs.filter((r) => r.reward_paid).reduce((s, r) => s + r.reward_amount, 0);

  // Conversion rate
  const convRate = refs.length > 0 ? Math.round((convertedCount / refs.length) * 100) : 0;

  return { active, newRefs, converted: convertedCount, rewards, convRate };
}

// ─── Monthly Expenses ──────────────────────────────────────────────────────

export async function fetchMonthlyExpenses(month?: number, year?: number): Promise<MonthlyExpense[]> {
  const supabase = createClient();
  let query = supabase
    .from("monthly_expenses")
    .select("*")
    .eq("org_id", getOrgId())
    .order("amount", { ascending: false });

  if (month !== undefined && year !== undefined) {
    query = query.eq("month", month).eq("year", year);
  }

  const { data } = await query;
  return (data || []) as MonthlyExpense[];
}

export async function createExpense(
  expense: Omit<MonthlyExpense, "id" | "org_id" | "created_at" | "updated_at">
): Promise<MonthlyExpense> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("monthly_expenses")
    .insert({ ...expense, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as MonthlyExpense;
}

export async function updateExpense(
  id: string,
  expense: Partial<Omit<MonthlyExpense, "id" | "org_id">>
): Promise<MonthlyExpense> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("monthly_expenses")
    .update({ ...expense, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as MonthlyExpense;
}

export async function deleteExpense(id: string): Promise<void> {
  const supabase = createClient();
  await supabase.from("monthly_expenses").delete().eq("id", id);
}

// ─── Monthly Budget ─────────────────────────────────────────────────────────

export async function fetchMonthlyBudget(month: number, year: number): Promise<MonthlyBudget[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("monthly_budget")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("month", month)
    .eq("year", year)
    .order("planned_amount", { ascending: false });
  if (error) throw error;
  return (data ?? []) as MonthlyBudget[];
}

export async function upsertBudgetItem(item: {
  category: string;
  planned_amount: number;
  month: number;
  year: number;
  notes?: string;
}): Promise<MonthlyBudget> {
  const supabase = createClient();
  const orgId = getOrgId();
  const { data, error } = await supabase
    .from("monthly_budget")
    .upsert(
      {
        org_id: orgId,
        category: item.category,
        planned_amount: item.planned_amount,
        month: item.month,
        year: item.year,
        notes: item.notes || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "org_id,category,month,year" }
    )
    .select()
    .single();
  if (error) throw error;
  return data as MonthlyBudget;
}

export async function deleteBudgetItem(id: string): Promise<void> {
  const supabase = createClient();
  await supabase.from("monthly_budget").delete().eq("id", id);
}

export async function copyBudgetFromPreviousMonth(month: number, year: number): Promise<MonthlyBudget[]> {
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevBudget = await fetchMonthlyBudget(prevMonth, prevYear);
  if (prevBudget.length === 0) return [];
  const results: MonthlyBudget[] = [];
  for (const item of prevBudget) {
    const created = await upsertBudgetItem({
      category: item.category,
      planned_amount: item.planned_amount,
      month,
      year,
      notes: item.notes,
    });
    results.push(created);
  }
  return results;
}

// ─── Startup Costs ──────────────────────────────────────────────────────────

export async function fetchStartupCosts(): Promise<StartupCost[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("startup_costs")
    .select("*")
    .eq("org_id", getOrgId())
    .order("amount", { ascending: false });
  if (error) throw error;
  return (data ?? []) as StartupCost[];
}

export async function createStartupCost(item: Omit<StartupCost, "id" | "org_id" | "created_at" | "updated_at">): Promise<StartupCost> {
  const supabase = createClient();
  const clean: Record<string, unknown> = { org_id: getOrgId() };
  for (const [k, v] of Object.entries(item)) {
    if (v !== undefined && v !== "") clean[k] = v;
  }
  const { data, error } = await supabase.from("startup_costs").insert(clean).select().single();
  if (error) throw error;
  return data as StartupCost;
}

export async function updateStartupCost(id: string, updates: Partial<StartupCost>): Promise<StartupCost> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("startup_costs")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as StartupCost;
}

export async function deleteStartupCost(id: string): Promise<void> {
  const supabase = createClient();
  await supabase.from("startup_costs").delete().eq("id", id);
}

// ─── Marketers ──────────────────────────────────────────────────────────────

export async function fetchMarketers(): Promise<Marketer[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("marketers")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Marketer[];
}

export async function createMarketer(
  marketer: Omit<Marketer, "id" | "org_id" | "created_at" | "updated_at">
): Promise<Marketer> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("marketers")
    .insert({ ...marketer, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as Marketer;
}

export async function updateMarketer(
  id: string,
  marketer: Partial<Omit<Marketer, "id" | "org_id">>
): Promise<Marketer> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("marketers")
    .update({ ...marketer, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  return data as Marketer;
}

export async function deleteMarketer(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("marketers")
    .delete()
    .eq("id", id)
    .eq("org_id", getOrgId());
  if (error) throw error;
}

// ─── FOLLOW-UP NOTES ──────────────────────────────────────────────────────────

export async function fetchFollowUpNotes(entityType: "deal" | "renewal" | "ticket", entityId: string): Promise<FollowUpNote[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("follow_up_notes")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as FollowUpNote[];
}

export async function createFollowUpNote(
  entityType: "deal" | "renewal" | "ticket",
  entityId: string,
  note: string,
  authorName: string,
  /** البند 10: نوع القرار المطلوب من المدير (خصم/استثناء دفع/...) — يُرسل فقط لو موجود */
  decisionType?: string | null
): Promise<FollowUpNote> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("follow_up_notes")
    .insert({
      org_id: getOrgId(), entity_type: entityType, entity_id: entityId, note, author_name: authorName,
      ...(decisionType ? { decision_type: decisionType, decision_status: "pending" } : {}),
    })
    .select()
    .single();
  if (error) throw error;
  return data as FollowUpNote;
}

export async function updateFollowUpNote(
  id: string,
  note: string,
  editorName: string
): Promise<FollowUpNote> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("follow_up_notes")
    .update({
      note,
      edited_at: new Date().toISOString(),
      edited_by: editorName,
    })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as FollowUpNote;
}

export async function deleteFollowUpNote(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("follow_up_notes")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

/** آخر ملاحظة كتبها موظف في سجل كل صفقة: معرّف الصفقة ← وقتها (الملاحظات التلقائية لا تُحتسب) */
export async function fetchDealLastManualNoteAt(): Promise<Map<string, string>> {
  const supabase = createClient();
  const PAGE = 1000;
  const latest = new Map<string, string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("follow_up_notes")
      .select("entity_id, created_at")
      .eq("org_id", getOrgId())
      .eq("entity_type", "deal")
      .not("note", "like", "📝 تحديث تلقائي%")
      .not("note", "like", "🔄 تم إنشاء تجديد تلقائي%")
      .not("note", "like", "ℹ️ تجديد تلقائي%")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const n of data ?? []) {
      const id = n.entity_id as string;
      const at = n.created_at as string;
      const prev = latest.get(id);
      if (!prev || new Date(at) > new Date(prev)) latest.set(id, at);
    }
    if (!data || data.length < PAGE) break;
  }
  return latest;
}

/** فريق الاتصال — أي منشن لأحدهم في سجل الصفقة يعني «طلب اتصال» */
export const CALL_TEAM_MENTION_NAMES = ["منال", "Manal", "تغريد", "عواطف", "هنا", "علي", "مريم"] as const;

export function isCallTeamMention(name: string): boolean {
  const n = (name || "").trim().toLowerCase();
  // «مريم - نحجز» وأمثالها تُحسب لصاحبة الاسم
  return CALL_TEAM_MENTION_NAMES.some((c) => {
    const k = c.toLowerCase();
    return n === k || n.startsWith(k + " ");
  });
}

/** معرّفات الصفقات اللي فيها منشن لأحد فريق الاتصال */
export async function fetchDealIdsWithCallMentions(): Promise<Set<string>> {
  const supabase = createClient();
  const PAGE = 1000;
  const ids = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("mention_notifications")
      .select("entity_id, mentioned_name")
      .eq("org_id", getOrgId())
      .eq("entity_type", "deal")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const m of data ?? []) {
      if (isCallTeamMention(m.mentioned_name as string)) ids.add(m.entity_id as string);
    }
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

export async function fetchRecentFollowUpNotes(limit = 20): Promise<(FollowUpNote & { entity_name?: string })[]> {
  const supabase = createClient();
  const orgId = getOrgId();

  // Fetch recent notes
  const { data: notes, error } = await supabase
    .from("follow_up_notes")
    .select("*")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  if (!notes || notes.length === 0) return [];

  // Get entity names from deals and renewals
  const dealIds = notes.filter(n => n.entity_type === "deal").map(n => n.entity_id);
  const renewalIds = notes.filter(n => n.entity_type === "renewal").map(n => n.entity_id);

  const nameMap: Record<string, string> = {};

  if (dealIds.length > 0) {
    const { data: deals } = await supabase.from("deals").select("id, client_name").in("id", dealIds);
    deals?.forEach(d => { nameMap[d.id] = d.client_name; });
  }
  if (renewalIds.length > 0) {
    const { data: renewals } = await supabase.from("renewals").select("id, customer_name").in("id", renewalIds);
    renewals?.forEach(r => { nameMap[r.id] = r.customer_name; });
  }

  return notes.map(n => ({ ...n, entity_name: nameMap[n.entity_id] || "" })) as (FollowUpNote & { entity_name?: string })[];
}

export async function createMentionNotification(
  noteId: string,
  entityType: "deal" | "renewal" | "ticket",
  entityId: string,
  entityName: string,
  mentionedName: string,
  authorName: string,
  noteText: string,
  /** البند 10: منشن «يحتاج قرار المدير» */
  decisionType?: string | null
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("mention_notifications").insert({
    org_id: getOrgId(),
    note_id: noteId,
    entity_type: entityType,
    entity_id: entityId,
    entity_name: entityName,
    mentioned_name: mentionedName,
    author_name: authorName,
    note_text: noteText,
    ...(decisionType ? { needs_decision: true, decision_type: decisionType, decision_status: "pending" } : {}),
  });
  if (error) throw error;
}

// ─── البند 10: قرارات المدير ────────────────────────────────────────────────
export const DECISION_TYPES = ["خصم", "استثناء دفع", "تفعيل قبل الدفع", "أخرى"] as const;

/** مدراء المنشنات (سوبر أدمن أو دور «مدير/admin») — يستلمون «يحتاج قرار» لو ما انذكر مدير بالاسم */
export async function fetchDecisionManagers(): Promise<string[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("user_profiles")
    .select("name, is_super_admin, is_active, roles(name)")
    .eq("org_id", getOrgId());
  if (error) throw error;
  return (data ?? [])
    .filter((u) => {
      const role = (Array.isArray(u.roles) ? u.roles[0] : u.roles) as { name?: string } | null;
      return u.is_active !== false && (u.is_super_admin === true || role?.name === "مدير" || role?.name === "admin");
    })
    .map((u) => (u.name as string)?.trim())
    .filter((n): n is string => !!n && n !== "منال");
}

/** منشنات «تحتاج قرار» المعلّقة للمدير (كلها، مو آخر ٥٠). قبل تطبيق الـmigration ترجع []. */
export async function fetchPendingDecisionMentions(userName: string): Promise<MentionNotification[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("mention_notifications")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("mentioned_name", userName)
    .eq("needs_decision", true)
    .eq("decision_status", "pending")
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) return [];
  return (data || []) as MentionNotification[];
}

/** عدد «تحتاج قرار» المعلّقة للمدير — للعداد الأحمر. لو الأعمدة ما انضافت بعد نرجع null. */
export async function countPendingDecisions(userName: string): Promise<number | null> {
  const supabase = createClient();
  const { count, error } = await supabase
    .from("mention_notifications")
    .select("id", { count: "exact", head: true })
    .eq("org_id", getOrgId())
    .eq("mentioned_name", userName)
    .eq("needs_decision", true)
    .eq("decision_status", "pending");
  if (error) return null;
  return count ?? 0;
}

/**
 * «تم القرار»: يكتب القرار على الملاحظة الأصلية وفي سجل العميل، يقفل منشنات القرار لهذه الملاحظة،
 * ويُشعر كاتب الملاحظة (منشن عادي).
 */
export async function recordManagerDecision(m: MentionNotification, decisionText: string, managerName: string): Promise<void> {
  const supabase = createClient();
  const orgId = getOrgId();
  const text = decisionText.trim();
  if (!text) throw new Error("اكتب القرار");
  const now = new Date().toISOString();
  const { error: e1 } = await supabase.from("follow_up_notes")
    .update({ decision_status: "decided", decision_text: text, decided_by: managerName, decided_at: now })
    .eq("id", m.note_id).eq("org_id", orgId);
  if (e1) throw e1;
  const { error: e2 } = await supabase.from("mention_notifications")
    .update({ decision_status: "decided", is_read: true })
    .eq("note_id", m.note_id).eq("org_id", orgId).eq("needs_decision", true);
  if (e2) throw e2;
  const noteText = `✅ قرار المدير${m.decision_type ? ` (${m.decision_type})` : ""}: ${text}\n@${m.author_name}`;
  const created = await createFollowUpNote(m.entity_type, m.entity_id, noteText, managerName);
  if (m.author_name && m.author_name !== managerName) {
    await createMentionNotification(created.id, m.entity_type, m.entity_id, m.entity_name, m.author_name, managerName, noteText);
  }
}

export async function fetchMentionNotifications(userName: string): Promise<MentionNotification[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("mention_notifications")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("mentioned_name", userName)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data || []) as MentionNotification[];
}

export async function markMentionNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = createClient();
  await supabase
    .from("mention_notifications")
    .update({ is_read: true })
    .in("id", ids)
    .eq("org_id", getOrgId());
}

export async function markSingleMentionRead(id: string): Promise<void> {
  const supabase = createClient();
  await supabase
    .from("mention_notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("org_id", getOrgId());
}

// ─── PENDING DEALS ──────────────────────────────────────────────────────────

// تُستخدم أيضاً من صفحة /submit العامة (بدون تسجيل دخول): إضافة فقط بدون قراءة الصف بعدها،
// لأن الزائر غير المسجّل لا يملك صلاحية قراءة جدول الطلبات المعلّقة.
export async function submitPendingDeal(orgId: string, deal: Omit<PendingDeal, "id" | "status" | "reviewed_at" | "reviewed_by" | "created_at" | "updated_at">): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("pending_deals")
    .insert({ ...deal, org_id: orgId, status: "pending" });
  if (error) throw error;
}

export async function fetchPendingDeals(status?: string): Promise<PendingDeal[]> {
  const supabase = createClient();
  let query = supabase
    .from("pending_deals")
    .select("*")
    .eq("org_id", getOrgId());
  if (status) query = query.eq("status", status);
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as PendingDeal[];
}

export async function approvePendingDeal(id: string, reviewerName: string): Promise<Deal> {
  const supabase = createClient();
  // 1. Get the pending deal
  const { data: pd, error: fetchErr } = await supabase
    .from("pending_deals")
    .select("*")
    .eq("id", id)
    .single();
  if (fetchErr || !pd) throw fetchErr || new Error("Not found");

  // 2. Create real deal
  const prefix = pd.sales_type === "support" ? "D" : "S";
  const client_code = await getNextClientCode("deals", prefix);
  const dealDate = todayLocal();
  const d = new Date(dealDate);

  const { data: deal, error: createErr } = await supabase
    .from("deals")
    .insert({
      org_id: pd.org_id,
      client_code,
      sales_type: pd.sales_type || "office",
      client_name: pd.client_name,
      client_phone: pd.client_phone,
      deal_value: pd.deal_value,
      source: pd.source,
      stage: pd.stage || "قيد التواصل",
      plan: pd.plan,
      assigned_rep_name: pd.assigned_rep_name,
      notes: pd.notes,
      probability: 50,
      cycle_days: 0,
      deal_date: dealDate,
      month: d.getMonth() + 1,
      year: d.getFullYear(),
    })
    .select()
    .single();
  if (createErr) throw createErr;

  // 3. Mark pending as approved
  await supabase
    .from("pending_deals")
    .update({ status: "approved", reviewed_at: new Date().toISOString(), reviewed_by: reviewerName })
    .eq("id", id);

  return deal as Deal;
}

export async function rejectPendingDeal(id: string, reviewerName: string): Promise<void> {
  const supabase = createClient();
  await supabase
    .from("pending_deals")
    .update({ status: "rejected", reviewed_at: new Date().toISOString(), reviewed_by: reviewerName })
    .eq("id", id);
}

export async function countPendingDeals(): Promise<number> {
  const supabase = createClient();
  const { count, error } = await supabase
    .from("pending_deals")
    .select("*", { count: "exact", head: true })
    .eq("org_id", getOrgId())
    .eq("status", "pending");
  if (error) return 0;
  return count ?? 0;
}

/** الحالات اللي لازم تتابع يومياً — صفحة «هام جداً للمتابعة اليومية» */
export const URGENT_FOLLOWUP_STAGES = ["انتظار الدفع", "تجريبي", "تجهيز"] as const;

/** المدير يشوف صفقات آخر 45 يوم فقط (حسب تاريخ الصفقة، أو تاريخ الإنشاء لو ما له تاريخ) */
export const URGENT_ADMIN_DAYS = 45;

/** فلتر «تاريخ الصفقة خلال آخر N يوم» لاستعلام deals */
export function urgentSinceFilter(sinceDays: number): string {
  const from = new Date(Date.now() - sinceDays * 86400000).toISOString().slice(0, 10);
  return `deal_date.gte.${from},and(deal_date.is.null,created_at.gte.${from})`;
}

/** عدد الصفقات في الحالات المهمة — للشارة الحمراء في القائمة الجانبية. repName = صفقات موظف واحد فقط */
export async function countUrgentFollowupDeals(repName?: string, sinceDays?: number): Promise<number> {
  const supabase = createClient();
  let query = supabase
    .from("deals")
    .select("*", { count: "exact", head: true })
    .eq("org_id", getOrgId())
    .in("stage", [...URGENT_FOLLOWUP_STAGES]);
  if (repName) query = query.eq("assigned_rep_name", repName.trim());
  if (sinceDays) query = query.or(urgentSinceFilter(sinceDays));
  const { count, error } = await query;
  if (error) return 0;
  return count ?? 0;
}

// ─── TARGETING CLIENTS ──────────────────────────────────────────────────────

export async function fetchTargetClients(month: number, year: number): Promise<TargetClient[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("targeting_clients")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("month", month)
    .eq("year", year)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as TargetClient[];
}

export async function createTargetClient(
  client: Omit<TargetClient, "id" | "org_id" | "created_at" | "updated_at">
): Promise<TargetClient> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("targeting_clients")
    .insert({ ...client, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as TargetClient;
}

export async function updateTargetClient(
  id: string,
  updates: Partial<Omit<TargetClient, "id" | "org_id">>
): Promise<TargetClient> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("targeting_clients")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as TargetClient;
}

export async function deleteTargetClient(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("targeting_clients")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

export async function setDailyTargets(ids: string[], date: string, targetBy?: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("targeting_clients")
    .update({ target_date: date, target_by: targetBy ?? null, updated_at: new Date().toISOString() })
    .in("id", ids);
  if (error) throw error;
}

export async function clearDailyTarget(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("targeting_clients")
    .update({ target_date: null, target_by: null, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

// ─── DEAL ↔ TARGETING LINK ────────────────────────────────────────────────
// Selecting a deal in the sales table mirrors it into قائمة الاستهداف so the
// rep can follow up on it monthly and jump back to the deal in place.

/** deal_ids already mirrored into the targeting list for a given month/year. */
export async function fetchTargetedDealIds(
  month: number,
  year: number,
  salesType: "office" | "support"
): Promise<string[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("targeting_clients")
    .select("deal_id")
    .eq("org_id", getOrgId())
    .eq("month", month)
    .eq("year", year)
    .eq("sales_type", salesType)
    .not("deal_id", "is", null);
  if (error) throw error;
  return (data ?? []).map((r) => (r as { deal_id: string }).deal_id);
}

/**
 * Add a deal to قائمة الاستهداف and flag it as the given day's target so it
 * shows under the "هدف اليوم" filter. Idempotent per (org, deal, month, year);
 * an existing row keeps its contact progress and only gets its target_date set.
 */
export async function addDealToTargeting(
  deal: Deal,
  month: number,
  year: number,
  salesType: "office" | "support",
  targetDate: string
): Promise<void> {
  const supabase = createClient();
  const org = getOrgId();
  const { error } = await supabase
    .from("targeting_clients")
    .upsert(
      {
        org_id: org,
        deal_id: deal.id,
        sales_type: salesType,
        client_name: deal.client_name,
        client_phone: deal.client_phone || null,
        plan: deal.plan || null,
        source: deal.source || null,
        assigned_rep: deal.assigned_rep_name || null,
        month,
        year,
        contact_status: "pending",
        target_date: targetDate,
      },
      { onConflict: "org_id,deal_id,month,year", ignoreDuplicates: true }
    );
  if (error) throw error;
  // If the row already existed, the insert above was ignored — make sure it is
  // still marked as today's target without clobbering its contact_status/notes.
  const { error: updateError } = await supabase
    .from("targeting_clients")
    .update({ target_date: targetDate, updated_at: new Date().toISOString() })
    .eq("org_id", org)
    .eq("deal_id", deal.id)
    .eq("month", month)
    .eq("year", year);
  if (updateError) throw updateError;
}

/** Remove a deal's mirrored row from قائمة الاستهداف. */
export async function removeDealFromTargeting(
  dealId: string,
  month: number,
  year: number
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("targeting_clients")
    .delete()
    .eq("org_id", getOrgId())
    .eq("deal_id", dealId)
    .eq("month", month)
    .eq("year", year);
  if (error) throw error;
}

// ─── SUBSCRIBERS → TARGETING ──────────────────────────────────────────────
// Pull subscribed customers (basic-plan renewals + closed support sales) into
// قائمة الاستهداف with a per-client recommendation, for the loyalty-cards /
// cashier campaign. Re-running is safe: existing rows only get their
// recommendation refreshed, never their contact progress.

async function fetchAllRows<T>(table: string, apply?: (q: any) => any): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const supabase = createClient();
  const PAGE = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from(table).select("*").eq("org_id", getOrgId());
    if (apply) query = apply(query);
    const { data, error } = await query.order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export async function fetchSubscriberCandidates(): Promise<SubscriberCandidate[]> {
  const [renewals, supportDeals, openTickets] = await Promise.all([
    fetchAllRows<Renewal>("renewals"),
    fetchAllRows<Deal>("deals", (q) => q.eq("sales_type", "support").eq("stage", "مكتملة")),
    fetchAllRows<Ticket>("tickets", (q) => q.neq("status", "محلول")),
  ]);
  return buildSubscriberCandidates(renewals, supportDeals, openTickets);
}

export async function importSubscribersToTargeting(
  candidates: SubscriberCandidate[],
  existing: TargetClient[],
  month: number,
  year: number
): Promise<{ inserted: number; refreshed: number }> {
  const supabase = createClient();
  const org = getOrgId();
  const { toInsert, toRefresh } = diffAgainstExisting(candidates, existing);

  if (toInsert.length > 0) {
    const { error } = await supabase.from("targeting_clients").insert(
      toInsert.map((c) => ({
        org_id: org,
        client_name: c.client_name,
        client_phone: c.client_phone || null,
        plan: c.plan || null,
        source: c.source,
        assigned_rep: c.assigned_rep || null,
        deal_id: c.deal_id || null,
        sales_type: c.sales_type || null,
        recommendation: c.recommendation,
        recommendation_priority: c.recommendation_priority,
        expiry_date: c.expiry_date || null,
        month,
        year,
        contact_status: "pending",
      }))
    );
    if (error) throw error;
  }

  const now = new Date().toISOString();
  for (const { id, c } of toRefresh) {
    const { error } = await supabase
      .from("targeting_clients")
      .update({
        recommendation: c.recommendation,
        recommendation_priority: c.recommendation_priority,
        expiry_date: c.expiry_date || null,
        updated_at: now,
      })
      .eq("id", id);
    if (error) throw error;
  }

  return { inserted: toInsert.length, refreshed: toRefresh.length };
}

// ─── TARGETING: CLIENT LOG + TRANSFER ─────────────────────────────────────

export async function fetchTargetClientLogs(clientId: string): Promise<TargetClientLog[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("targeting_client_logs")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as TargetClientLog[];
}

export async function addTargetClientLog(
  log: Omit<TargetClientLog, "id" | "org_id" | "created_at">
): Promise<TargetClientLog> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("targeting_client_logs")
    .insert({ ...log, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as TargetClientLog;
}

/** Successful upgrades (transfers) made today across all months, by employee. */
export async function fetchTodayUpgrades(): Promise<{ transferred_by: string | null }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("targeting_clients")
    .select("transferred_by")
    .eq("org_id", getOrgId())
    .gte("transferred_at", `${todayLocal()}T00:00:00+03:00`);
  if (error) throw error;
  return (data ?? []) as { transferred_by: string | null }[];
}

export interface TargetTransferInput {
  destination: "support" | "renewals";
  plan: string;
  value: number;
  assignedRep?: string;
  note?: string;
  author: string;
}

/**
 * The client agreed: create a deal in مبيعات الدعم (awaiting payment) or a
 * renewal in التجديدات, then mark the targeting row as transferred and log it.
 */
export async function transferTargetClient(
  client: TargetClient,
  input: TargetTransferInput
): Promise<TargetClient> {
  const today = todayLocal();
  const [y, m] = today.split("-").map(Number);
  const noteText = `من قائمة الاستهداف — وافق العميل على ${input.plan}${input.note ? ` — ${input.note}` : ""} (${input.author})`;

  let ref: string;
  if (input.destination === "support") {
    const deal = await createDeal({
      client_name: client.client_name,
      client_phone: client.client_phone,
      deal_value: input.value,
      assigned_rep_name: input.assignedRep,
      source: "قائمة الاستهداف",
      stage: "انتظار الدفع",
      plan: input.plan,
      deal_date: today,
      probability: 90,
      notes: noteText,
      last_contact: today,
      cycle_days: 0,
      month: m,
      year: y,
      // نحجز: مبيعات الدعم مدموجة مع المبيعات
      sales_type: isSupportSalesMerged(getOrgId()) ? "office" : "support",
    });
    ref = deal.id;
  } else {
    const renewal = await createRenewal({
      customer_name: client.client_name,
      customer_phone: client.client_phone,
      plan_name: input.plan,
      plan_price: input.value,
      renewal_date: today,
      status: "انتظار الدفع",
      assigned_rep: input.assignedRep,
      notes: noteText,
    });
    ref = renewal.id;
  }

  const updated = await updateTargetClient(client.id, {
    transferred_to: input.destination,
    transferred_at: new Date().toISOString(),
    transferred_ref: ref,
    transferred_by: input.author,
    contact_status: "contacted",
  });

  await addTargetClientLog({
    client_id: client.id,
    kind: "transfer",
    note: `وافق العميل — نُقل إلى ${input.destination === "support" ? "مبيعات الدعم" : "التجديدات"}: ${input.plan} بقيمة ${input.value}${input.note ? ` — ${input.note}` : ""}`,
    author_name: input.author,
  }).catch(console.error);

  return updated;
}

// ─── GIFT OFFERS ──────────────────────────────────────────────────────────

export async function fetchGiftOffers(): Promise<GiftOffer[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("gift_offers")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as GiftOffer[];
}

export async function createGiftOffer(
  offer: Partial<Omit<GiftOffer, "id" | "org_id" | "status" | "opened_at" | "accepted_at" | "rejected_at" | "created_at" | "updated_at">> & { client_name: string; entity_type: string; gift_title: string; gift_type: string }
): Promise<GiftOffer> {
  const supabase = createClient();
  // Remove undefined keys to avoid sending null to UUID columns
  const clean: Record<string, unknown> = { org_id: getOrgId(), status: "pending" };
  for (const [k, v] of Object.entries(offer)) {
    if (v !== undefined && v !== "") clean[k] = v;
  }
  const { data, error } = await supabase
    .from("gift_offers")
    .insert(clean)
    .select()
    .single();
  if (error) throw error;
  return data as GiftOffer;
}

export async function deleteGiftOffer(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("gift_offers").delete().eq("id", id);
  if (error) throw error;
}

export async function updateGiftOffer(
  id: string,
  updates: Record<string, unknown>
): Promise<GiftOffer> {
  const supabase = createClient();
  const clean: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined) clean[k] = v;
  }
  const { data, error } = await supabase
    .from("gift_offers")
    .update(clean)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as GiftOffer;
}

export async function fetchGiftOfferPublic(id: string): Promise<GiftOffer | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("gift_offers")
    .select("*")
    .eq("id", id)
    .single();
  if (error) return null;
  return data as GiftOffer;
}

export async function markGiftOpened(id: string): Promise<void> {
  const supabase = createClient();
  await supabase
    .from("gift_offers")
    .update({ status: "opened", opened_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending"]);
}

export async function markGiftAccepted(id: string): Promise<void> {
  const supabase = createClient();
  await supabase
    .from("gift_offers")
    .update({ status: "accepted", accepted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id);
}

export async function registerGiftClient(id: string, clientName: string, clientPhone: string): Promise<void> {
  const supabase = createClient();
  await supabase
    .from("gift_offers")
    .update({ client_name: clientName, client_phone: clientPhone, updated_at: new Date().toISOString() })
    .eq("id", id);
}

export async function registerGiftBundleClient(bundleId: string, clientName: string, clientPhone: string): Promise<void> {
  const supabase = createClient();
  await supabase
    .from("gift_offers")
    .update({ client_name: clientName, client_phone: clientPhone, updated_at: new Date().toISOString() })
    .eq("bundle_id", bundleId);
}

export async function markGiftRejected(id: string): Promise<void> {
  const supabase = createClient();
  await supabase
    .from("gift_offers")
    .update({ status: "rejected", rejected_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id);
}

export async function createGiftBundle(
  clientInfo: { client_name: string; client_phone?: string; entity_type: "renewal" | "deal"; entity_id?: string; box_color?: string },
  gifts: { gift_title: string; gift_description?: string; gift_type: string; gift_value?: string; gift_emoji?: string }[]
): Promise<{ bundle_id: string; offers: GiftOffer[] }> {
  const supabase = createClient();
  const bundleId = crypto.randomUUID();
  const rows = gifts.map((g) => {
    const row: Record<string, unknown> = {
      org_id: getOrgId(),
      bundle_id: bundleId,
      client_name: clientInfo.client_name,
      entity_type: clientInfo.entity_type,
      gift_title: g.gift_title,
      gift_type: g.gift_type,
      gift_emoji: g.gift_emoji || "🎁",
      box_color: clientInfo.box_color || "purple",
      status: "pending",
    };
    if (clientInfo.client_phone) row.client_phone = clientInfo.client_phone;
    if (clientInfo.entity_id) row.entity_id = clientInfo.entity_id;
    if (g.gift_description) row.gift_description = g.gift_description;
    if (g.gift_value) row.gift_value = g.gift_value;
    return row;
  });
  const { data, error } = await supabase
    .from("gift_offers")
    .insert(rows)
    .select();
  if (error) throw error;
  return { bundle_id: bundleId, offers: (data ?? []) as GiftOffer[] };
}

export async function fetchGiftBundle(bundleId: string): Promise<GiftOffer[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("gift_offers")
    .select("*")
    .eq("bundle_id", bundleId)
    .order("created_at", { ascending: true });
  if (error) return [];
  return (data ?? []) as GiftOffer[];
}

export async function deleteGiftBundle(bundleId: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("gift_offers").delete().eq("bundle_id", bundleId);
  if (error) throw error;
}

// ─── USER PROFILES (for task assignment) ────────────────────────────────────

export async function fetchUserProfiles(): Promise<{ id: string; name: string; email: string }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("user_profiles")
    .select("id, name, email")
    .eq("org_id", getOrgId())
    .order("name");
  if (error) throw error;
  return (data ?? []) as { id: string; name: string; email: string }[];
}

// ─── EMPLOYEE TASKS ─────────────────────────────────────────────────────────

export async function fetchEmployeeTasks(filters?: { assigned_to?: string; status?: string; due_date?: string }): Promise<EmployeeTask[]> {
  const supabase = createClient();
  let query = supabase.from("employee_tasks").select("*").eq("org_id", getOrgId());
  if (filters?.assigned_to) query = query.eq("assigned_to", filters.assigned_to);
  if (filters?.status) query = query.eq("status", filters.status);
  if (filters?.due_date) query = query.eq("due_date", filters.due_date);
  const { data, error } = await query.order("due_date", { ascending: true }).order("priority", { ascending: true });
  if (error) throw error;
  return (data ?? []) as EmployeeTask[];
}

export async function createEmployeeTask(
  task: Omit<EmployeeTask, "id" | "org_id" | "created_at" | "updated_at">
): Promise<EmployeeTask> {
  const supabase = createClient();
  const clean: Record<string, unknown> = { org_id: getOrgId() };
  for (const [k, v] of Object.entries(task)) {
    if (v !== undefined && v !== "") clean[k] = v;
  }
  const { data, error } = await supabase.from("employee_tasks").insert(clean).select().single();
  if (error) throw error;
  const result = data as EmployeeTask;
  logActivity({ action: "create", section: "tasks", section_label: "المهام", entity_id: result.id, entity_title: result.title, details: `مهمة جديدة لـ ${result.assigned_to_name}` });
  return result;
}

export async function updateEmployeeTask(id: string, updates: Partial<EmployeeTask>): Promise<EmployeeTask> {
  const supabase = createClient();
  const clean: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const [k, v] of Object.entries(updates)) {
    if (k !== "id" && k !== "org_id" && k !== "created_at" && v !== undefined) clean[k] = v;
  }
  if (updates.status === "completed" && !updates.completed_at) {
    clean.completed_at = new Date().toISOString();
  }
  const { data, error } = await supabase.from("employee_tasks").update(clean).eq("id", id).select().single();
  if (error) throw error;
  const result = data as EmployeeTask;
  logActivity({ action: "update", section: "tasks", section_label: "المهام", entity_id: id, entity_title: result.title, details: updates.status ? `تغيير الحالة إلى ${updates.status}` : "تحديث المهمة" });
  return result;
}

export async function deleteEmployeeTask(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("employee_tasks").delete().eq("id", id);
  if (error) throw error;
  logActivity({ action: "delete", section: "tasks", section_label: "المهام", entity_id: id, details: "حذف مهمة" });
}

// ─── DAILY AUTO-TASKS SYSTEM ──────────────────────────────────────────────

export interface DailyTaskTemplate {
  title: string;
  type: "call" | "followup" | "meeting" | "general" | "renewal" | "support";
}

const DEFAULT_DAILY_TASKS: DailyTaskTemplate[] = [
  { title: "إجراء 5 مكالمات جديدة", type: "call" },
  { title: "متابعة 3 عملاء حاليين", type: "followup" },
  { title: "تحديث Pipeline", type: "general" },
  { title: "إرسال عرض سعر واحد على الأقل", type: "general" },
];

export async function fetchDailyTasksTemplate(): Promise<DailyTaskTemplate[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("sales_guide_settings")
    .select("setting_value")
    .eq("org_id", getOrgId())
    .eq("setting_key", "daily_tasks_template")
    .single();
  if (data?.setting_value && Array.isArray(data.setting_value)) {
    return data.setting_value as DailyTaskTemplate[];
  }
  return DEFAULT_DAILY_TASKS;
}

export async function upsertDailyTasksTemplate(template: DailyTaskTemplate[]): Promise<void> {
  await upsertSalesGuideSetting("daily_tasks_template", template);
}

export async function generateDailyAutoTasks(
  userId: string,
  userName: string
): Promise<EmployeeTask[]> {
  const today = saudiDateStr();
  const dayOfWeek = new Date().getDay(); // 0=Sun, 5=Fri, 6=Sat
  // Only generate on workdays (Sun=0 through Thu=4)
  if (dayOfWeek === 5 || dayOfWeek === 6) return [];

  const supabase = createClient();
  const orgId = getOrgId();

  // Check if auto-tasks for today already exist
  const { data: existing } = await supabase
    .from("employee_tasks")
    .select("id")
    .eq("org_id", orgId)
    .eq("assigned_to", userId)
    .eq("due_date", today)
    .eq("assigned_by_name", "نظام تلقائي")
    .limit(1);

  if (existing && existing.length > 0) return [];

  // Fetch template
  const template = await fetchDailyTasksTemplate();

  // Create tasks
  const tasksToInsert = template.map((t) => ({
    org_id: orgId,
    title: t.title,
    task_type: t.type,
    priority: "medium" as const,
    status: "pending" as const,
    assigned_to: userId,
    assigned_to_name: userName,
    assigned_by: "system",
    assigned_by_name: "نظام تلقائي",
    due_date: today,
    start_date: today,
  }));

  const { data, error } = await supabase
    .from("employee_tasks")
    .insert(tasksToInsert)
    .select();
  if (error) throw error;
  return (data ?? []) as EmployeeTask[];
}

export async function fetchAllRepsDailyStats(date: string): Promise<{
  employee_id: string;
  employee_name: string;
  total: number;
  completed: number;
  rate: number;
  tasks: EmployeeTask[];
}[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employee_tasks")
    .select("*")
    .eq("org_id", getOrgId())
    .eq("due_date", date);
  if (error) throw error;
  const tasks = (data ?? []) as EmployeeTask[];

  const map = new Map<string, { name: string; total: number; completed: number; tasks: EmployeeTask[] }>();
  for (const t of tasks) {
    const existing = map.get(t.assigned_to) || { name: t.assigned_to_name, total: 0, completed: 0, tasks: [] };
    existing.total++;
    if (t.status === "completed") existing.completed++;
    existing.tasks.push(t);
    map.set(t.assigned_to, existing);
  }

  return Array.from(map.entries()).map(([id, s]) => ({
    employee_id: id,
    employee_name: s.name,
    total: s.total,
    completed: s.completed,
    rate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
    tasks: s.tasks,
  })).sort((a, b) => b.rate - a.rate);
}

export async function fetchWeeklyTaskStats(userId: string): Promise<{ completed: number; total: number }> {
  const supabase = createClient();
  const now = new Date();
  const day = now.getDay();
  const start = new Date(now);
  start.setDate(now.getDate() - day);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const startStr = saudiDateStr(start);
  const endStr = saudiDateStr(end);

  const { data, error } = await supabase
    .from("employee_tasks")
    .select("status")
    .eq("org_id", getOrgId())
    .eq("assigned_to", userId)
    .gte("due_date", startStr)
    .lte("due_date", endStr);
  if (error) throw error;
  const tasks = data ?? [];
  return {
    total: tasks.length,
    completed: tasks.filter((t) => t.status === "completed").length,
  };
}

export async function fetchMyTaskStats(userId: string): Promise<{ total: number; completed: number; pending: number; in_progress: number; overdue: number }> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employee_tasks")
    .select("status, due_date")
    .eq("org_id", getOrgId())
    .eq("assigned_to", userId);
  if (error) throw error;
  const tasks = data ?? [];
  const today = saudiDateStr();
  return {
    total: tasks.length,
    completed: tasks.filter(t => t.status === "completed").length,
    pending: tasks.filter(t => t.status === "pending").length,
    in_progress: tasks.filter(t => t.status === "in_progress").length,
    overdue: tasks.filter(t => t.status !== "completed" && t.status !== "cancelled" && t.due_date && t.due_date < today).length,
  };
}

export async function fetchTeamTaskStats(): Promise<{ employee_name: string; employee_id: string; total: number; completed: number; pending: number; completion_rate: number }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employee_tasks")
    .select("assigned_to, assigned_to_name, status")
    .eq("org_id", getOrgId());
  if (error) throw error;
  const tasks = data ?? [];
  const map = new Map<string, { name: string; total: number; completed: number; pending: number }>();
  for (const t of tasks) {
    const existing = map.get(t.assigned_to) || { name: t.assigned_to_name, total: 0, completed: 0, pending: 0 };
    existing.total++;
    if (t.status === "completed") existing.completed++;
    else if (t.status === "pending" || t.status === "in_progress") existing.pending++;
    map.set(t.assigned_to, existing);
  }
  return Array.from(map.entries()).map(([id, s]) => ({
    employee_name: s.name,
    employee_id: id,
    total: s.total,
    completed: s.completed,
    pending: s.pending,
    completion_rate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
  })).sort((a, b) => b.completion_rate - a.completion_rate);
}

// ─── PACKAGES ───────────────────────────────────────────────────────────────

export async function fetchPackages(): Promise<Package[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("packages")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data || []) as Package[];
}

export async function createPackage(
  pkg: Pick<Package, "name" | "original_price" | "is_active">
): Promise<Package> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("packages")
    .insert({ ...pkg, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as Package;
}

export async function updatePackage(
  id: string,
  updates: Partial<Pick<Package, "name" | "original_price" | "is_active">>
): Promise<Package> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("packages")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as Package;
}

export async function deletePackage(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("packages").delete().eq("id", id);
  if (error) throw error;
}

/* ─── Academy Content ─── */

export async function fetchAcademyContent(section?: "menu" | "reservations"): Promise<AcademyContent[]> {
  const supabase = createClient();
  let query = supabase.from("academy_content").select("*").order("sort_order", { ascending: true });
  if (section) query = query.eq("section", section);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as AcademyContent[];
}

export async function createAcademyContent(content: Omit<AcademyContent, "id" | "created_at" | "updated_at">): Promise<AcademyContent> {
  const supabase = createClient();
  const { data, error } = await supabase.from("academy_content").insert(content).select().single();
  if (error) throw error;
  return data as AcademyContent;
}

export async function updateAcademyContent(id: string, updates: Partial<AcademyContent>): Promise<AcademyContent> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("academy_content")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as AcademyContent;
}

export async function deleteAcademyContent(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("academy_content").delete().eq("id", id);
  if (error) throw error;
}

// ─── LEARNING ACADEMY PROGRESS ──────────────────────────────────────────────

export async function fetchLearningProgress(userId: string): Promise<string[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("academy_progress")
    .select("completed_lessons")
    .eq("user_id", userId)
    .eq("org_id", getOrgId())
    .maybeSingle();
  if (error) throw error;
  return (data?.completed_lessons as string[]) ?? [];
}

export async function saveLearningProgress(userId: string, completedLessons: string[]): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("academy_progress")
    .upsert(
      {
        user_id: userId,
        org_id: getOrgId(),
        completed_lessons: completedLessons,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,org_id" }
    );
  if (error) throw error;
}

export async function fetchAllLearningProgress(): Promise<{ user_id: string; completed_lessons: string[] }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("academy_progress")
    .select("user_id, completed_lessons")
    .eq("org_id", getOrgId());
  if (error) throw error;
  return (data ?? []) as { user_id: string; completed_lessons: string[] }[];
}

export async function fetchLearningProgressByUserIds(userIds: string[]): Promise<{ user_id: string; completed_lessons: string[] }[]> {
  if (userIds.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("academy_progress")
    .select("user_id, completed_lessons")
    .eq("org_id", getOrgId())
    .in("user_id", userIds);
  if (error) throw error;
  return (data ?? []) as { user_id: string; completed_lessons: string[] }[];
}

// ─── LEARNING STAGES ────────────────────────────────────────────────────────

export async function fetchLearningStages(): Promise<LearningStage[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("learning_stages")
    .select("*")
    .eq("org_id", getOrgId())
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []) as LearningStage[];
}

export async function createLearningStage(stage: Omit<LearningStage, "id" | "org_id" | "created_at" | "updated_at">): Promise<LearningStage> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("learning_stages")
    .insert({ ...stage, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as LearningStage;
}

export async function updateLearningStage(id: string, updates: Partial<LearningStage>): Promise<LearningStage> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("learning_stages")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  return data as LearningStage;
}

export async function deleteLearningStage(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("learning_stages").delete().eq("id", id).eq("org_id", getOrgId());
  if (error) throw error;
}

// ─── LEARNING LESSONS ───────────────────────────────────────────────────────

export async function fetchLearningLessons(stageId?: string): Promise<LearningLesson[]> {
  const supabase = createClient();
  let query = supabase
    .from("learning_lessons")
    .select("*")
    .eq("org_id", getOrgId())
    .order("sort_order", { ascending: true });
  if (stageId) query = query.eq("stage_id", stageId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as LearningLesson[];
}

export async function createLearningLesson(lesson: Omit<LearningLesson, "id" | "org_id" | "created_at" | "updated_at">): Promise<LearningLesson> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("learning_lessons")
    .insert({ ...lesson, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as LearningLesson;
}

export async function updateLearningLesson(id: string, updates: Partial<LearningLesson>): Promise<LearningLesson> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("learning_lessons")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  return data as LearningLesson;
}

export async function deleteLearningLesson(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("learning_lessons").delete().eq("id", id).eq("org_id", getOrgId());
  if (error) throw error;
}

// ─── LEARNING QUIZZES ───────────────────────────────────────────────────────

export async function fetchLearningQuizzes(lessonId?: string): Promise<LearningQuiz[]> {
  const supabase = createClient();
  let query = supabase
    .from("learning_quizzes")
    .select("*")
    .eq("org_id", getOrgId())
    .order("sort_order", { ascending: true });
  if (lessonId) query = query.eq("lesson_id", lessonId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as LearningQuiz[];
}

export async function createLearningQuiz(quiz: Omit<LearningQuiz, "id" | "org_id" | "created_at" | "updated_at">): Promise<LearningQuiz> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("learning_quizzes")
    .insert({ ...quiz, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as LearningQuiz;
}

export async function updateLearningQuiz(id: string, updates: Partial<LearningQuiz>): Promise<LearningQuiz> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("learning_quizzes")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("org_id", getOrgId())
    .select()
    .single();
  if (error) throw error;
  return data as LearningQuiz;
}

export async function deleteLearningQuiz(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("learning_quizzes").delete().eq("id", id).eq("org_id", getOrgId());
  if (error) throw error;
}

// ─── SEED LEARNING ACADEMY ─────────────────────────────────────────────────

export async function seedLearningAcademy(): Promise<void> {
  const supabase = createClient();
  const orgId = getOrgId();

  // Check if already seeded
  const { data: existing } = await supabase
    .from("learning_stages")
    .select("id")
    .eq("org_id", orgId)
    .limit(1);
  if (existing && existing.length > 0) return;

  const stagesData = [
    {
      stage_number: 1, title: "اعرف منتجك", icon: "📦", color: "#3B82F6", sort_order: 1,
      lessons: [
        {
          lesson_key: "1-1", title: "منظومة MENU الكاملة", duration: "15 د", sort_order: 1,
          points: [
            "المنيو الإلكتروني: QR → قائمة تفاعلية → طلب للمطبخ",
            "نظام الكاشير: طلبات + فواتير + تقارير",
            "نحجز: حجز طاولات + ولاء رقمي بدون تطبيق",
            "درع: حماية المطعم من خسائر التوصيل والغرامات",
          ],
          quiz: [
            { question: "ما الميزة الأقوى اللي تفرقنا عن المنافسين؟", options: ["السعر الأرخص", "المنظومة المتكاملة", "التصميم", "عدد الموظفين"], correct_answer: 1 },
            { question: "وش يسوي درع للمطعم؟", options: ["تصميم منيو", "يحمي من خسائر التوصيل", "يوظف سائقين", "يصور الأكل"], correct_answer: 1 },
          ],
        },
        {
          lesson_key: "1-2", title: "مين عميلك؟", duration: "10 د", sort_order: 2,
          points: [
            "صاحب مطعم صغير (1-3 فروع): يبي حل بسيط وسعر معقول",
            "مدير عمليات سلسلة (5+ فروع): يبي تقارير مركزية",
            "مطعم جديد: يحتاج كل شيء من الصفر — أسهل عميل",
            "نقاط الألم: فوضى الطلبات، خسائر التوصيل، ما عنده بيانات",
          ],
          quiz: [
            { question: "أي عميل الأسهل في الإغلاق؟", options: ["السلاسل الكبيرة", "اللي عنده نظام ثاني", "المطعم الجديد أو بدون نظام"], correct_answer: 2 },
          ],
        },
      ],
    },
    {
      stage_number: 2, title: "تعلّم تبيع", icon: "🎯", color: "#8B5CF6", sort_order: 2,
      lessons: [
        {
          lesson_key: "2-1", title: "المكالمة الأولى", duration: "15 د", sort_order: 1,
          task: "سوّ 3 مكالمات باردة وسجّل النتائج",
          points: [
            "أول 10 ثواني تحدد كل شيء — لا تبدأ ببيع، ابدأ بسؤال",
            "الافتتاحية: 'كيف تدير طلباتك حالياً؟' بدل 'عندنا نظام ممتاز'",
            "الهدف: لا تبيع بالتلفون — خذ موعد زيارة أو عرض",
            "التعامل مع 'مو مهتم': 'تمام، بس سؤال سريع وش تستخدم حالياً؟'",
          ],
          quiz: [
            { question: "وش أفضل افتتاحية لمكالمة باردة؟", options: ["عندنا عرض خاص", "سؤال عن مشكلته الحالية", "تعريف بالشركة", "ذكر السعر"], correct_answer: 1 },
            { question: "وش هدف المكالمة الأولى؟", options: ["إغلاق البيع", "أخذ موعد عرض", "إرسال عرض سعر", "إضافته بالواتساب"], correct_answer: 1 },
          ],
        },
        {
          lesson_key: "2-2", title: "لما العميل يعترض", duration: "15 د", sort_order: 2,
          task: "سجّل 3 اعتراضات واجهتها وكيف رديت عليها",
          points: [
            "'غالي' → 'خليني أوريك كم تخسر شهرياً بدون نظام'",
            "'عندنا نظام' → 'وش الأشياء اللي تتمنى تتحسن فيه؟'",
            "'مو الوقت' → حدد موعد + أرسل محتوى قيمة",
            "'أحتاج أفكر' → 'تمام، نتواصل يوم الأحد؟' — دايم حدد تاريخ",
          ],
          quiz: [
            { question: "العميل يقول 'غالي'، وش أفضل رد؟", options: ["نعطيك خصم", "أوريك كم توفر شهرياً", "ما عندنا أرخص", "مافي حل"], correct_answer: 1 },
            { question: "العميل يقول 'أفكر فيها'، وش تسوي؟", options: ["تنتظر يرد", "تحدد موعد متابعة", "تتجاهله", "ترسل عرض ثاني"], correct_answer: 1 },
          ],
        },
        {
          lesson_key: "2-3", title: "أغلق الصفقة", duration: "10 د", sort_order: 3,
          points: [
            "اقرأ إشارات الشراء: يسأل عن السعر، التفعيل، التفاصيل = جاهز",
            "إغلاق الافتراض: 'نبدأ بالباقة السنوية ولا نجرب شهري؟'",
            "لا تخصم — أضف قيمة: شهر مجاني، تدريب إضافي",
            "بعد الإغلاق: فعّل فوراً + تابع أول أسبوع",
          ],
          quiz: [
            { question: "العميل يطلب خصم، وش الأفضل؟", options: ["تعطيه خصم", "تضيف قيمة بدل الخصم", "ترفض", "ترجع للمدير"], correct_answer: 1 },
          ],
        },
      ],
    },
    {
      stage_number: 3, title: "كبّر الصفقة", icon: "🚀", color: "#10B981", sort_order: 3,
      lessons: [
        {
          lesson_key: "3-1", title: "فن الـ Upsell", duration: "10 د", sort_order: 1,
          points: [
            "المسار: ابدأ بـ MENU → بعد شهر نجاح اعرض نحجز → ثم درع",
            "لا تعرض كل شيء مرة وحدة — انتظر ما ينجح أول منتج",
            "استخدم أرقام حقيقية: 'عميل مشابه وفّر X ريال بعد إضافة درع'",
            "الحزمة الكاملة: اعرضها بسعر مخفض للعملاء الجادين",
          ],
          quiz: [
            { question: "متى أفضل وقت تعرض منتج إضافي؟", options: ["أول يوم", "بعد شهر نجاح", "بعد سنة", "ما تعرض"], correct_answer: 1 },
          ],
        },
        {
          lesson_key: "3-2", title: "Pipeline صحي", duration: "10 د", sort_order: 2,
          points: [
            "قاعدة 3x: دايم حافظ على 3 أضعاف هدفك في الـ Pipeline",
            "كل أسبوع: حرّك الصفقات الراكدة أو احذفها",
            "60% وقتك استقطاب جديد، 30% متابعة، 10% إداري",
            "التجديدات: ابدأ قبل 60 يوم من انتهاء الاشتراك",
          ],
          quiz: [
            { question: "كم نسبة وقتك المفروض للاستقطاب الجديد؟", options: ["30%", "40%", "60%", "80%"], correct_answer: 2 },
          ],
        },
      ],
    },
  ];

  for (const stageData of stagesData) {
    const { lessons, ...stageFields } = stageData;
    const { data: stage, error: stageErr } = await supabase
      .from("learning_stages")
      .insert({ ...stageFields, org_id: orgId })
      .select()
      .single();
    if (stageErr || !stage) continue;

    for (const lessonData of lessons) {
      const { quiz, ...lessonFields } = lessonData;
      const { data: lesson, error: lessonErr } = await supabase
        .from("learning_lessons")
        .insert({ ...lessonFields, stage_id: stage.id, org_id: orgId })
        .select()
        .single();
      if (lessonErr || !lesson) continue;

      for (let qi = 0; qi < quiz.length; qi++) {
        await supabase
          .from("learning_quizzes")
          .insert({ ...quiz[qi], lesson_id: lesson.id, org_id: orgId, sort_order: qi + 1 });
      }
    }
  }
}

// ─── RECENT UPDATES ─────────────────────────────────────────────────────────

export interface RecentUpdateItem {
  id: string;
  section: string;
  section_label: string;
  section_color: string;
  title: string;
  subtitle?: string;
  user_name?: string;
  modified_by?: string;
  action: "created" | "updated";
  timestamp: string;
}

export async function fetchRecentUpdates(): Promise<RecentUpdateItem[]> {
  const supabase = createClient();
  const orgId = getOrgId();

  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const sections = [
    { table: "deals", key: "sales", label: "المبيعات", color: "emerald", titleField: "client_name", subtitleField: "assigned_rep_name", userField: "assigned_rep_name" },
    { table: "tickets", key: "support", label: "الدعم", color: "orange", titleField: "client_name", subtitleField: "issue", userField: "assigned_agent_name" },
    { table: "renewals", key: "renewals", label: "التجديدات", color: "sky", titleField: "customer_name", subtitleField: "plan_name", userField: "assigned_rep" },
    { table: "projects", key: "development", label: "التطويرات", color: "indigo", titleField: "name", subtitleField: "status_tag", userField: "team" },
    { table: "partnerships", key: "partnerships", label: "الشراكات", color: "teal", titleField: "name", subtitleField: "type", userField: "manager_name" },
    { table: "employee_tasks", key: "tasks", label: "المهام", color: "indigo", titleField: "title", subtitleField: "assigned_to_name", userField: "assigned_to_name" },
    { table: "reviews", key: "satisfaction", label: "رضا العملاء", color: "rose", titleField: "customer_name", subtitleField: "comment", userField: "" },
    { table: "monthly_expenses", key: "finance", label: "المالية", color: "lime", titleField: "category", subtitleField: "description", userField: "" },
    { table: "target_clients", key: "targeting", label: "الاستهداف", color: "fuchsia", titleField: "client_name", subtitleField: "source", userField: "assigned_rep" },
    { table: "gift_offers", key: "gifts", label: "الهدايا", color: "amber", titleField: "client_name", subtitleField: "gift_title", userField: "created_by" },
    { table: "marketers", key: "marketers", label: "المسوقين", color: "pink", titleField: "name", subtitleField: "notes", userField: "" },
  ] as const;

  // Fetch activity logs for the same period to get the actual user who performed the action
  const { data: logs } = await supabase
    .from("activity_logs")
    .select("entity_id, user_name, section, action, created_at")
    .eq("org_id", orgId)
    .gte("created_at", weekAgo)
    .order("created_at", { ascending: false });

  // Build a lookup: entity_id → most recent user_name from logs
  const logLookup = new Map<string, string>();
  if (logs) {
    for (const log of logs) {
      if (log.entity_id && log.user_name && !logLookup.has(log.entity_id)) {
        logLookup.set(log.entity_id, log.user_name);
      }
    }
  }

  const results = await Promise.allSettled(
    sections.map(async (sec) => {
      const { data } = await supabase
        .from(sec.table)
        .select("*")
        .eq("org_id", orgId)
        .gte("updated_at", weekAgo)
        .order("updated_at", { ascending: false })
        .limit(20);

      if (!data) return [];

      return data.map((row: Record<string, unknown>): RecentUpdateItem => {
        const createdAt = row.created_at as string;
        const updatedAt = row.updated_at as string;
        const isNew = createdAt === updatedAt || (new Date(updatedAt).getTime() - new Date(createdAt).getTime()) < 2000;
        const entityId = row.id as string;

        return {
          id: entityId,
          section: sec.key,
          section_label: sec.label,
          section_color: sec.color,
          title: (row[sec.titleField] as string) || "",
          subtitle: sec.subtitleField ? (row[sec.subtitleField] as string) || undefined : undefined,
          user_name: sec.userField ? (row[sec.userField] as string) || undefined : undefined,
          modified_by: logLookup.get(entityId) || undefined,
          action: isNew ? "created" : "updated",
          timestamp: updatedAt,
        };
      });
    })
  );

  const allItems: RecentUpdateItem[] = [];
  for (const r of results) {
    if (r.status === "fulfilled") allItems.push(...r.value);
  }

  allItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return allItems;
}

// ─── TRAINING KNOWLEDGE ────────────────────────────────────────────────────

export async function fetchTrainingKnowledge(topicKey?: string): Promise<TrainingKnowledge[]> {
  const supabase = createClient();
  let query = supabase.from("training_knowledge").select("*").eq("org_id", getOrgId()).order("topic_key");
  if (topicKey) query = query.eq("topic_key", topicKey);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as TrainingKnowledge[];
}

export async function upsertTrainingKnowledge(
  topicKey: string,
  updates: { topic_title?: string; topic_prompt?: string; product_knowledge?: string; system_wrapper?: string; updated_by?: string }
): Promise<TrainingKnowledge> {
  const supabase = createClient();
  const orgId = getOrgId();
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("training_knowledge")
    .upsert(
      { org_id: orgId, topic_key: topicKey, ...updates, updated_at: now },
      { onConflict: "org_id,topic_key" }
    )
    .select()
    .single();
  if (error) throw error;
  return data as TrainingKnowledge;
}

export async function deleteTrainingKnowledge(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("training_knowledge").delete().eq("id", id);
  if (error) throw error;
}

// ─── PRODUCT FEATURES ──────────────────────────────────────────────────────

export async function fetchProductFeatures(section?: "menu" | "reservations"): Promise<ProductFeature[]> {
  const supabase = createClient();
  let query = supabase.from("product_features").select("*").eq("org_id", getOrgId()).order("sort_order", { ascending: true });
  if (section) query = query.eq("section", section);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as ProductFeature[];
}

export async function createProductFeature(feature: Omit<ProductFeature, "id" | "created_at" | "updated_at">): Promise<ProductFeature> {
  const supabase = createClient();
  const { data, error } = await supabase.from("product_features").insert(feature).select().single();
  if (error) throw error;
  return data as ProductFeature;
}

export async function updateProductFeature(id: string, updates: Partial<ProductFeature>): Promise<ProductFeature> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("product_features")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as ProductFeature;
}

export async function deleteProductFeature(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("product_features").delete().eq("id", id);
  if (error) throw error;
}

// ── Quote Commitments ──────────────────────────────────────────────
export async function fetchQuoteCommitments(
  orgId: string,
  quoteDate: string,
  salesType: string
): Promise<{ user_name: string; created_at: string }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("quote_commitments")
    .select("user_name, created_at")
    .eq("org_id", orgId)
    .eq("quote_date", quoteDate)
    .eq("sales_type", salesType);
  if (error) throw error;
  return data ?? [];
}

export async function addQuoteCommitment(
  orgId: string,
  userName: string,
  quoteDate: string,
  salesType: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("quote_commitments")
    .insert({ org_id: orgId, user_name: userName, quote_date: quoteDate, sales_type: salesType });
  if (error) throw error;
}

export async function removeQuoteCommitment(
  orgId: string,
  userName: string,
  quoteDate: string,
  salesType: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("quote_commitments")
    .delete()
    .eq("org_id", orgId)
    .eq("user_name", userName)
    .eq("quote_date", quoteDate)
    .eq("sales_type", salesType);
  if (error) throw error;
}

// ── Employee Daily Goals ──────────────────────────────────────────
export async function upsertDailyGoal(
  orgId: string,
  repName: string,
  salesType: string,
  goalDate: string,
  goalCount: number
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("employee_daily_goals")
    .upsert(
      { org_id: orgId, rep_name: repName, sales_type: salesType, goal_date: goalDate, goal_count: goalCount, updated_at: new Date().toISOString() },
      { onConflict: "org_id,rep_name,sales_type,goal_date" }
    );
  if (error) throw error;
}

export async function fetchDailyGoals(
  orgId: string,
  salesType: string,
  goalDate: string
): Promise<{ rep_name: string; goal_count: number }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employee_daily_goals")
    .select("rep_name, goal_count")
    .eq("org_id", orgId)
    .eq("sales_type", salesType)
    .eq("goal_date", goalDate);
  if (error) throw error;
  return data ?? [];
}

// ── User Presence ──────────────────────────────────────────────────
export async function pingPresence(
  orgId: string,
  userName: string,
  presenceDate: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc("upsert_user_presence", {
    p_org_id: orgId,
    p_user_name: userName,
    p_date: presenceDate,
    p_now: new Date().toISOString(),
  });
  if (error) console.error("presence ping failed:", error);
}

export async function fetchPresence(
  orgId: string,
  presenceDate: string
): Promise<{ user_name: string; first_seen_at: string; last_seen_at: string }[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("user_presence")
    .select("user_name, first_seen_at, last_seen_at")
    .eq("org_id", orgId)
    .eq("presence_date", presenceDate);
  if (error) throw error;
  return data ?? [];
}

// ── Training Session Logs ──────────────────────────────────────────
export async function createTrainingSession(session: {
  org_id: string;
  user_name: string;
  topic_key: string;
  topic_title: string;
  platform: string;
}): Promise<string> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("training_sessions")
    .insert(session)
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export async function completeTrainingSession(id: string, messageCount: number): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("training_sessions")
    .update({ status: "completed", message_count: messageCount, completed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function updateTrainingSessionMessageCount(id: string, messageCount: number): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("training_sessions")
    .update({ message_count: messageCount })
    .eq("id", id);
  if (error) throw error;
}

export async function fetchTrainingSessionLogs(limit = 100): Promise<TrainingSessionLog[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("training_sessions")
    .select("*")
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as TrainingSessionLog[];
}

/* ═══════════════════════════════════════════════════════════════
   Weekly Meetings — CRUD for weekly_meetings table
   ═══════════════════════════════════════════════════════════════ */

export interface WeeklyMeetingRow {
  id: string;
  org_id: string;
  week_label: string;
  week_start: string;
  data: Record<string, unknown>;
  created_by?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export async function fetchCurrentWeeklyMeeting(): Promise<WeeklyMeetingRow | null> {
  const supabase = createClient();
  const orgId = getOrgId();
  // Get the most recent weekly meeting for this org
  const { data, error } = await supabase
    .from("weekly_meetings")
    .select("*")
    .eq("org_id", orgId)
    .order("week_start", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as WeeklyMeetingRow | null;
}

export async function fetchWeeklyMeetingHistory(limit = 12): Promise<WeeklyMeetingRow[]> {
  const supabase = createClient();
  const orgId = getOrgId();
  const { data, error } = await supabase
    .from("weekly_meetings")
    .select("*")
    .eq("org_id", orgId)
    .order("week_start", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as WeeklyMeetingRow[];
}

export async function upsertWeeklyMeeting(row: {
  id?: string;
  week_label: string;
  week_start: string;
  data: Record<string, unknown>;
  updated_by?: string;
}): Promise<WeeklyMeetingRow> {
  const supabase = createClient();
  const orgId = getOrgId();
  if (row.id) {
    const { data, error } = await supabase
      .from("weekly_meetings")
      .update({ week_label: row.week_label, data: row.data, updated_by: row.updated_by, updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .select()
      .single();
    if (error) throw error;
    return data as WeeklyMeetingRow;
  }
  const { data, error } = await supabase
    .from("weekly_meetings")
    .insert({ org_id: orgId, week_label: row.week_label, week_start: row.week_start, data: row.data, created_by: row.updated_by, updated_by: row.updated_by })
    .select()
    .single();
  if (error) throw error;
  return data as WeeklyMeetingRow;
}

export async function createNewWeeklyMeeting(weekLabel: string, weekStart: string, data: Record<string, unknown>, createdBy?: string): Promise<WeeklyMeetingRow> {
  const supabase = createClient();
  const orgId = getOrgId();
  const { data: row, error } = await supabase
    .from("weekly_meetings")
    .insert({ org_id: orgId, week_label: weekLabel, week_start: weekStart, data, created_by: createdBy, updated_by: createdBy })
    .select()
    .single();
  if (error) throw error;
  return row as WeeklyMeetingRow;
}

// ─── PAGE VISITS ─────────────────────────────────────────────────────────────

export async function logPageVisit(page: string, userName?: string): Promise<void> {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from("page_visits").insert({
      org_id: getOrgId(),
      user_id: user.id,
      user_name: userName || user.email,
      page,
    });
  } catch {
    // Never break the app
  }
}

/* ─── Offer landing page tracking (public visits + leads) ─── */
export type OfferVisit = {
  id: string;
  page: string;
  kind: string | null;
  ref: string | null;
  referrer: string | null;
  device: string | null;
  created_at: string;
};
export type OfferLead = {
  id: string;
  name: string | null;
  phone: string | null;
  business_type: string | null;
  page: string | null;
  ref: string | null;
  note: string | null;
  status: string;
  created_at: string;
};

export async function fetchOfferVisits(limit = 300): Promise<OfferVisit[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("offer_visits")
    .select("id, page, kind, ref, referrer, device, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as OfferVisit[]) || [];
}

export async function fetchOfferLeads(limit = 300): Promise<OfferLead[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("offer_leads")
    .select("id, name, phone, business_type, page, ref, note, status, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as OfferLead[]) || [];
}

export async function updateOfferLeadStatus(id: string, status: string): Promise<void> {
  const supabase = createClient();
  await supabase.from("offer_leads").update({ status }).eq("id", id);
}

export async function fetchPageVisits(days = 30): Promise<{ page: string; user_name: string; visited_at: string }[]> {
  const supabase = createClient();
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data } = await supabase
    .from("page_visits")
    .select("page, user_name, visited_at")
    .eq("org_id", getOrgId())
    .gte("visited_at", since)
    .order("visited_at", { ascending: false });
  return (data || []) as { page: string; user_name: string; visited_at: string }[];
}

// ─── MARKETING PLANS ─────────────────────────────────────────────────────────

export async function fetchMarketingPlans(): Promise<MarketingPlan[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("marketing_plans")
    .select("*")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as MarketingPlan[];
}

export async function fetchMarketingPlan(id: string): Promise<MarketingPlan> {
  const supabase = createClient();
  const { data, error } = await supabase.from("marketing_plans").select("*").eq("id", id).single();
  if (error) throw error;
  return data as MarketingPlan;
}

export async function createMarketingPlan(plan: Partial<MarketingPlan>): Promise<MarketingPlan> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("marketing_plans")
    .insert({ ...plan, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as MarketingPlan;
}

export async function updateMarketingPlan(id: string, updates: Partial<MarketingPlan>): Promise<MarketingPlan> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("marketing_plans")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as MarketingPlan;
}

export async function deleteMarketingPlan(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("marketing_plans").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchPlanAxes(planId: string): Promise<PlanAxis[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("plan_axes")
    .select("*")
    .eq("plan_id", planId)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []) as PlanAxis[];
}

export async function createPlanAxis(axis: Partial<PlanAxis>): Promise<PlanAxis> {
  const supabase = createClient();
  const { data, error } = await supabase.from("plan_axes").insert(axis).select().single();
  if (error) throw error;
  return data as PlanAxis;
}

export async function updatePlanAxis(id: string, updates: Partial<PlanAxis>): Promise<PlanAxis> {
  const supabase = createClient();
  const { data, error } = await supabase.from("plan_axes").update(updates).eq("id", id).select().single();
  if (error) throw error;
  return data as PlanAxis;
}

export async function deletePlanAxis(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("plan_axes").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchPlanIdeas(planId: string): Promise<PlanIdea[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("plan_ideas")
    .select("*")
    .eq("plan_id", planId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as PlanIdea[];
}

export async function createPlanIdea(idea: Partial<PlanIdea>): Promise<PlanIdea> {
  const supabase = createClient();
  const { data, error } = await supabase.from("plan_ideas").insert(idea).select().single();
  if (error) throw error;
  return data as PlanIdea;
}

export async function updatePlanIdea(id: string, updates: Partial<PlanIdea>): Promise<PlanIdea> {
  const supabase = createClient();
  const { data, error } = await supabase.from("plan_ideas").update(updates).eq("id", id).select().single();
  if (error) throw error;
  return data as PlanIdea;
}

export async function deletePlanIdea(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("plan_ideas").delete().eq("id", id);
  if (error) throw error;
}

export async function convertIdeaToTask(idea: PlanIdea, assignedTo: string, assignedToName: string, assignedByName: string, clientName: string, dueDate: string): Promise<EmployeeTask> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employee_tasks")
    .insert({
      org_id: getOrgId(),
      title: idea.title,
      description: idea.description || "",
      task_type: "general",
      priority: "medium",
      status: "pending",
      assigned_to: assignedTo,
      assigned_to_name: assignedToName,
      assigned_by_name: assignedByName,
      client_name: clientName,
      due_date: dueDate,
      source_plan_idea_id: idea.id,
    })
    .select()
    .single();
  if (error) throw error;
  await supabase.from("plan_ideas").update({ status: "converted" }).eq("id", idea.id);
  return data as EmployeeTask;
}

export async function fetchTasksByIdeaIds(ideaIds: string[]): Promise<EmployeeTask[]> {
  if (ideaIds.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("employee_tasks")
    .select("*")
    .in("source_plan_idea_id", ideaIds);
  if (error) throw error;
  return (data ?? []) as EmployeeTask[];
}

// ─── SALES KPI / LEADS ──────────────────────────────────────────────────────

export interface SalesLead {
  id: string;
  org_id: string;
  client_name: string;
  phone?: string;
  source: string;
  status: string;
  product?: string;
  package_name?: string;
  deal_value: number;
  notes?: string;
  created_at: string;
  updated_at: string;
  stages?: SalesLeadStage[];
}

export interface SalesLeadStage {
  id: string;
  lead_id: string;
  stage_number: number;
  stage_name: string;
  stage_weight: number;
  assigned_to?: string;
  assigned_name?: string;
  completed_at?: string;
  notes?: string;
  created_at: string;
}

export async function fetchSalesLeads(): Promise<SalesLead[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_leads")
    .select("*, stages:sales_lead_stages(*)")
    .eq("org_id", getOrgId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SalesLead[];
}

export async function createSalesLead(lead: Partial<SalesLead>): Promise<SalesLead> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_leads")
    .insert({ ...lead, org_id: getOrgId() })
    .select()
    .single();
  if (error) throw error;
  return data as SalesLead;
}

export async function updateSalesLead(id: string, updates: Partial<SalesLead>): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("sales_leads")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteSalesLead(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("sales_leads").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchLeadStages(leadId: string): Promise<SalesLeadStage[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sales_lead_stages")
    .select("*")
    .eq("lead_id", leadId)
    .order("stage_number", { ascending: true });
  if (error) throw error;
  return (data ?? []) as SalesLeadStage[];
}

export async function upsertLeadStage(leadId: string, stageNumber: number, stageName: string, stageWeight: number, assignedTo: string, assignedName: string): Promise<void> {
  const supabase = createClient();
  const { data: existing } = await supabase
    .from("sales_lead_stages")
    .select("id")
    .eq("lead_id", leadId)
    .eq("stage_number", stageNumber)
    .maybeSingle();

  if (existing) {
    await supabase.from("sales_lead_stages").update({
      assigned_to: assignedTo,
      assigned_name: assignedName,
      completed_at: new Date().toISOString(),
    }).eq("id", existing.id);
  } else {
    await supabase.from("sales_lead_stages").insert({
      lead_id: leadId,
      stage_number: stageNumber,
      stage_name: stageName,
      stage_weight: stageWeight,
      assigned_to: assignedTo,
      assigned_name: assignedName,
      completed_at: new Date().toISOString(),
    });
  }
}

// ─── DEAL KPI STAGES ────────────────────────────────────────────────────────

const KPI_STAGES = [
  { num: 1, name: "أول تواصل", weight: 10 },
  { num: 2, name: "تأهيل وعرض", weight: 15 },
  { num: 3, name: "اختيار الباقة", weight: 30 },
  { num: 4, name: "الدفع", weight: 30 },
  { num: 5, name: "تأكيد التسجيل", weight: 15 },
];

export { KPI_STAGES };

export async function fetchDealKpiStages(dealId: string): Promise<DealKpiStage[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("deal_kpi_stages")
    .select("*")
    .eq("deal_id", dealId)
    .order("stage_number", { ascending: true });
  if (error) throw error;
  return (data ?? []) as DealKpiStage[];
}

export async function fetchAllDealKpiStages(dealIds: string[]): Promise<DealKpiStage[]> {
  if (dealIds.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("deal_kpi_stages")
    .select("*")
    .in("deal_id", dealIds)
    .order("stage_number", { ascending: true });
  if (error) throw error;
  return (data ?? []) as DealKpiStage[];
}

export async function createDealKpiStages(dealId: string): Promise<DealKpiStage[]> {
  const supabase = createClient();
  const rows = KPI_STAGES.map((s) => ({
    deal_id: dealId,
    stage_number: s.num,
    stage_name: s.name,
    stage_weight: s.weight,
  }));
  const { data, error } = await supabase
    .from("deal_kpi_stages")
    .insert(rows)
    .select();
  if (error) throw error;
  return (data ?? []) as DealKpiStage[];
}

export async function upsertDealKpiStage(
  dealId: string,
  stageNumber: number,
  assignedTo: string,
  assignedName: string,
): Promise<void> {
  const supabase = createClient();
  const { data: existing } = await supabase
    .from("deal_kpi_stages")
    .select("id")
    .eq("deal_id", dealId)
    .eq("stage_number", stageNumber)
    .maybeSingle();

  if (existing) {
    await supabase.from("deal_kpi_stages").update({
      assigned_to: assignedTo,
      assigned_name: assignedName,
      completed_at: new Date().toISOString(),
    }).eq("id", existing.id);
  } else {
    const def = KPI_STAGES.find((s) => s.num === stageNumber)!;
    await supabase.from("deal_kpi_stages").insert({
      deal_id: dealId,
      stage_number: stageNumber,
      stage_name: def.name,
      stage_weight: def.weight,
      assigned_to: assignedTo,
      assigned_name: assignedName,
      completed_at: new Date().toISOString(),
    });
  }
}

// ─── REMINDERS ───────────────────────────────────────────────────────────────

export interface Reminder {
  id: string;
  user_id: string;
  user_name: string | null;
  entity_type: string;
  entity_id: string;
  entity_name: string;
  note_text: string | null;
  remind_at: string;
  dismissed: boolean;
  created_at: string;
}

export async function createReminder(r: {
  entity_type: string;
  entity_id: string;
  entity_name: string;
  note_text?: string;
  remind_at: string;
  user_name: string;
}): Promise<Reminder> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const { data, error } = await supabase
    .from("reminders")
    .insert({ ...r, user_id: user.id })
    .select()
    .single();
  if (error) throw error;
  return data as Reminder;
}

export async function fetchDueReminders(): Promise<Reminder[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("reminders")
    .select("*")
    .eq("user_id", user.id)
    .eq("dismissed", false)
    .lte("remind_at", now)
    .order("remind_at", { ascending: true });
  if (error) return [];
  return (data ?? []) as Reminder[];
}

export async function dismissReminder(id: string): Promise<void> {
  const supabase = createClient();
  await supabase.from("reminders").update({ dismissed: true }).eq("id", id);
}

export async function fetchUpcomingReminders(): Promise<Reminder[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("reminders")
    .select("*")
    .eq("user_id", user.id)
    .eq("dismissed", false)
    .order("remind_at", { ascending: true })
    .limit(20);
  if (error) return [];
  return (data ?? []) as Reminder[];
}

// ─── MANAGER WATCHLIST ────────────────────────────────────────────────────────

export interface WatchlistItem {
  id: string;
  user_id: string;
  entity_type: string;
  entity_id: string;
  entity_name: string;
  section: string;
  note: string | null;
  resolved: boolean;
  created_at: string;
}

export async function addToWatchlist(item: {
  entity_type: string;
  entity_id: string;
  entity_name: string;
  section: string;
  note?: string;
}): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  await supabase.from("manager_watchlist").upsert(
    { ...item, user_id: user.id, resolved: false },
    { onConflict: "user_id,entity_id" }
  );
}

export async function removeFromWatchlist(entityId: string): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("manager_watchlist")
    .delete()
    .eq("user_id", user.id)
    .eq("entity_id", entityId);
}

export async function fetchWatchlist(): Promise<WatchlistItem[]> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("manager_watchlist")
    .select("*")
    .eq("user_id", user.id)
    .eq("resolved", false)
    .order("created_at", { ascending: false });
  if (error) return [];
  return (data ?? []) as WatchlistItem[];
}

export async function resolveWatchlistItem(entityId: string): Promise<void> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("manager_watchlist")
    .update({ resolved: true })
    .eq("user_id", user.id)
    .eq("entity_id", entityId);
}

export async function isInWatchlist(entityId: string): Promise<boolean> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await supabase
    .from("manager_watchlist")
    .select("id")
    .eq("user_id", user.id)
    .eq("entity_id", entityId)
    .eq("resolved", false)
    .maybeSingle();
  return !!data;
}
