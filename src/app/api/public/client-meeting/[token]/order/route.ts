import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendPushToUser } from "@/lib/push";
import { ensureChat, loadAgentContext, type AgentContext } from "@/lib/api/meeting-agent-server";

// تأكيد العميل لطلب الاشتراك/الترقية، أو طلبه يكلّم موظف.
// التأكيد طلب للمراجعة: ما يغيّر مرحلة الصفقة. والسعر من النظام لا من المتصفح.
export const runtime = "nodejs";
type Ctx = { params: Promise<{ token: string }> };

async function notify(ctx: AgentContext, title: string, body: string) {
  if (!ctx.meeting.rep_id) return;
  await sendPushToUser(ctx.meeting.rep_id, { title, body, url: "/meeting-plans", tag: `client-chat-${ctx.meeting.id}` })
    .catch((e) => console.error("order push:", e));
}

/** POST { action: "confirm", tier } | { action: "human" } */
export async function POST(req: NextRequest, { params }: Ctx) {
  const body = ((await req.json().catch(() => null)) ?? {}) as { action?: unknown; tier?: unknown };
  const ctx = await loadAgentContext((await params).token);
  if (!ctx) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (ctx === "unavailable") return NextResponse.json({ error: "غير متاح" }, { status: 409 });
  const now = new Date().toISOString();
  const name = ctx.meeting.client_name || "عميل";
  const chats = () => supabaseAdmin.from("client_meeting_chats");

  if (body.action === "human") {
    if (!(await ensureChat(ctx))) return NextResponse.json({ error: "تعذّر الإرسال" }, { status: 500 });
    const { data, error } = await chats()
      .update({ human_requested_at: now, handled_at: null, handled_by: null, updated_at: now })
      .eq("meeting_id", ctx.meeting.id).is("human_requested_at", null).select("meeting_id");
    if (error) return NextResponse.json({ error: "تعذّر الإرسال" }, { status: 500 });
    if (data?.length) await notify(ctx, `🙋 ${name} يبغى يكلّم موظف`, "افتح المحادثة وكمّل معه");
    return NextResponse.json({ ok: true });
  }

  if (body.action !== "confirm") return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
  const tier = ctx.tiers.find((t) => t.name === body.tier);
  if (!tier) return NextResponse.json({ error: "الباقة غير متاحة" }, { status: 400 });
  if (!(await ensureChat(ctx))) return NextResponse.json({ error: "تعذّر إرسال الطلب" }, { status: 500 });

  const { data, error } = await chats()
    .update({
      order_tier: tier.name, order_price: tier.price, order_period: tier.period,
      confirmed_at: now, handled_at: null, handled_by: null, updated_at: now,
    })
    .eq("meeting_id", ctx.meeting.id).is("confirmed_at", null).select("meeting_id");
  if (error) return NextResponse.json({ error: "تعذّر إرسال الطلب" }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "طلبك مؤكد من قبل — للتعديل كلّم موظف" }, { status: 409 });

  await supabaseAdmin.from("client_meetings").update({ tier_name: tier.name }).eq("id", ctx.meeting.id);
  await notify(
    ctx,
    `✅ ${ctx.kind === "upgrade" ? "طلب ترقية" : "طلب اشتراك"}: ${name}`,
    `باقة ${tier.name} — راجع الطلب وأرسل له الدفع`,
  );
  return NextResponse.json({ order: { tier: tier.name, price: tier.price, period: tier.period, confirmed_at: now } });
}
