import { NextRequest, NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/cron-auth";
import { runCoach } from "@/lib/health/coach-server";
import { parseSimulatedNow } from "@/lib/health/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * «المدرب» — يستدعيه pg_cron كل دقيقة (السر من push_config في x-push-secret).
 * اختبار بمحاكاة الوقت (بدون كتابة ولا إرسال): ?dry=1&at=2027-01-08T21:00
 * (at مسموح مع dry فقط — ما نرسل رسائل حقيقية بوقت وهمي.)
 */
async function handle(req: NextRequest) {
  if (!(await verifyCronSecret(req.headers.get("x-push-secret")))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const sp = req.nextUrl.searchParams;
  const dry = sp.get("dry") === "1";
  const sim = parseSimulatedNow(req.nextUrl.search);
  if (sim && !dry) return NextResponse.json({ error: "at يحتاج dry=1" }, { status: 400 });
  try {
    const reports = await runCoach(sim ?? new Date(), { dry });
    return NextResponse.json({ ok: true, dry, reports });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
