import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { clientIp } from "@/lib/api/salon-room-auth";
import { LOG_COLS } from "@/lib/salon-room";
import {
  EMPTY_INTAKE, INTAKE_CODE_LEN, applyIntake, intakeProgress, normalizeIntakeCode, sanitizeAnswers, type Intake,
} from "@/lib/salon-intake";

export const runtime = "nodejs";

/* ─── حدّ المحاولات الخاطئة لكل IP (ذاكرة السيرفر) ─── */
const MAX_FAILS = 8;
const LOCK_MS = 15 * 60_000;
const fails = new Map<string, { n: number; until: number }>();
function locked(ip: string) {
  const f = fails.get(ip);
  return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60_000) : 0;
}
function fail(ip: string) {
  const f = fails.get(ip);
  const n = (f && f.until > Date.now() ? 0 : f?.n ?? 0) + 1;
  fails.set(ip, n >= MAX_FAILS ? { n: 0, until: Date.now() + LOCK_MS } : { n, until: 0 });
}

const COLS = "id, org_id, salon_name, owner_name, phone, city, baseline, diagnosis, intake, archived";

/**
 * POST /api/public/salon-intake { code, action: "open" | "save" | "submit", answers? }
 *   open   → اسم الصالون + الإجابات السابقة (لو رجعت المالكة تكمل).
 *   save   → حفظ مسودة.
 *   submit → حفظ + نقل الإجابات للتشخيص الأولي + سطر في سجل المتابعة.
 * كل طلب يتحقق من الكود من جديد (بدون جلسة).
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  const wait = locked(ip);
  if (wait) return NextResponse.json({ error: `محاولات كثيرة — حاولي بعد ${wait} دقيقة` }, { status: 429 });

  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const code = normalizeIntakeCode(b.code);
  const action = b.action === "save" || b.action === "submit" ? b.action : "open";
  if (code.length !== INTAKE_CODE_LEN) return NextResponse.json({ error: `الكود ${INTAKE_CODE_LEN} أرقام` }, { status: 400 });

  const { data: c } = await supabaseAdmin.from("consult_clients").select(COLS).eq("intake_code", code).eq("archived", false).maybeSingle();
  if (!c) {
    fail(ip);
    await new Promise((r) => setTimeout(r, 500));
    return NextResponse.json({ error: "الكود غير صحيح — تأكدي منه مع المستشارة" }, { status: 401 });
  }
  fails.delete(ip);

  const now = new Date().toISOString();
  const intake: Intake = { ...EMPTY_INTAKE, ...((c.intake ?? {}) as Partial<Intake>) };

  if (action === "open") {
    if (!intake.opened_at) {
      await supabaseAdmin.from("consult_clients").update({ intake: { ...intake, opened_at: now } }).eq("id", c.id);
    }
    return NextResponse.json(
      { salon_name: c.salon_name, answers: intake.answers, submitted_at: intake.submitted_at },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const answers = { ...intake.answers, ...sanitizeAnswers(b.answers) };
  if (JSON.stringify(answers).length > 60000) return NextResponse.json({ error: "البيانات طويلة جداً" }, { status: 400 });
  const next: Intake = { ...intake, answers, opened_at: intake.opened_at ?? now, saved_at: now };
  let extra: Record<string, unknown> = {};

  if (action === "submit") {
    const { fields, applied } = applyIntake(
      { owner_name: c.owner_name, phone: c.phone, city: c.city, baseline: c.baseline ?? {}, diagnosis: c.diagnosis ?? {} },
      answers, intake.applied ?? {},
    );
    extra = fields;
    next.applied = applied;
    next.submitted_at = now;
    next.submit_count = (intake.submit_count ?? 0) + 1;
  }

  const { error } = await supabaseAdmin.from("consult_clients").update({ ...extra, intake: next, updated_at: now }).eq("id", c.id);
  if (error) return NextResponse.json({ error: "تعذّر الحفظ — حاولي مرة ثانية" }, { status: 500 });

  if (action === "submit") {
    const p = intakeProgress(answers);
    await supabaseAdmin.from("consult_logs").insert({
      org_id: c.org_id, client_id: c.id, kind: "note", author: "المالكة (الاستبيان)",
      body: `${next.submit_count > 1 ? "حدّثت" : "عبّت"} المالكة استبيان البيانات الأولية (${p.done} من ${p.total} سؤال) — نزلت الإجابات في التشخيص الأولي`,
    }).select(LOG_COLS);
  }
  return NextResponse.json({ ok: true, submitted_at: next.submitted_at });
}
