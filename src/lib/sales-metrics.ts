// البند 9: حساب «المبيعات» الموحّد — كل الصفحات تستخدم نفس القاعدة:
//   • الصفقة تنحسب مبيعاً إذا كانت «مكتملة» ولها تاريخ دفع (close_date)، وتدخل في شهر/يوم الدفع.
//   • الصفقة المكتملة بدون تاريخ دفع لا تنحسب — تظهر في فلتر «مكتملة بدون تاريخ دفع» لتصحيحها.
//   • التجديد ينحسب إذا كان «مكتمل» وله payment_date، ويدخل في يوم الدفع.
// كل التواريخ بتوقيت الرياض (YYYY-MM-DD).
import { saudiDateStr } from "@/lib/utils/format";

export const SALE_STAGE = "مكتملة";
export const RENEWAL_DONE = "مكتمل";

const dayOf = (iso?: string | null): string | null => {
  if (!iso) return null;
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : saudiDateStr(t);
};

/** يوم الدفع للصفقة المحسوبة مبيعاً، وإلا null */
export function dealPaymentDay(d: { stage: string; close_date?: string | null }): string | null {
  return d.stage === SALE_STAGE ? dayOf(d.close_date) : null;
}

/** يوم الدفع للتجديد المحصّل، وإلا null */
export function renewalPaymentDay(r: { status: string; payment_date?: string | null }): string | null {
  return r.status === RENEWAL_DONE ? dayOf(r.payment_date) : null;
}

/** صفقة مكتملة بدون تاريخ دفع — لا تنحسب في المبيعات */
export const isCompletedWithoutPaymentDate = (d: { stage: string; close_date?: string | null }) =>
  d.stage === SALE_STAGE && !d.close_date;

/** حدود شهر الرياض [أول يوم، آخر يوم] لتاريخ YYYY-MM-DD */
export function monthBounds(ymd: string): [string, string] {
  const [y, m] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return [`${y}-${mm}-01`, `${y}-${mm}-${String(last).padStart(2, "0")}`];
}

const firstName = (n?: string | null) => (n ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * مجموع المبيعات (صفقات) في الفترة [from, to] شاملة.
 * rep: اسم الموظف — يطابق الاسم الكامل أو الاسم الأول (مثل لوحة «الفريق اليوم»).
 */
export function salesInRange<T extends { stage: string; close_date?: string | null; deal_value: number; assigned_rep_name?: string | null }>(
  deals: T[], from: string, to: string, rep?: string | null, valueOf: (d: T) => number = (d) => Number(d.deal_value) || 0,
): { count: number; value: number; deals: T[] } {
  const list = deals.filter((d) => {
    const day = dealPaymentDay(d);
    if (!day || day < from || day > to) return false;
    if (rep && d.assigned_rep_name?.trim() !== rep.trim() && firstName(d.assigned_rep_name) !== firstName(rep)) return false;
    return true;
  });
  return { count: list.length, value: list.reduce((s, d) => s + valueOf(d), 0), deals: list };
}

/** مجموع التجديدات المحصّلة في الفترة [from, to] شاملة */
export function renewalsInRange<T extends { status: string; payment_date?: string | null; plan_price: number; assigned_rep?: string | null }>(
  renewals: T[], from: string, to: string, rep?: string | null,
): { count: number; value: number; renewals: T[] } {
  const list = renewals.filter((r) => {
    const day = renewalPaymentDay(r);
    if (!day || day < from || day > to) return false;
    if (rep && r.assigned_rep?.trim() !== rep.trim() && firstName(r.assigned_rep) !== firstName(rep)) return false;
    return true;
  });
  return { count: list.length, value: list.reduce((s, r) => s + (Number(r.plan_price) || 0), 0), renewals: list };
}

/** حدود الاستعلام بتوقيت الرياض لنطاق أيام [from, to] — [بداية from، بداية اليوم التالي لـ to) */
export const rangeIso = (from: string, to: string): [string, string] => [
  new Date(`${from}T00:00:00+03:00`).toISOString(),
  new Date(new Date(`${to}T00:00:00+03:00`).getTime() + 86400000).toISOString(),
];
