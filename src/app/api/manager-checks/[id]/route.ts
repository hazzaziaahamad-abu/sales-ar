import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MANAGER_CHECK_COLS, getManagerTaskAccess, parseEveryDays, parseLink } from "@/lib/api/manager-tasks-access";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

async function own(id: string) {
  const access = await getManagerTaskAccess();
  if (access instanceof NextResponse) return { res: access };
  const { data } = await supabaseAdmin
    .from("manager_checks").select("id")
    .eq("id", id).eq("org_id", access.orgId).eq("user_id", access.userId).maybeSingle();
  if (!data) return { res: NextResponse.json({ error: "غير موجود" }, { status: 404 }) };
  return {};
}

/**
 * PATCH /api/manager-checks/[id] { title?, every_days?, link?, checked?, note? }
 * checked: true ← «راجعت» (يصفّر العدّاد ويحفظ note)، false ← تراجع (مستحقة الحين).
 */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { res } = await own(id);
  if (res) return res;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof b.title === "string") {
    const t = b.title.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!t) return NextResponse.json({ error: "اكتب اسم المراجعة" }, { status: 400 });
    patch.title = t;
  }
  if (b.every_days !== undefined) {
    const d = parseEveryDays(b.every_days);
    if (!d) return NextResponse.json({ error: "المدة من ١ إلى ٣٦٥ يوم" }, { status: 400 });
    patch.every_days = d;
  }
  if (b.link !== undefined) {
    const link = parseLink(b.link);
    if (link === null) return NextResponse.json({ error: "الرابط غير صالح" }, { status: 400 });
    patch.link = link;
  }
  if (b.checked === true) patch.last_checked_at = new Date().toISOString();
  if (b.checked === false) patch.last_checked_at = null;
  if (typeof b.note === "string") patch.last_note = b.note.trim().slice(0, 300);
  const { data, error } = await supabaseAdmin.from("manager_checks").update(patch).eq("id", id).select(MANAGER_CHECK_COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ check: data });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { res } = await own(id);
  if (res) return res;
  const { error } = await supabaseAdmin.from("manager_checks").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
