import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ensureChat, loadAgentContext, nameOf, orderOf } from "@/lib/api/meeting-agent-server";
import { logTicket, notifyStaff } from "@/lib/api/meeting-registration";
import { handoffSummary } from "@/lib/meeting-agent";

// تأكيد العميل لطلب الاشتراك/الترقية، أو طلبه يكلّم موظف.
// التأكيد طلب للمراجعة: ما يغيّر مرحلة الصفقة. والسعر من النظام لا من المتصفح.
export const runtime = "nodejs";
type Ctx = { params: Promise<{ token: string }> };

/** POST { action: "confirm", tier } | { action: "human" } */
export async function POST(req: NextRequest, { params }: Ctx) {
  const body = ((await req.json().catch(() => null)) ?? {}) as { action?: unknown; tier?: unknown };
  const ctx = await loadAgentContext((await params).token);
  if (!ctx) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (ctx === "unavailable") return NextResponse.json({ error: "غير متاح" }, { status: 409 });
  const now = new Date().toISOString();
  const name = nameOf(ctx.meeting) || "عميل";
  const chats = () => supabaseAdmin.from("client_meeting_chats");

  if (body.action === "human") {
    // قبل التسجيل ما عندنا محادثة ولا تذكرة: يكفي إن واتساب ينفتح له
    if (!ctx.meeting.registered_at) return NextResponse.json({ ok: true });
    if (!(await ensureChat(ctx))) return NextResponse.json({ error: "تعذّر الإرسال" }, { status: 500 });
    const { data, error } = await chats()
      .update({ human_requested_at: now, handled_at: null, handled_by: null, updated_at: now })
      .eq("meeting_id", ctx.meeting.id).is("human_requested_at", null).select("meeting_id");
    if (error) return NextResponse.json({ error: "تعذّر الإرسال" }, { status: 500 });
    if (data?.length) {
      const summary = handoffSummary({
        name: "", plan: ctx.plan, insights: ctx.chat?.insights ?? {}, messages: ctx.chat?.messages ?? [], order: orderOf(ctx.chat),
      });
      await logTicket(ctx, `🙋 العميل طلب يكلّم موظف${summary ? `\nملخص النقاش:\n${summary}` : ""}`, { priority: "high" });
      await notifyStaff(ctx, `🙋 ${name} يبغى يكلّم موظف`, "افتح المحادثة وكمّل معه", "/ai-sales");
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action !== "confirm") return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
  if (!ctx.meeting.registered_at) return NextResponse.json({ error: "اكتب اسم المحل ورقم الجوال أول" }, { status: 403 });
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
  const what = ctx.kind === "upgrade" ? "طلب ترقية" : "طلب اشتراك";
  const ins = ctx.chat?.insights ?? {};
  await logTicket(ctx, [
    `✅ أكّد العميل ${what}: ${tier.name} — ${tier.price} ${tier.period}`,
    ins.activity && `النشاط: ${ins.activity}`,
    ins.branches && `الفروع: ${ins.branches}`,
    ins.needs?.length && `الاحتياج: ${ins.needs.join("، ")}`,
    ins.objections?.length && `الاعتراضات: ${ins.objections.join("، ")}`,
  ].filter(Boolean).join("\n"), { title: `${what} (${tier.name}): ${name}`, priority: "high" });
  await notifyStaff(ctx, `✅ ${what}: ${name}`, `باقة ${tier.name} — راجع الطلب وأرسل له الدفع`, "/ai-sales");
  return NextResponse.json({ order: { tier: tier.name, price: tier.price, period: tier.period, confirmed_at: now } });
}
