import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MANAGER_TASK_COLS, getManagerTaskAccess, kindFor, parseMinutes } from "@/lib/api/manager-tasks-access";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

async function own(id: string) {
  const access = await getManagerTaskAccess();
  if (access instanceof NextResponse) return { res: access };
  const { data } = await supabaseAdmin
    .from("manager_tasks").select("id, minutes_spent")
    .eq("id", id).eq("org_id", access.orgId).eq("user_id", access.userId).maybeSingle();
  if (!data) return { res: NextResponse.json({ error: "غير موجود" }, { status: 404 }) };
  return { row: data as { id: string; minutes_spent: number } };
}

/** PATCH /api/manager-tasks/[id] { title?, notes?, minutes?, done?, add_minutes? } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { res, row } = await own(id);
  if (res) return res;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof b.title === "string") {
    const t = b.title.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!t) return NextResponse.json({ error: "اكتب المهمة" }, { status: 400 });
    patch.title = t;
  }
  if (typeof b.notes === "string") patch.notes = b.notes.trim().slice(0, 3000);
  const minutes = parseMinutes(b.minutes);
  if (minutes) { patch.planned_minutes = minutes; patch.kind = kindFor(minutes); }
  if (typeof b.done === "boolean") patch.done_at = b.done ? new Date().toISOString() : null;
  const add = Number(b.add_minutes);
  if (Number.isFinite(add) && add > 0) patch.minutes_spent = (row!.minutes_spent ?? 0) + Math.min(600, Math.round(add));
  const { data, error } = await supabaseAdmin.from("manager_tasks").update(patch).eq("id", id).select(MANAGER_TASK_COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ task: data });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const { res } = await own(id);
  if (res) return res;
  const { error } = await supabaseAdmin.from("manager_tasks").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
