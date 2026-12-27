import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getTicketAccess } from "@/lib/api/work-ticket-access";
import { isSuperAdmin } from "@/lib/permissions";
import type { AgentRequest } from "@/lib/meeting-agent";

export const runtime = "nodejs";

const COLS =
  "meeting_id, org_id, messages, insights, turns, kind, current_plan, order_tier, order_price, order_period, confirmed_at, human_requested_at, handled_at, " +
  "meeting:client_meetings!inner(token, client_name, client_phone, contact_name, contact_phone, rep_id, rep_name, ticket:work_tickets(ticket_number, assigned_to))";

type Row = {
  meeting_id: string; org_id: string; messages: AgentRequest["messages"]; insights: AgentRequest["insights"]; turns: number;
  kind: AgentRequest["kind"]; current_plan: string | null; order_tier: string | null; order_price: number | null; order_period: string | null;
  confirmed_at: string | null; human_requested_at: string | null; handled_at: string | null;
  meeting: { token: string; client_name: string; client_phone: string | null; contact_name: string | null; contact_phone: string | null; rep_id: string | null; rep_name: string | null; ticket: { ticket_number: number; assigned_to: string | null } | null };
};

/**
 * GET → محادثات العملاء مع المساعد الذكي وطلباتهم.
 * السوبر أدمن: كل المنظمات · المدير: منظمته · الموظف: روابطه، والتذاكر المسندة له.
 */
export async function GET() {
  const access = await getTicketAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const superAdmin = await isSuperAdmin(access.userId);
  let q = supabaseAdmin.from("client_meeting_chats").select(COLS).order("updated_at", { ascending: false }).limit(500);
  if (!superAdmin) q = q.eq("org_id", access.orgId);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const requests: AgentRequest[] = ((data ?? []) as unknown as Row[])
    .filter((r) => access.isManager || superAdmin || r.meeting.rep_id === access.userId || r.meeting.ticket?.assigned_to === access.userId)
    .map((r) => ({
    meeting_id: r.meeting_id,
    token: r.meeting.token,
    client_name: r.meeting.contact_name || r.meeting.client_name,
    client_phone: r.meeting.contact_phone || r.meeting.client_phone,
    ticket_number: r.meeting.ticket?.ticket_number ?? null,
    rep_name: r.meeting.rep_name,
    kind: r.kind,
    current_plan: r.current_plan,
    insights: r.insights ?? {},
    messages: r.messages ?? [],
    order: r.confirmed_at && r.order_tier
      ? { tier: r.order_tier, price: Number(r.order_price), period: r.order_period ?? "", confirmed_at: r.confirmed_at }
      : null,
    human_requested_at: r.human_requested_at,
    handled_at: r.handled_at,
  }));
  return NextResponse.json({ requests }, { headers: { "Cache-Control": "no-store" } });
}

/** PATCH { meeting_id, handled } → الموظف راجع الطلب (أو يرجّعه للمراجعة). */
export async function PATCH(req: NextRequest) {
  const access = await getTicketAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = ((await req.json().catch(() => null)) ?? {}) as { meeting_id?: unknown; handled?: unknown };
  const id = typeof body.meeting_id === "string" ? body.meeting_id : "";
  if (!id || typeof body.handled !== "boolean") return NextResponse.json({ error: "بيانات ناقصة" }, { status: 400 });

  const { data: m } = await supabaseAdmin.from("client_meetings").select("org_id, rep_id, ticket:work_tickets(assigned_to)").eq("id", id)
    .maybeSingle<{ org_id: string; rep_id: string | null; ticket: { assigned_to: string | null } | null }>();
  if (!m) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
  const allowed = (await isSuperAdmin(access.userId)) || (m.org_id === access.orgId && (access.isManager || m.rep_id === access.userId || m.ticket?.assigned_to === access.userId));
  if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { error } = await supabaseAdmin.from("client_meeting_chats")
    .update({ handled_at: body.handled ? new Date().toISOString() : null, handled_by: body.handled ? access.userId : null })
    .eq("meeting_id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
