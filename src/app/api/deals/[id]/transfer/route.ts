import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getManager, nextClientCode } from "@/lib/server/sales-transfer";
import { hasQSales, SALES_TYPES, SALES_TYPE_LABEL, toSalesType, type SalesType } from "@/lib/sales-types";

export const runtime = "nodejs";

/**
 * POST /api/deals/[id]/transfer { to: "office" | "support" | "q" }
 * ينقل الصفقة نفسها (بكل سجلها) إلى قسم مبيعات آخر — للمدير فقط.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const manager = await getManager();
  if ("status" in manager) {
    return NextResponse.json({ error: manager.status === 401 ? "سجّل دخولك من جديد" : "نقل المبيعة للمدير فقط" }, { status: manager.status });
  }

  const { id } = await ctx.params;
  const body = ((await req.json().catch(() => null)) ?? {}) as { to?: SalesType };
  const to = body.to;
  if (!to || !SALES_TYPES.includes(to)) return NextResponse.json({ error: "اختر القسم" }, { status: 400 });

  const { data: deal, error: loadError } = await supabaseAdmin.from("deals")
    .select("id, org_id, client_name, client_code, sales_type").eq("id", id).maybeSingle();
  if (loadError) return NextResponse.json({ error: "تعذّر نقل المبيعة" }, { status: 500 });
  if (!deal || (manager.orgIds && !manager.orgIds.includes(deal.org_id))) {
    return NextResponse.json({ error: "المبيعة غير موجودة" }, { status: 404 });
  }
  // نحجز: الأقسام مدموجة في «المبيعات» — لا يوجد قسم آخر للنقل إليه
  if (!hasQSales(deal.org_id)) return NextResponse.json({ error: "أقسام المبيعات مدموجة هنا" }, { status: 400 });
  const from = toSalesType(deal.sales_type);
  if (from === to) return NextResponse.json({ error: `المبيعة موجودة أصلاً في ${SALES_TYPE_LABEL[to]}` }, { status: 409 });

  try {
    const client_code = await nextClientCode(deal.org_id, to);
    // ما نلمس updated_at: النقل ليس متابعة للعميل، فلا يصفّر عدّاد «بدون تحديث»
    const { data: updated, error } = await supabaseAdmin.from("deals")
      .update({ sales_type: to, client_code })
      .eq("id", id).eq("sales_type", deal.sales_type)
      .select().maybeSingle();
    if (error) throw error;
    if (!updated) return NextResponse.json({ error: "تغيّرت المبيعة قبل النقل — حدّث الصفحة" }, { status: 409 });

    const change = `القسم: ${SALES_TYPE_LABEL[from]} ← ${SALES_TYPE_LABEL[to]}`;
    const code = `الكود: ${deal.client_code || "—"} ← ${client_code}`;
    // النقل تمّ — فشل أي خطوة تابعة يُسجَّل ولا يلغيه
    const side = await Promise.all([
      supabaseAdmin.from("targeting_clients").update({ sales_type: to }).eq("deal_id", id),
      supabaseAdmin.from("follow_up_notes").insert({
        org_id: deal.org_id, entity_type: "deal", entity_id: id, author_name: manager.name,
        note: `📝 تحديث تلقائي:\n${change}\n${code}`,
      }),
      supabaseAdmin.from("activity_logs").insert({
        org_id: deal.org_id, action: "update", section: "sales", section_label: "المبيعات", entity_id: id,
        entity_title: deal.client_name, user_name: manager.name, details: `نقل المبيعة — ${change}`,
      }),
    ]);
    for (const r of side) if (r.error) console.error("deal transfer follow-up:", r.error);

    return NextResponse.json({ deal: updated });
  } catch (e) {
    console.error("deal transfer:", e);
    return NextResponse.json({ error: "تعذّر نقل المبيعة" }, { status: 500 });
  }
}
