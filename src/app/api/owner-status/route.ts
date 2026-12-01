import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/permissions";
import { listOwners } from "@/lib/health/coach-server";
import { quietFor } from "@/lib/health/quiet-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/owner-status — لأي مستخدم مسجّل: هل المالك «غير متاح» الحين (وقت الأسرة)؟
 * ما يكشف تفاصيل الجدول — بس الحالة ووقت الرجوع.
 */
export async function GET() {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const owners = await listOwners();
  const out = [];
  for (const o of owners) {
    if (o.id === user.id) continue;
    const q = await quietFor(o.id);
    if (q?.quiet && q.reason === "protected") out.push({ name: o.name, until: q.until?.toISOString() ?? null });
  }
  return NextResponse.json({ unavailable: out }, { headers: { "Cache-Control": "private, max-age=60" } });
}
