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
  kind: "deal_value" | "loss_reason" | "client_name" | "pay_date";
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
  loss_reason: "❓ صفقات خاسرة بدون سبب",
  client_name: "🏷️ اسم العميل رقم بدل اسم المحل",
  pay_date: "💳 مكتملة بدون تاريخ دفع (ما تنحسب في مبيعاتك)",
};

type DealLike = {
  id: string; client_name: string; stage: string; deal_value?: number | null; plan?: string | null;
  sales_type?: string | null; assigned_rep_name?: string | null; created_at?: string;
  loss_reason?: string | null; loss_note?: string | null; close_date?: string | null;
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
  // البند 9: مكتملة بدون تاريخ دفع — ما تنحسب في المبيعات لين يتحدد التاريخ
  if (d.stage === "مكتملة" && !d.close_date) {
    out.push({
      key: `deal-${d.id}-paydate`, kind: "pay_date", entityType: "deal", id: d.id, name: d.client_name, owner: d.assigned_rep_name,
      problem: "مكتملة بدون تاريخ دفع",
      action: "افتح الصفقة وحدد «تاريخ الدفع» عشان تنحسب في مبيعات الشهر",
      href,
    });
  }
  // اسم المحل رقم: من «تفاوض» وما بعدها فقط (الاستهداف الخاطئ والمراحل الأولى مسموح لها الرقم) — تنبيه بدون منع
  if (nameRequired(d.stage) && !hasNameLetters(d.client_name)) {
    out.push({
      key: `deal-${d.id}-name`, kind: "client_name", entityType: "deal", id: d.id, name: d.client_name, owner: d.assigned_rep_name,
      problem: "الاسم المسجّل رقم",
      action: "افتح الصفقة واكتب اسم المحل بالحروف",
      href,
    });
  }
  // سبب الخسارة: للصفقات الجديدة فقط (القديمة الخاسرة ما نطالب فيها)
  if (isLostStage(d.stage) && rulesApply(d.created_at) && reasonError(d.loss_reason, d.loss_note)) {
    out.push({
      key: `deal-${d.id}-loss`, kind: "loss_reason", entityType: "deal", id: d.id, name: d.client_name, owner: d.assigned_rep_name,
      problem: `«${d.stage}» بدون سبب واضح`,
      action: "افتح الصفقة واختر سبب الخسارة من القائمة",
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

// ─── البند 2: سبب الخسارة/الإلغاء ─────────────────────────────────────────
/** المراحل الخاسرة — النقل إليها يتطلب سبباً من القائمة */
export const LOST_DEAL_STAGES = ["مرفوض مع سبب", "غير مهتم", "كنسل التجربة", "غير متجاوب", "استهداف خاطئ"] as const;
const LOST = new Set<string>(LOST_DEAL_STAGES);
export const isLostStage = (stage: string) => LOST.has(stage);

export const OTHER_REASON = "أخرى";
export const LOSS_REASONS = [
  "السعر مرتفع",
  "لا يحتاج الخدمة حالياً",
  "عنده نظام/منيو آخر",
  "لا يرد",
  "المحل مغلق/لم يفتح بعد",
  "رقم خطأ",
  "يريد ميزة غير موجودة",
  "قرار عند شخص آخر",
  OTHER_REASON,
] as const;

/** تسمية الصفقات الخاسرة القديمة اللي ما لها سبب — تنفصل في التحليل عشان ما تخرّب النسب */
export const NO_REASON_LEGACY = "بدون سبب (قبل التحديث)";
export const NO_REASON = "بدون سبب";

/** رسالة خطأ سبب الخسارة/الإلغاء أو null لو سليم */
export function reasonError(reason?: string | null, note?: string | null): string | null {
  if (!(reason ?? "").trim()) return "اختر سبب الخسارة من القائمة قبل الحفظ.";
  if (reason === OTHER_REASON && !(note ?? "").trim()) return "اخترت «أخرى» — اكتب السبب بالتفصيل قبل الحفظ.";
  return null;
}

/** التسمية المعروضة في التحليل */
export function reasonLabel(reason: string | null | undefined, createdAt?: string | null): string {
  const r = (reason ?? "").trim();
  if (r) return r;
  return rulesApply(createdAt) ? NO_REASON : NO_REASON_LEGACY;
}

// ─── البند 3: اسم المحل + توحيد الجوال ─────────────────────────────────────
/** الاسم لازم يحتوي حرفاً واحداً على الأقل (عربي/إنجليزي) — الأرقام والرموز وحدها مرفوضة */
export const hasNameLetters = (name?: string | null) => /\p{L}/u.test(name ?? "");

export const NAME_RULE_MESSAGE = "من مرحلة «تفاوض» وما بعدها لازم اسم المحل بالحروف — الأرقام وحدها ما تنقبل (رقم الجوال له خانة خاصة). لو ما تعرف الاسم اكتب وصفاً مثل «كافيه - حي النرجس».";

/**
 * اسم المحل إجباري فقط من «تفاوض» وما بعدها (نفس مراحل القيمة والباقة).
 * قبلها (قيد التواصل، عميل جديد…) والمراحل الخاسرة (استهداف خاطئ، غير متجاوب…) يُقبل رقم الجوال كاسم،
 * لأن الاستهداف الخاطئ ما له محل أصلاً.
 */
export const nameRequired = (stage: string) => needsValue(stage);

/**
 * يوحّد صيغة الجوال السعودي إلى 05XXXXXXXX (يشيل +966 / 00966 / 966 / المسافات والشرطات).
 * أي رقم غير سعودي جوال يرجع بأرقامه فقط بدون تغيير الصيغة.
 */
export function normalizePhone(raw?: string | null): string {
  const s = (raw ?? "").trim();
  if (!s) return "";
  let d = s.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("966")) d = d.slice(3);
  if (d.startsWith("5") && d.length === 9) return "0" + d;
  if (d.startsWith("05") && d.length === 10) return d;
  return s.replace(/[\s-]/g, "");
}
