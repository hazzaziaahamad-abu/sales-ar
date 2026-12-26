import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getManager, nextClientCode } from "@/lib/server/sales-transfer";
import { hasQSales, SALES_TYPES, SALES_TYPE_LABEL, type SalesType } from "@/lib/sales-types";
import { CLOSED_BUSINESS_REASON } from "@/lib/not-renewed";
import { todayLocal } from "@/lib/utils/format";
import type { Renewal } from "@/types";

export const runtime = "nodejs";

const MAX_IDS = 100;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * POST /api/renewals/transfer { ids: string[], to: "office" | "support" | "q" }
 * ينقل عملاء «لم يجدد إلى الآن» إلى قسم مبيعات كمبيعات جديدة — للمدير فقط.
 * سجل التجديد يبقى بحالته وسببه ويُربط بالمبيعة. يرجّع moved: { renewalId: dealId }.
 */
export async function POST(req: NextRequest) {
  const manager = await getManager();
  if ("status" in manager) {
    return NextResponse.json({ error: manager.status === 401 ? "سجّل دخولك من جديد" : "النقل للمبيعات للمدير فقط" }, { status: manager.status });
  }

  const body = ((await req.json().catch(() => null)) ?? {}) as { ids?: unknown; to?: SalesType };
  const to = body.to;
  if (!to || !SALES_TYPES.includes(to)) return NextResponse.json({ error: "اختر القسم" }, { status: 400 });
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids)] : [];
  if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => typeof id === "string" && UUID.test(id))) {
    return NextResponse.json({ error: "اختر العملاء" }, { status: 400 });
  }

  try {
    const { data, error } = await supabaseAdmin.from("renewals").select("*").in("id", ids).is("sales_deal_id", null);
    if (error) throw error;
    const rows = ((data ?? []) as Renewal[]).filter((r) =>
      (!manager.orgIds || manager.orgIds.includes(r.org_id)) &&
      r.status !== "مكتمل" &&
      !(r.status === "ملغي بسبب" && r.cancel_reason === CLOSED_BUSINESS_REASON));
    if (!rows.length) return NextResponse.json({ error: "تغيّرت القائمة قبل النقل — حدّث الصفحة" }, { status: 409 });
    const orgId = rows[0].org_id;
    if (rows.some((r) => r.org_id !== orgId)) return NextResponse.json({ error: "اختر عملاء من منظمة واحدة" }, { status: 400 });
    // نحجز: الأقسام مدموجة في «المبيعات»
    if (!hasQSales(orgId) && to !== "office") return NextResponse.json({ error: "أقسام المبيعات مدموجة هنا" }, { status: 400 });

    const today = todayLocal();
    const [year, month] = today.split("-").map(Number);
    const [prefix, first] = (await nextClientCode(orgId, to)).split("-");
    const reason = (r: Renewal) => (r.cancel_reason ? `${r.status} — ${r.cancel_reason}` : r.status);
    const deals = rows.map((r, i) => ({
      id: crypto.randomUUID(),
      org_id: orgId,
      client_code: `${prefix}-${String(Number(first) + i).padStart(4, "0")}`,
      client_name: r.customer_name,
      client_phone: r.customer_phone || null,
      deal_value: r.plan_price || 0,
      plan: r.plan_name,
      source: "تجديد",
      stage: "عميل جديد",
      probability: 0,
      cycle_days: 0,
      assigned_rep_name: r.assigned_rep || null,
      added_by_name: manager.name,
      deal_date: today,
      month,
      year,
      sales_type: to,
      notes: [`من قائمة «لم يجدد إلى الآن» — موعد التجديد ${r.renewal_date} (${reason(r)})`, r.notes].filter(Boolean).join("\n"),
    }));
    const { error: insertError } = await supabaseAdmin.from("deals").insert(deals);
    if (insertError) throw insertError;

    // الربط بشرط أنه غير منقول: لو نقله أحد بنفس اللحظة نلغي مبيعتنا المكررة.
    // ما نلمس updated_at: النقل ليس متابعة للعميل.
    const claims = await Promise.all(rows.map((r, i) =>
      supabaseAdmin.from("renewals").update({ sales_deal_id: deals[i].id })
        .eq("id", r.id).is("sales_deal_id", null).select("id").maybeSingle()));
    const orphans = deals.filter((_, i) => !claims[i].data).map((d) => d.id);
    if (orphans.length) {
      for (const c of claims) if (c.error) console.error("renewal transfer claim:", c.error);
      const { error: cleanupError } = await supabaseAdmin.from("deals").delete().in("id", orphans);
      if (cleanupError) console.error("renewal transfer cleanup:", cleanupError);
    }
    const done = rows.map((r, i) => ({ r, deal: deals[i] })).filter((_, i) => claims[i].data);
    if (!done.length) return NextResponse.json({ error: "تعذّر نقل العملاء" }, { status: 409 });

    // النقل تمّ — فشل السجلات التابعة يُسجَّل ولا يلغيه
    const side = await Promise.all([
      supabaseAdmin.from("follow_up_notes").insert(done.map(({ r, deal }) => ({
        org_id: orgId, entity_type: "renewal", entity_id: r.id, author_name: manager.name,
        note: `📝 تحديث تلقائي:\nنُقل إلى ${SALES_TYPE_LABEL[to]} بالكود ${deal.client_code}`,
      }))),
      supabaseAdmin.from("activity_logs").insert(done.map(({ r, deal }) => ({
        org_id: orgId, action: "update", section: "renewals", section_label: "التجديدات", entity_id: r.id,
        entity_title: r.customer_name, user_name: manager.name,
        details: `نقل من «لم يجدد إلى الآن» إلى ${SALES_TYPE_LABEL[to]} (${deal.client_code})`,
      }))),
    ]);
    for (const s of side) if (s.error) console.error("renewal transfer follow-up:", s.error);

    return NextResponse.json({ moved: Object.fromEntries(done.map(({ r, deal }) => [r.id, deal.id])) });
  } catch (e) {
    console.error("renewal transfer:", e);
    return NextResponse.json({ error: "تعذّر نقل العملاء" }, { status: 500 });
  }
}
