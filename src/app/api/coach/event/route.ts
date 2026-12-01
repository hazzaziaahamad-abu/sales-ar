import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireOwner } from "@/lib/health/owner-auth";
import { pastBedtime } from "@/lib/health/coach-plan";
import { rowToGoals } from "@/lib/health/mappers";

export const runtime = "nodejs";

/**
 * POST /api/coach/event {kind:"late_night"} — المالك فاتح التطبيق بعد موعد النوم.
 * تذكير واحد لكل ليلة، داخل التطبيق فقط (هو أصلاً فاتحه — ما نرسل إشعار ولا واتساب وقت الصمت).
 * يرجع show=true أول مرة بالليلة فقط.
 */
export async function POST(req: NextRequest) {
  const owner = await requireOwner();
  if (owner instanceof NextResponse) return owner;
  const { kind } = await req.json().catch(() => ({}));
  if (kind !== "late_night") return NextResponse.json({ error: "kind" }, { status: 400 });
  const { data: g } = await supabaseAdmin.from("health_goals").select("*").eq("user_id", owner.id).single();
  const now = new Date();
  const { past, night } = pastBedtime(rowToGoals(g!), now);
  if (!past) return NextResponse.json({ show: false });
  const { data } = await supabaseAdmin.from("coach_messages").upsert({
    user_id: owner.id, kind: "late_night", day: night, channel: "in_app", type: "behavior",
    title: "بعد موعد النوم", content: "موعد نومك فات. سكّر التطبيق — بكرة يبدأ ٥:٤٥.", url: null,
    status: "sent", delivered: true, sent_at: now.toISOString(),
  }, { onConflict: "user_id,kind,day,channel", ignoreDuplicates: true }).select("id");
  return NextResponse.json({ show: (data?.length ?? 0) > 0 });
}
