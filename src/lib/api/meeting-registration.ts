// تسجيل العميل (اسم المحل + الجوال) قبل الحوار، وفتح تذكرته في «الطلبات والتطويرات».
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendPushToUser } from "@/lib/push";
import { currentSubscription, ensureChat, loadAgentContext, type AgentContext } from "@/lib/api/meeting-agent-server";
import type { ChatKind } from "@/lib/meeting-agent";

const BOT = "المساعد الذكي";

/** يبلّغ موظف الرابط، وإلا مدراء المتابعة (رابط عام بلا موظف). */
export async function notifyStaff(ctx: AgentContext, title: string, body: string, url: string) {
  let ids: string[] = ctx.meeting.rep_id ? [ctx.meeting.rep_id] : [];
  if (!ids.length) {
    const { data } = await supabaseAdmin
      .from("sales_guide_settings").select("setting_value")
      .eq("org_id", ctx.meeting.org_id).eq("setting_key", "huddle_managers").maybeSingle();
    if (Array.isArray(data?.setting_value)) ids = data.setting_value.map((m: { id?: string }) => m?.id).filter((x): x is string => !!x);
  }
  await Promise.all(ids.map((id) =>
    sendPushToUser(id, { title, body, url, tag: `client-chat-${ctx.meeting.id}` }).catch((e) => console.error("staff push:", e)),
  ));
}

export async function logTicket(ctx: AgentContext, body: string, patch: Record<string, unknown> = {}) {
  if (!ctx.meeting.ticket_id) return;
  const now = new Date().toISOString();
  const [a, b] = await Promise.all([
    supabaseAdmin.from("work_ticket_events").insert({
      ticket_id: ctx.meeting.ticket_id, org_id: ctx.meeting.org_id, event_type: "comment", body, actor_name: BOT,
    }),
    supabaseAdmin.from("work_tickets").update({ ...patch, updated_at: now }).eq("id", ctx.meeting.ticket_id),
  ]);
  if (a.error || b.error) console.error("ticket log:", a.error?.message ?? b.error?.message);
}

/** تذكرة مفتوحة لنفس الجوال: نكمل عليها بدل ما نكرر. */
async function openTicketFor(ctx: AgentContext, phone: string): Promise<string | null> {
  const { data: pages } = await supabaseAdmin
    .from("client_meetings").select("ticket_id").eq("org_id", ctx.meeting.org_id).eq("contact_phone", phone).limit(50);
  const ids = [...new Set((pages ?? []).map((p) => p.ticket_id).filter(Boolean))] as string[];
  if (!ids.length) return null;
  const { data } = await supabaseAdmin
    .from("work_tickets").select("id").in("id", ids).in("status", ["open", "in_progress"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data?.id ?? null;
}

async function createTicket(ctx: AgentContext, name: string, phone: string, kind: ChatKind, origin: string): Promise<string | null> {
  const sub = await currentSubscription(ctx.meeting.org_id, phone);
  const description = [
    `المحل: ${name}`,
    `الجوال: ${phone}`,
    `النوع: ${kind === "upgrade" ? "مشترك حالي" : "عميل جديد"}`,
    sub ? `مطابق لاشتراك في التجديدات: ${sub.plan}${sub.expiry ? ` (تجديده ${sub.expiry})` : ""}` : "",
    `صفحة العميل: ${origin}/offer/meeting?m=${ctx.token}`,
    "المحادثة كاملة في قسم «مبيعات AI».",
  ].filter(Boolean).join("\n");
  const { data, error } = await supabaseAdmin.from("work_tickets").insert({
    org_id: ctx.meeting.org_id, kind: "customer_request",
    title: `${kind === "upgrade" ? "مشترك حالي" : "عميل جديد"} بدأ مع المساعد الذكي: ${name}`,
    description, client_name: name,
    assigned_to: ctx.meeting.rep_id, assigned_to_name: ctx.meeting.rep_name,
    created_by_name: BOT,
  }).select("id").single();
  if (error || !data) {
    console.error("client ticket:", error?.message);
    return null;
  }
  await supabaseAdmin.from("work_ticket_events").insert({
    ticket_id: data.id, org_id: ctx.meeting.org_id, event_type: "created", body: "فتحها العميل من صفحته", actor_name: BOT,
  });
  return data.id;
}

export async function registerClient(token: string, name: string, phone: string, origin: string, kind?: ChatKind):
  Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const ctx = await loadAgentContext(token);
  if (!ctx) return { ok: false, status: 404, error: "الصفحة غير موجودة" };
  if (ctx === "unavailable") return { ok: false, status: 409, error: "غير متاح" };
  if (ctx.meeting.registered_at) return { ok: true };

  const existing = await openTicketFor(ctx, phone);
  // نحجز التسجيل أول، عشان ضغطتين متزامنتين ما تفتح تذكرتين
  const { data: claimed, error } = await supabaseAdmin
    .from("client_meetings")
    .update({ registered_at: new Date().toISOString(), contact_name: name, contact_phone: phone })
    .eq("id", ctx.meeting.id).is("registered_at", null).select("id");
  if (error) return { ok: false, status: 500, error: "تعذّر التسجيل، جرّب مرة ثانية" };
  if (!claimed?.length) return { ok: true };

  // نعيد القراءة: بعد كتابة الجوال ممكن نتعرّف عليه كمشترك حالي
  const known = await loadAgentContext(token);
  const ticketId = existing ?? (await createTicket(ctx, name, phone, kind ?? (known && known !== "unavailable" ? known.kind : ctx.kind), origin));
  const saved = ticketId
    ? await supabaseAdmin.from("client_meetings").update({ ticket_id: ticketId }).eq("id", ctx.meeting.id)
    : null;
  const fresh = saved && !saved.error ? await loadAgentContext(token) : null;
  if (!fresh || fresh === "unavailable" || !(await ensureChat(fresh, kind))) {
    await supabaseAdmin.from("client_meetings")
      .update({ registered_at: null, contact_name: null, contact_phone: null }).eq("id", ctx.meeting.id);
    return { ok: false, status: 500, error: "تعذّر التسجيل، جرّب مرة ثانية" };
  }
  if (existing) await logTicket(fresh, `رجع العميل وفتح صفحة جديدة: ${origin}/offer/meeting?m=${token}`);
  await notifyStaff(fresh, `🎫 ${name} بدأ مع المساعد الذكي`, "انفتحت له صفحة وتذكرة", "/ai-sales");
  return { ok: true };
}
