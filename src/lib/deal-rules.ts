// قواعد جودة البيانات للصفقات والتجديدات — مشتركة بين النموذج، الإكمال السريع، وتنبيهات «بيانات ناقصة».
//
// المبدأ: القواعد الإجبارية تنطبق على السجلات الجديدة فقط (أُنشئت من تاريخ الإطلاق وبعده)،
// والسجلات القديمة تنحفظ عادي — لكن يطلع لصاحبها تنبيه يقوله وش ناقص ووش يسوي.
import { saudiDateStr } from "@/lib/utils/format";

/** تاريخ تفعيل القواعد الإجبارية (بتوقيت الرياض). السجلات المنشأة قبله لا تُمنع من الحفظ. */
export const RULES_START = "2026-11-29";

/** هل السجل خاضع للقواعد الإجبارية؟ (بدون تاريخ إنشاء = سجل جديد لم يُحفظ بعد) */
export function rulesApply(createdAt?: string | null): boolean {
  if (!createdAt) return true;
  const t = new Date(createdAt);
  if (Number.isNaN(t.getTime())) return true;
  return saudiDateStr(t) >= RULES_START;
}

// ─── البند 1: القيمة والباقة من مرحلة «تفاوض» ────────────────────────────
/** المراحل المتقدمة التي تتطلب باقة وقيمة متوقعة قبل الحفظ */
export const VALUE_REQUIRED_STAGES = ["تفاوض", "تم إرسال العرض", "تجهيز", "انتظار الدفع", "مكتملة"] as const;
const VALUE_REQUIRED = new Set<string>(VALUE_REQUIRED_STAGES);

/** المراحل المغلقة (مكتملة أو خاسرة) — لا تدخل في قيمة الأنبوب */
export const CLOSED_DEAL_STAGES = ["مكتملة", "مرفوض مع سبب", "استهداف خاطئ", "كنسل التجربة", "غير مهتم", "غير متجاوب"] as const;
const CLOSED = new Set<string>(CLOSED_DEAL_STAGES);
export const isOpenDealStage = (stage: string) => !CLOSED.has(stage);

export const needsValue = (stage: string) => VALUE_REQUIRED.has(stage);

/** الحقول الناقصة لصفقة في مرحلة متقدمة: ["الباقة", "القيمة المتوقعة"] أو [] */
export function missingValueFields(d: { stage: string; deal_value?: number | null; plan?: string | null }): string[] {
  if (!needsValue(d.stage)) return [];
  const out: string[] = [];
  if (!(d.plan ?? "").trim()) out.push("الباقة");
  if (!(Number(d.deal_value) > 0)) out.push("القيمة المتوقعة");
  return out;
}

/** هل الصفقة «متقدمة بدون قيمة»؟ (للفلتر والعدّاد) */
export const isAdvancedWithoutValue = (d: { stage: string; deal_value?: number | null; plan?: string | null }) =>
  missingValueFields(d).length > 0;

/** رسالة المنع عند الحفظ — تقول للموظف بالضبط وش يسوي */
export function valueRuleMessage(missing: string[], stage: string): string {
  return `المرحلة «${stage}» تتطلب ${missing.join(" و")} — اختر الباقة (تنعبّى القيمة تلقائياً من سعرها) ثم عدّل القيمة لو تختلف.`;
}

// ─── تنبيهات «بيانات ناقصة» ───────────────────────────────────────────────
export interface DataIssue {
  /** مفتاح فريد: نوع-معرّف-المشكلة */
  key: string;
  kind: "deal_value";
  entityType: "deal" | "renewal";
  id: string;
  name: string;
  owner?: string | null;
  /** وش الناقص */
  problem: string;
  /** وش يسوي الموظف */
  action: string;
  href: string;
}

export const ISSUE_LABEL: Record<DataIssue["kind"], string> = {
  deal_value: "📝 صفقات متقدمة بدون قيمة/باقة",
};

type DealLike = {
  id: string; client_name: string; stage: string; deal_value?: number | null; plan?: string | null;
  sales_type?: string | null; assigned_rep_name?: string | null; created_at?: string;
};

export function dealHrefFor(d: { id: string; sales_type?: string | null }, supportMerged: boolean): string {
  const path = d.sales_type === "support" && !supportMerged ? "/support-sales" : "/sales";
  return `${path}?deal=${d.id}&edit=1`;
}

/** مشاكل صفقة واحدة (فارغة لو سليمة) */
export function dealIssues(d: DealLike, supportMerged: boolean): DataIssue[] {
  const out: DataIssue[] = [];
  const href = dealHrefFor(d, supportMerged);
  const missing = missingValueFields(d);
  if (missing.length) {
    out.push({
      key: `deal-${d.id}-value`, kind: "deal_value", entityType: "deal", id: d.id, name: d.client_name, owner: d.assigned_rep_name,
      problem: `في «${d.stage}» بدون ${missing.join(" و")}`,
      action: "افتح الصفقة واختر الباقة والقيمة المتوقعة",
      href,
    });
  }
  return out;
}

/**
 * سبب منع «إكمال سريع» (زر دفع ✓، مراحل KPI، ملف العميل) — null لو مسموح.
 * يطبّق على الصفقات الجديدة فقط؛ القديمة تكتمل عادي.
 */
export function completionBlockReason(d: { stage?: string; deal_value?: number | null; plan?: string | null; created_at?: string | null }): string | null {
  if (!rulesApply(d.created_at)) return null;
  const missing = missingValueFields({ stage: "مكتملة", deal_value: d.deal_value, plan: d.plan });
  return missing.length ? valueRuleMessage(missing, "مكتملة") : null;
}
