import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MANAGER_CHECK_COLS, getManagerTaskAccess, parseEveryDays, parseLink } from "@/lib/api/manager-tasks-access";

export const runtime = "nodejs";

/** GET /api/manager-checks → المراجعات الدورية في «مكتب الإنجاز». */
export async function GET() {
  const access = await getManagerTaskAccess();
  if (access instanceof NextResponse) return access;
  const { data, error } = await supabaseAdmin
    .from("manager_checks").select(MANAGER_CHECK_COLS)
    .eq("org_id", access.orgId).eq("user_id", access.userId)
    .order("sort_order", { ascending: true }).order("created_at", { ascending: true }).limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ checks: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

/** POST /api/manager-checks { title, every_days?, link? } */
export async function POST(req: NextRequest) {
  const access = await getManagerTaskAccess();
  if (access instanceof NextResponse) return access;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const title = String(b.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!title) return NextResponse.json({ error: "اكتب اسم المراجعة" }, { status: 400 });
  const link = parseLink(b.link);
  if (link === null) return NextResponse.json({ error: "الرابط غير صالح" }, { status: 400 });
  const { data: last } = await supabaseAdmin
    .from("manager_checks").select("sort_order").eq("org_id", access.orgId).eq("user_id", access.userId)
    .order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabaseAdmin
    .from("manager_checks")
    .insert({
      org_id: access.orgId, user_id: access.userId, title, link,
      every_days: parseEveryDays(b.every_days) ?? 7, sort_order: (last?.sort_order ?? -1) + 1,
    })
    .select(MANAGER_CHECK_COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ check: data });
}
