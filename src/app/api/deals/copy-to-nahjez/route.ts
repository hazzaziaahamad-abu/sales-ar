import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getManager, nextClientCode } from "@/lib/server/sales-transfer";
import { NAHJEZ_ORG_ID } from "@/lib/sales-merge";
import { phoneKey } from "@/lib/client-meetings";
import {
  closedPhones, groupHrCandidates, hrCategory, nextHrBatch,
  HR_BATCH_MAX, HR_GROUPS, MENU_ORG_ID, type HrGroup, type HrSourceDeal,
} from "@/lib/hr-copy";
import { todayLocal } from "@/lib/utils/format";

export const runtime = "nodejs";

const PAGE = 1000;

/** كل الصفوف — الاستعلام الواحد يرجّع 1000 كحد أقصى. */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** معرّف ثابت لكل رقم: لو انضغط النسخ مرتين بنفس اللحظة ما يتكرر العميل. */
function copyId(key: string): string {
  const h = createHash("sha256").update(`nahjez-hr:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function authorize() {
  const manager = await getManager();
  if ("status" in manager) {
    return { error: NextResponse.json({ error: manager.status === 401 ? "سجّل دخولك من جديد" : "النسخ إلى نحجز للمدير فقط" }, { status: manager.status }) };
  }
  if (manager.orgIds && ![MENU_ORG_ID, NAHJEZ_ORG_ID].every((o) => manager.orgIds!.includes(o))) {
    return { error: NextResponse.json({ error: "تحتاج صلاحية على قائمة الطلبات ونحجز معاً" }, { status: 403 }) };
  }
  return { manager };
}

/** قراءة فقط من قائمة الطلبات: المتاحون للنسخ وليسوا في نحجز. */
async function load() {
  const [menu, nahjez, renewals, reps] = await Promise.all([
    fetchAll<HrSourceDeal>((a, b) => supabaseAdmin.from("deals")
      .select("client_name, client_phone, client_code, stage, plan, loss_reason, deal_date")
      .eq("org_id", MENU_ORG_ID).order("id").range(a, b)),
    fetchAll<{ id: string; client_phone: string | null; category: string | null }>((a, b) => supabaseAdmin.from("deals")
      .select("id, client_phone, category").eq("org_id", NAHJEZ_ORG_ID).order("id").range(a, b)),
    fetchAll<{ customer_phone: string | null; cancel_reason: string | null }>((a, b) => supabaseAdmin.from("renewals")
      .select("customer_phone, cancel_reason").eq("org_id", MENU_ORG_ID).order("id").range(a, b)),
    supabaseAdmin.from("user_profiles").select("name").eq("is_active", true)
      .or(`org_id.eq.${NAHJEZ_ORG_ID},extra_org_ids.cs.{${NAHJEZ_ORG_ID}}`).order("name"),
  ]);
  if (reps.error) throw reps.error;
  const groups = groupHrCandidates(menu, new Set([...nahjez.map((d) => phoneKey(d.client_phone)), ...closedPhones(renewals)]));
  // من نُسخ سابقاً ثم تعدّل رقمه في نحجز
  const ids = new Set(nahjez.map((d) => d.id));
  for (const g of HR_GROUPS) groups[g] = groups[g].filter((d) => !ids.has(copyId(d.key)));
  return {
    groups,
    batch: nextHrBatch(nahjez.map((d) => d.category)),
    reps: (reps.data ?? []).map((r) => r.name as string).filter(Boolean),
  };
}

const counts = (groups: Record<HrGroup, unknown[]>) =>
  Object.fromEntries(HR_GROUPS.map((g) => [g, groups[g].length])) as Record<HrGroup, number>;

/** GET — كم عميل متاح في كل فئة، ورقم الدفعة التالية، وموظفو نحجز. */
export async function GET() {
  const auth = await authorize();
  if (auth.error) return auth.error;
  try {
    const { groups, batch, reps } = await load();
    return NextResponse.json({ counts: counts(groups), batch, reps });
  } catch (e) {
    console.error("copy to nahjez preview:", e);
    return NextResponse.json({ error: "تعذّر تحميل العملاء" }, { status: 500 });
  }
}

/**
 * POST { group, size, rep? } — ينسخ دفعة إلى مبيعات نحجز كعملاء جدد.
 * لا يكتب أي شيء في قائمة الطلبات.
 */
export async function POST(req: NextRequest) {
  const auth = await authorize();
  if (auth.error) return auth.error;

  const body = ((await req.json().catch(() => null)) ?? {}) as { group?: HrGroup; size?: number; rep?: string | null };
  const { group, size } = body;
  if (!group || !HR_GROUPS.includes(group)) return NextResponse.json({ error: "اختر فئة العملاء" }, { status: 400 });
  if (!Number.isInteger(size) || size! < 1 || size! > HR_BATCH_MAX) {
    return NextResponse.json({ error: `حجم الدفعة من 1 إلى ${HR_BATCH_MAX}` }, { status: 400 });
  }

  try {
    const { groups, batch, reps } = await load();
    const rep = body.rep || null;
    if (rep && !reps.includes(rep)) return NextResponse.json({ error: "الموظف غير موجود في نحجز" }, { status: 400 });
    const picked = groups[group].slice(0, size);
    if (!picked.length) return NextResponse.json({ error: "ما بقي عملاء في هذه الفئة" }, { status: 409 });

    const today = todayLocal();
    const [year, month] = today.split("-").map(Number);
    const [prefix, first] = (await nextClientCode(NAHJEZ_ORG_ID, "office")).split("-");
    const category = hrCategory(batch);
    const { data, error } = await supabaseAdmin.from("deals").upsert(picked.map((d, i) => ({
      id: copyId(d.key),
      org_id: NAHJEZ_ORG_ID,
      client_code: `${prefix}-${String(Number(first) + i).padStart(4, "0")}`,
      client_name: d.client_name,
      client_phone: d.client_phone,
      deal_value: 0,
      source: "عميل من قائمة الطلبات",
      category,
      stage: "عميل جديد",
      probability: 0,
      cycle_days: 0,
      assigned_rep_name: rep,
      added_by_name: auth.manager.name,
      deal_date: today,
      month,
      year,
      sales_type: "office",
      notes: `استهداف بنظام HR — نسخة من قائمة الطلبات (${[d.client_code, d.stage, d.plan && `باقة ${d.plan}`].filter(Boolean).join("، ")})`,
    })), { onConflict: "id", ignoreDuplicates: true }).select("id");
    if (error) throw error;
    const copied = data?.length ?? 0;
    if (!copied) return NextResponse.json({ error: "هذه الدفعة نُسخت قبل لحظات — افتح النافذة من جديد" }, { status: 409 });

    // النسخ تمّ — فشل السجل لا يلغيه
    const { error: logError } = await supabaseAdmin.from("activity_logs").insert({
      org_id: NAHJEZ_ORG_ID, action: "create", section: "sales", section_label: "المبيعات", entity_id: data![0].id,
      entity_title: category, user_name: auth.manager.name, details: `نسخ ${copied} عميل من قائمة الطلبات إلى المبيعات`,
    });
    if (logError) console.error("copy to nahjez log:", logError);

    return NextResponse.json({ copied, category, remaining: groups[group].length - picked.length });
  } catch (e) {
    console.error("copy to nahjez:", e);
    return NextResponse.json({ error: "تعذّر نسخ العملاء" }, { status: 500 });
  }
}
