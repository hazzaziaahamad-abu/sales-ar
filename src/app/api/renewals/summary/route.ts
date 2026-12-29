import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getPageAccess } from "@/lib/page-access-server";
import { describeGeminiError, generateJSONReliable } from "@/lib/ai/gemini";
import { RENEWAL_SUMMARY_PROMPT } from "@/lib/ai/prompts";
import { phoneLikePattern, phoneMatchesCore, phoneSearchCore } from "@/lib/phone-search";
import { RENEWAL_OUTLOOKS, RENEWAL_SUMMARY_BATCH, daysUntil, type RenewalOutlook, type RenewalSummaryAi } from "@/lib/renewal-report";
import { dateToLocal, todayLocal } from "@/lib/utils/format";
import type { Renewal } from "@/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOTES_PER_CLIENT = 12;
const PAST_NOTES_PER_CLIENT = 8;
const RELATED_PER_CLIENT = 5;

type NoteRow = { entity_id: string; author_name: string; note: string; created_at: string };
const noteForAi = (n: NoteRow) => ({ by: n.author_name, date: dateToLocal(new Date(n.created_at)), text: String(n.note ?? "").slice(0, 500) });

/**
 * POST /api/renewals/summary { ids: string[] }
 * التقرير الذكي لكل عميل في «ملخص التجديدات» بالسكرتير التنفيذي.
 * يرجّع reports: { renewalId: RenewalSummaryAi } و saved: هل حُفظت على السجل.
 */
export async function POST(req: NextRequest) {
  const access = await getPageAccess("secretary");
  if ("status" in access) {
    return NextResponse.json({ error: access.status === 401 ? "سجّل دخولك من جديد" : "ما عندك صلاحية إعداد التقرير" }, { status: access.status });
  }

  const body = ((await req.json().catch(() => null)) ?? {}) as { ids?: unknown };
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids)] : [];
  if (!ids.length || ids.length > RENEWAL_SUMMARY_BATCH || !ids.every((id) => typeof id === "string" && UUID.test(id))) {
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
        supabaseAdmin.from("follow_up_notes").select("entity_id, author_name, note, created_at")
          .eq("entity_type", "renewal").eq("entity_id", r.id)
          .order("created_at", { ascending: false }).limit(NOTES_PER_CLIENT))),
      known.length ? supabaseAdmin.from("renewals").select("id, customer_name, customer_phone, plan_name, plan_price, renewal_date, status, cancel_reason")
        .eq("org_id", orgId).or(phoneFilter("customer_phone")).order("renewal_date", { ascending: false }) : null,
      known.length ? supabaseAdmin.from("tickets").select("client_name, client_phone, issue, status, created_at")
        .eq("org_id", orgId).or(phoneFilter("client_phone")).order("created_at", { ascending: false }) : null,
      known.length ? supabaseAdmin.from("deals").select("id, client_name, client_phone, plan, stage, deal_date")
        .eq("org_id", orgId).or(phoneFilter("client_phone")).order("deal_date", { ascending: false }) : null,
    ]);
    for (const res of [...notes, renewals, tickets, deals]) if (res?.error) throw res.error;

    const related = rows.map((r, i) => ({
      renewals: (renewals?.data ?? []).filter((x) => x.id !== r.id && phoneMatchesCore(x.customer_phone, cores[i])).slice(0, RELATED_PER_CLIENT),
      deals: (deals?.data ?? []).filter((x) => phoneMatchesCore(x.client_phone, cores[i])).slice(0, RELATED_PER_CLIENT),
      tickets: (tickets?.data ?? []).filter((x) => phoneMatchesCore(x.client_phone, cores[i])).slice(0, RELATED_PER_CLIENT),
    }));
    // عملاء الشهر القادم غالباً بلا متابعات على التجديد نفسه — متابعات السجلات السابقة هي المرجع
    const pastNotes = await Promise.all(related.map((rel) => {
      const recordIds = [...rel.renewals, ...rel.deals].map((x) => x.id);
      return recordIds.length
        ? supabaseAdmin.from("follow_up_notes").select("entity_id, author_name, note, created_at")
          .eq("org_id", orgId).in("entity_id", recordIds)
          .order("created_at", { ascending: false }).limit(PAST_NOTES_PER_CLIENT)
        : null;
    }));
    for (const res of pastNotes) if (res?.error) throw res.error;

    const today = todayLocal();
    const clients = rows.map((r, i) => {
      const rel = related[i];
      const recordName = new Map([
        ...rel.renewals.map((x) => [x.id, x.customer_name] as const),
        ...rel.deals.map((x) => [x.id, x.client_name] as const),
      ]);
      return {
        id: `c${i + 1}`,
        name: r.customer_name,
        plan: r.plan_name,
        price: r.plan_price,
        renewal_date: r.renewal_date,
        days_until_renewal: daysUntil(r.renewal_date, today),
        status: r.status,
        collection_status: r.collection_status || null,
        cancel_reason: r.cancel_reason || null,
        cancel_note: r.cancel_note || null,
        assigned_rep: r.assigned_rep || null,
        notes: r.notes?.slice(0, 800) || null,
        follow_ups: ((notes[i].data ?? []) as NoteRow[]).map(noteForAi),
        past_follow_ups: ((pastNotes[i]?.data ?? []) as NoteRow[]).map((n) => ({ record: recordName.get(n.entity_id), ...noteForAi(n) })),
        other_renewals: rel.renewals.map((x) => ({ name: x.customer_name, plan: x.plan_name, price: x.plan_price, date: x.renewal_date, status: x.status, cancel_reason: x.cancel_reason })),
        deals: rel.deals.map((x) => ({ name: x.client_name, plan: x.plan, stage: x.stage, date: x.deal_date })),
        tickets: rel.tickets.map((x) => ({ name: x.client_name, issue: String(x.issue ?? "").slice(0, 200), status: x.status, date: String(x.created_at).slice(0, 10) })),
      };
    });

    let items: { id?: string; outlook?: string; summary?: string; obstacle?: string; next_step?: string }[];
    try {
      // دوال بدل نصوص: replace يفسّر رموز $ الموجودة داخل ملاحظات العملاء
      const prompt = RENEWAL_SUMMARY_PROMPT.replace("{today}", today).replace("{clients}", () => JSON.stringify(clients));
      const result = await generateJSONReliable<{ items?: unknown }>(prompt);
      items = Array.isArray(result?.items) ? result.items : [];
    } catch (e) {
      console.error("renewal summary ai:", e);
      return NextResponse.json({ error: `تعذّر إعداد التقرير: ${describeGeminiError(e)}` }, { status: 502 });
    }

    const analyzedAt = new Date().toISOString();
    const reports: Record<string, RenewalSummaryAi> = {};
    rows.forEach((r, i) => {
      const it = items.find((x) => x?.id === clients[i].id);
      const summary = String(it?.summary ?? "").trim();
      if (!it || !summary || !RENEWAL_OUTLOOKS.includes(it.outlook as RenewalOutlook)) return;
      // الحالة المسجلة هي المرجع في «جدّد»: التقرير ما يعلن تجديداً غير مسجل
      const outlook: RenewalOutlook = r.status === "مكتمل" ? "done" : it.outlook === "done" ? "high" : (it.outlook as RenewalOutlook);
      reports[r.id] = {
        outlook,
        summary: summary.slice(0, 500),
        obstacle: String(it.obstacle ?? "").trim().slice(0, 250),
        next_step: String(it.next_step ?? "").trim().slice(0, 250),
        status: r.status,
        analyzed_at: analyzedAt,
      };
    });
    if (!Object.keys(reports).length) return NextResponse.json({ error: "رد التحليل غير مكتمل، حاول مرة ثانية" }, { status: 502 });

    // ما نلمس updated_at: التقرير ليس متابعة للعميل. فشل الحفظ ما يضيّع التقرير على المدير.
    const results = await Promise.all(Object.entries(reports).map(([id, summary_ai]) =>
      supabaseAdmin.from("renewals").update({ summary_ai }).eq("id", id)));
    const failed = results.find((s) => s.error);
    if (failed) console.error("renewal summary save:", failed.error);

    return NextResponse.json({ reports, saved: !failed });
  } catch (e) {
    console.error("renewal summary:", e);
    return NextResponse.json({ error: "تعذّر إعداد التقرير" }, { status: 500 });
  }
}
