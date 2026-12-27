import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthUser } from "@/lib/permissions";
import { describeGeminiError, generateJSONReliable } from "@/lib/ai/gemini";
import { RETARGET_ANALYSIS_PROMPT } from "@/lib/ai/prompts";
import { phoneLikePattern, phoneMatchesCore, phoneSearchCore } from "@/lib/phone-search";
import { RETARGET_ANALYZE_BATCH, RETARGET_VERDICTS, type RetargetAnalysis, type RetargetVerdict } from "@/lib/retarget";
import { todayLocal } from "@/lib/utils/format";
import type { Renewal } from "@/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOTES_PER_CLIENT = 8;
const RELATED_PER_CLIENT = 5;

/** من يفتح صفحة التجديدات ويقدر يعدّل — مع المنظمات المسموحة له (null = الكل). */
async function getAccess(): Promise<{ status: 401 | 403 } | { orgIds: string[] | null }> {
  const user = await getAuthUser();
  if (!user) return { status: 401 };
  const { data } = await supabaseAdmin
    .from("user_profiles")
    .select("org_id, extra_org_ids, is_super_admin, is_active, is_read_only, roles(allowed_pages)")
    .eq("id", user.id)
    .maybeSingle();
  if (!data || data.is_active === false || data.is_read_only === true) return { status: 403 };
  if (data.is_super_admin === true) return { orgIds: null };
  const role = (Array.isArray(data.roles) ? data.roles[0] : data.roles) as { allowed_pages?: string[] | null } | null;
  if (!role?.allowed_pages?.includes("renewals")) return { status: 403 };
  return { orgIds: [data.org_id as string, ...((data.extra_org_ids as string[] | null) ?? [])] };
}

/**
 * POST /api/renewals/analyze { ids: string[] }
 * تحليل ذكي لعملاء «لم يجدد إلى الآن» — توصية فقط، والموظف هو من ينقل العميل.
 * يحفظ النتيجة على سجل التجديد ويرجّع analyses: { renewalId: RetargetAnalysis }.
 */
export async function POST(req: NextRequest) {
  const access = await getAccess();
  if ("status" in access) {
    return NextResponse.json({ error: access.status === 401 ? "سجّل دخولك من جديد" : "ما عندك صلاحية تحليل التجديدات" }, { status: access.status });
  }

  const body = ((await req.json().catch(() => null)) ?? {}) as { ids?: unknown };
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids)] : [];
  if (!ids.length || ids.length > RETARGET_ANALYZE_BATCH || !ids.every((id) => typeof id === "string" && UUID.test(id))) {
    return NextResponse.json({ error: "اختر العملاء" }, { status: 400 });
  }

  try {
    const { data, error } = await supabaseAdmin.from("renewals").select("*").in("id", ids);
    if (error) throw error;
    const rows = ((data ?? []) as (Renewal & { cancel_note?: string | null })[])
      .filter((r) => !access.orgIds || access.orgIds.includes(r.org_id));
    if (!rows.length) return NextResponse.json({ error: "تغيّرت القائمة — حدّث الصفحة" }, { status: 409 });
    const orgId = rows[0].org_id;
    if (rows.some((r) => r.org_id !== orgId)) return NextResponse.json({ error: "اختر عملاء من منظمة واحدة" }, { status: 400 });

    // السجلات المرتبطة تُطابق برقم الجوال (مخزّن بصيغ مختلفة): نمط واسع ثم تصفية دقيقة
    const cores = rows.map((r) => phoneSearchCore(r.customer_phone || ""));
    const known = [...new Set(cores.filter(Boolean))];
    const phoneFilter = (col: string) => known.map((c) => `${col}.ilike.${phoneLikePattern(c)}`).join(",");
    const [notes, renewals, tickets, deals] = await Promise.all([
      Promise.all(rows.map((r) =>
        supabaseAdmin.from("follow_up_notes").select("author_name, note, created_at")
          .eq("entity_type", "renewal").eq("entity_id", r.id)
          .order("created_at", { ascending: false }).limit(NOTES_PER_CLIENT))),
      known.length ? supabaseAdmin.from("renewals").select("id, customer_name, customer_phone, plan_name, renewal_date, status")
        .eq("org_id", orgId).or(phoneFilter("customer_phone")).order("renewal_date", { ascending: false }) : null,
      known.length ? supabaseAdmin.from("tickets").select("client_name, client_phone, issue, status, created_at")
        .eq("org_id", orgId).or(phoneFilter("client_phone")).order("created_at", { ascending: false }) : null,
      known.length ? supabaseAdmin.from("deals").select("client_name, client_phone, plan, stage, deal_date")
        .eq("org_id", orgId).or(phoneFilter("client_phone")).order("deal_date", { ascending: false }) : null,
    ]);
    for (const res of [...notes, renewals, tickets, deals]) if (res?.error) throw res.error;

    const clients = rows.map((r, i) => ({
      id: `c${i + 1}`,
      name: r.customer_name,
      plan: r.plan_name,
      price: r.plan_price,
      renewal_date: r.renewal_date,
      status: r.status,
      cancel_reason: r.cancel_reason || null,
      cancel_note: r.cancel_note || null,
      notes: r.notes?.slice(0, 800) || null,
      follow_ups: (notes[i].data ?? []).map((n) => ({ by: n.author_name, date: String(n.created_at).slice(0, 10), text: String(n.note ?? "").slice(0, 500) })),
      // نفس الجوال قد يكون لأكثر من مطعم — الاسم مرفق ليميّز التحليل بينها
      other_renewals: (renewals?.data ?? []).filter((x) => x.id !== r.id && phoneMatchesCore(x.customer_phone, cores[i])).slice(0, RELATED_PER_CLIENT)
        .map((x) => ({ name: x.customer_name, plan: x.plan_name, date: x.renewal_date, status: x.status })),
      tickets: (tickets?.data ?? []).filter((x) => phoneMatchesCore(x.client_phone, cores[i])).slice(0, RELATED_PER_CLIENT)
        .map((x) => ({ name: x.client_name, issue: String(x.issue ?? "").slice(0, 200), status: x.status, date: String(x.created_at).slice(0, 10) })),
      deals: (deals?.data ?? []).filter((x) => phoneMatchesCore(x.client_phone, cores[i])).slice(0, RELATED_PER_CLIENT)
        .map((x) => ({ name: x.client_name, plan: x.plan, stage: x.stage, date: x.deal_date })),
    }));

    let items: { id?: string; verdict?: string; reason?: string; next_step?: string }[];
    try {
      // دوال بدل نصوص: replace يفسّر رموز $ الموجودة داخل ملاحظات العملاء
      const prompt = RETARGET_ANALYSIS_PROMPT.replace("{today}", todayLocal()).replace("{clients}", () => JSON.stringify(clients));
      const result = await generateJSONReliable<{ items?: unknown }>(prompt);
      items = Array.isArray(result?.items) ? result.items : [];
    } catch (e) {
      console.error("renewal analyze ai:", e);
      return NextResponse.json({ error: `تعذّر التحليل: ${describeGeminiError(e)}` }, { status: 502 });
    }

    const analyzedAt = new Date().toISOString();
    const analyses: Record<string, RetargetAnalysis> = {};
    rows.forEach((r, i) => {
      const it = items.find((x) => x?.id === clients[i].id);
      if (!it || !RETARGET_VERDICTS.includes(it.verdict as RetargetVerdict)) return;
      analyses[r.id] = {
        verdict: it.verdict as RetargetVerdict,
        reason: String(it.reason ?? "").trim().slice(0, 300),
        next_step: String(it.next_step ?? "").trim().slice(0, 200),
        analyzed_at: analyzedAt,
      };
    });
    if (!Object.keys(analyses).length) return NextResponse.json({ error: "رد التحليل غير مكتمل، حاول مرة ثانية" }, { status: 502 });

    // ما نلمس updated_at: التحليل ليس متابعة للعميل
    const saved = await Promise.all(Object.entries(analyses).map(([id, retarget_ai]) =>
      supabaseAdmin.from("renewals").update({ retarget_ai }).eq("id", id)));
    const failed = saved.find((s) => s.error);
    if (failed) throw failed.error;

    return NextResponse.json({ analyses });
  } catch (e) {
    console.error("renewal analyze:", e);
    return NextResponse.json({ error: "تعذّر تحليل العملاء" }, { status: 500 });
  }
}
