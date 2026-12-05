import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MANAGER_TASK_COLS, getManagerTaskAccess, kindFor, parseMinutes } from "@/lib/api/manager-tasks-access";

export const runtime = "nodejs";

/** GET /api/manager-tasks → مهام «مكتب الإنجاز» (المفتوحة + المنجزة آخر ٣٠ يوم). */
export async function GET() {
  const access = await getManagerTaskAccess();
  if (access instanceof NextResponse) return access;
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabaseAdmin
    .from("manager_tasks").select(MANAGER_TASK_COLS)
    .eq("org_id", access.orgId).eq("user_id", access.userId)
    .or(`done_at.is.null,done_at.gte.${since}`)
    .order("sort_order", { ascending: true }).order("created_at", { ascending: true }).limit(1000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ tasks: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

/** POST /api/manager-tasks { title, minutes? } → إضافة مهمة لآخر القائمة. */
export async function POST(req: NextRequest) {
  const access = await getManagerTaskAccess();
  if (access instanceof NextResponse) return access;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const title = String(b.title ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!title) return NextResponse.json({ error: "اكتب المهمة" }, { status: 400 });
  const minutes = parseMinutes(b.minutes) ?? (b.kind === "deep" ? 90 : 15);
  const { data: last } = await supabaseAdmin
    .from("manager_tasks").select("sort_order").eq("org_id", access.orgId).eq("user_id", access.userId)
    .order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabaseAdmin
    .from("manager_tasks")
    .insert({ org_id: access.orgId, user_id: access.userId, title, planned_minutes: minutes, kind: kindFor(minutes), sort_order: (last?.sort_order ?? -1) + 1 })
    .select(MANAGER_TASK_COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ task: data });
}

/** PUT /api/manager-tasks { order: string[] } → إعادة ترتيب القائمة بعد السحب. */
export async function PUT(req: NextRequest) {
  const access = await getManagerTaskAccess();
  if (access instanceof NextResponse) return access;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const order = Array.isArray(b.order) ? b.order.filter((x): x is string => typeof x === "string").slice(0, 1000) : [];
  const results = await Promise.all(order.map((id, i) =>
    supabaseAdmin.from("manager_tasks").update({ sort_order: i })
      .eq("id", id).eq("org_id", access.orgId).eq("user_id", access.userId)));
  const failed = results.find((r) => r.error);
  if (failed?.error) return NextResponse.json({ error: failed.error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
