// ملخص التجديدات (السكرتير التنفيذي): تجديدات الشهر الحالي والقادم حسب موعد التجديد،
// مع سجل المتابعة والتقرير الذكي لكل عميل.
import type { Deal, FollowUpNote, Renewal } from "@/types";
import { phoneSearchCore } from "@/lib/phone-search";
import { MONTHS_AR } from "@/lib/utils/constants";

export const RENEWAL_OUTLOOKS = ["high", "medium", "low", "done", "lost"] as const;
export type RenewalOutlook = (typeof RENEWAL_OUTLOOKS)[number];

export interface RenewalSummaryAi {
  outlook: RenewalOutlook;
  summary: string;
  obstacle: string;
  next_step: string;
  /** حالة التجديد وقت التحليل — إذا تغيّرت فالتقرير قديم */
  status: string;
  analyzed_at: string;
}

export const RENEWAL_OUTLOOK_LABEL: Record<RenewalOutlook, string> = {
  high: "فرصة عالية",
  medium: "فرصة متوسطة",
  low: "معرّض للخسارة",
  done: "جدّد",
  lost: "ما جدّد",
};

/** حد العملاء في كل طلب تحليل (يضمن انتهاء الطلب قبل مهلة السيرفر) */
export const RENEWAL_SUMMARY_BATCH = 10;

export type RenewalGroup = "done" | "cancelled" | "overdue" | "open";

export function renewalGroup(r: Pick<Renewal, "status" | "renewal_date">, today: string): RenewalGroup {
  if (r.status === "مكتمل") return "done";
  if (r.status === "ملغي بسبب") return "cancelled";
  return r.renewal_date.slice(0, 10) < today ? "overdue" : "open";
}

/** الشهر بعد عدد من الأشهر من today (YYYY-MM-DD) */
export function reportMonth(today: string, offset: number): { key: string; label: string } {
  const [y, m] = today.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return { key: d.toISOString().slice(0, 7), label: `${MONTHS_AR[d.getUTCMonth()]} ${d.getUTCFullYear()}` };
}

/** الأيام المتبقية على الموعد (سالب = متأخر) */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today)) / 86_400_000);
}

/** ملاحظات يكتبها النظام — ليست تواصلاً مع العميل */
export function isAutoNote(note: string): boolean {
  return /^(📝 تحديث تلقائي|🔄 تم إنشاء تجديد تلقائي|ℹ️ تجديد تلقائي)/.test(note);
}

export interface HistoryRecord { type: "deal" | "renewal"; id: string; label: string }

/** سجلات العميل الأخرى (صفقات وتجديدات سابقة) بنفس الجوال، لكل تجديد. */
export function relatedRecords(targets: Renewal[], renewals: Renewal[], deals: Deal[]): Map<string, HistoryRecord[]> {
  const byPhone = new Map<string, HistoryRecord[]>();
  const add = (phone: string | undefined, rec: HistoryRecord) => {
    const core = phoneSearchCore(phone || "");
    if (!core) return;
    const list = byPhone.get(core);
    if (list) list.push(rec); else byPhone.set(core, [rec]);
  };
  // الاسم مع المصدر: نفس الجوال قد يكون لأكثر من مطعم
  for (const r of renewals) add(r.customer_phone, { type: "renewal", id: r.id, label: `تجديد ${r.renewal_date.slice(0, 7)} · ${r.customer_name}` });
  for (const d of deals) add(d.client_phone, { type: "deal", id: d.id, label: `مبيعات · ${d.client_name}` });
  return new Map(targets.map((r) => [
    r.id,
    (byPhone.get(phoneSearchCore(r.customer_phone || "")) ?? []).filter((x) => x.id !== r.id),
  ]));
}

/** التقرير قديم إذا تغيّرت الحالة أو كُتبت متابعة بعد التحليل */
export function isSummaryStale(ai: RenewalSummaryAi, status: string, notes: FollowUpNote[]): boolean {
  return ai.status !== status || notes.some((n) => Date.parse(n.created_at) > Date.parse(ai.analyzed_at));
}
