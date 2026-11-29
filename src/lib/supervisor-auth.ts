// البند 11/12: مصادقة نقطة بيانات المشرف (قراءة فقط) — لا تُستورد في مكونات العميل.
//
// طريقتان فقط، وبدونهما 401 بدون أي بيانات:
//   1) جلسة مدير (سوبر أدمن / مدير المتابعة اليومية / دور «مشرف — قراءة فقط»).
//   2) توكن قراءة فقط: Authorization: Bearer <SUPERVISOR_READ_TOKEN>
//      المنشأة من SUPERVISOR_ORG_ID (أو ?org= لو كانت ضمن SUPERVISOR_ORG_IDS المفصولة بفواصل).
import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { getDailyAccess } from "@/lib/daily-tasks/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SUPERVISOR_ROLE_NAMES } from "@/lib/supervisor-role";

export type SupervisorAuth =
  | { ok: true; orgId: string; via: "session" | "token"; name: string }
  | { ok: false; status: 401 | 403 | 500; error: string };

function tokenMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function authorizeSupervisor(req: NextRequest): Promise<SupervisorAuth> {
  const header = req.headers.get("authorization") ?? "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";

  if (bearer) {
    const expected = process.env.SUPERVISOR_READ_TOKEN?.trim();
    // توكن قصير = إعداد غلط — نرفض بدل ما نقبل توكن ضعيف
    if (!expected || expected.length < 24) return { ok: false, status: 401, error: "Unauthorized" };
    if (!tokenMatches(bearer, expected)) return { ok: false, status: 401, error: "Unauthorized" };
    const allowed = (process.env.SUPERVISOR_ORG_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const fallback = process.env.SUPERVISOR_ORG_ID?.trim() || allowed[0];
    const requested = req.nextUrl.searchParams.get("org");
    const orgId = requested && allowed.includes(requested) ? requested : fallback;
    if (!orgId) return { ok: false, status: 500, error: "SUPERVISOR_ORG_ID غير مضبوط" };
    return { ok: true, orgId, via: "token", name: "token" };
  }

  const access = await getDailyAccess(null);
  if (!access) return { ok: false, status: 401, error: "Unauthorized" };
  if (access.isManager || access.isSuper) return { ok: true, orgId: access.orgId, via: "session", name: access.name };
  // دور «مشرف — قراءة فقط» (البند 12)
  const { data } = await supabaseAdmin.from("user_profiles").select("roles(name)").eq("id", access.userId).maybeSingle();
  const role = (Array.isArray(data?.roles) ? data?.roles[0] : data?.roles) as { name?: string } | null;
  if (role?.name && SUPERVISOR_ROLE_NAMES.includes(role.name)) return { ok: true, orgId: access.orgId, via: "session", name: access.name };
  return { ok: false, status: 403, error: "للمدير أو المشرف فقط" };
}
