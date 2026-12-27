import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { agentReply, ensureChat, loadAgentContext, nameOf, orderOf } from "@/lib/api/meeting-agent-server";
import { MAX_MESSAGE, MAX_TURNS, type ChatMessage, type ChatView } from "@/lib/meeting-agent";

// حوار العميل مع المساعد الذكي في خطة الاجتماع — عام بالتوكن، ومحدود الحجم والعدد.
export const runtime = "nodejs";
export const maxDuration = 60;
type Ctx = { params: Promise<{ token: string }> };

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const hits = new Map<string, number[]>();
function rateLimited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, list);
  return list.length > MAX_PER_WINDOW;
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const ctx = await loadAgentContext((await params).token);
  if (!ctx) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (ctx === "unavailable") return NextResponse.json({ available: false });
  const base = { available: true, client_name: nameOf(ctx.meeting) };
  if (!ctx.meeting.registered_at) {
    const locked: ChatView = {
      ...base, registered: false, ticket_number: null, kind: "new", current_plan: null, messages: [], tiers: [], insights: {}, order: null, human_requested: false,
    };
    return NextResponse.json(locked, { headers: { "Cache-Control": "no-store" } });
  }
  const { data: ticket } = ctx.meeting.ticket_id
    ? await supabaseAdmin.from("work_tickets").select("ticket_number").eq("id", ctx.meeting.ticket_id).maybeSingle()
    : { data: null };
  const view: ChatView = {
    ...base,
    registered: true,
    ticket_number: ticket?.ticket_number ?? null,
    kind: ctx.kind,
    current_plan: ctx.plan,
    messages: ctx.chat?.messages.length ? ctx.chat.messages : [ctx.greeting],
    tiers: ctx.tiers,
    insights: ctx.chat?.insights ?? {},
    order: orderOf(ctx.chat),
    human_requested: !!ctx.chat?.human_requested_at,
  };
  return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
}

/** POST { message } → رد المساعد. التاريخ من القاعدة، لا من المتصفح. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  if (rateLimited(ip)) return NextResponse.json({ error: "رسائل كثيرة، جرّب بعد دقائق أو كلّم موظف" }, { status: 429 });

  const body = ((await req.json().catch(() => null)) ?? {}) as { message?: unknown };
  const text = typeof body.message === "string" ? body.message.trim().slice(0, MAX_MESSAGE) : "";
  if (!text) return NextResponse.json({ error: "اكتب رسالتك" }, { status: 400 });

  const ctx = await loadAgentContext((await params).token);
  if (!ctx) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (ctx === "unavailable") return NextResponse.json({ error: "المحادثة غير متاحة" }, { status: 409 });
  if (!ctx.meeting.registered_at) return NextResponse.json({ error: "اكتب اسم المحل ورقم الجوال أول" }, { status: 403 });
  const turns = ctx.chat?.turns ?? 0;
  if (turns >= MAX_TURNS) return NextResponse.json({ error: "وصلنا حد المحادثة — اضغط «كلّم موظف» ونكمل معك" }, { status: 429 });

  const now = new Date().toISOString();
  const history: ChatMessage[] = [
    ...(ctx.chat?.messages.length ? ctx.chat.messages : [ctx.greeting]),
    { role: "client", text, at: now },
  ];
  let result: Awaited<ReturnType<typeof agentReply>> = null;
  try {
    result = await agentReply(ctx, history, ctx.chat?.insights ?? {});
  } catch (e) {
    console.error("meeting agent:", e instanceof Error ? e.message : e);
  }
  if (!result) return NextResponse.json({ error: "تعذّر الرد الآن، جرّب مرة ثانية أو كلّم موظف" }, { status: 502 });

  const message = { ...result.message, at: new Date().toISOString() };
  if (!(await ensureChat(ctx))) return NextResponse.json({ error: "تعذّر حفظ المحادثة" }, { status: 500 });
  // شرط turns يمنع رسالتين متزامنتين (تبويبين) من مسح بعض
  const { data, error } = await supabaseAdmin
    .from("client_meeting_chats")
    .update({ messages: [...history, message], insights: result.insights, turns: turns + 1, updated_at: now })
    .eq("meeting_id", ctx.meeting.id).eq("turns", turns).select("meeting_id");
  if (error) return NextResponse.json({ error: "تعذّر حفظ المحادثة" }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "المحادثة مفتوحة في مكان ثاني — حدّث الصفحة" }, { status: 409 });
  return NextResponse.json({ message, insights: result.insights });
}
