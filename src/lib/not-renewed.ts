// «لم يجدد إلى الآن»: من حلّ موعد تجديده خلال آخر 12 شهراً وما جدّد — عدا من أغلق النشاط.
import type { Renewal } from "@/types";

export const NOT_RENEWED_MONTHS = 12;
export const CLOSED_BUSINESS_REASON = "اغلاق المحل";

/** نفس اليوم قبل عدد من الأشهر (YYYY-MM-DD) — آخر الشهر يُقصّ لآخر يوم موجود */
export function monthsBefore(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** الجوال وحده لا يكفي: بعض الأرقام لها أكثر من مطعم */
function customerKey(r: Renewal): string {
  const name = r.customer_name.toLowerCase().replace(/\s+/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
  return `${(r.customer_phone || "").replace(/\D/g, "").slice(-9)}|${name}`;
}

/** سجل واحد لكل عميل (الأحدث موعداً): إذا آخر سجل مكتمل أو موعده قادم فالعميل مجدّد. */
export function notRenewedYet(renewals: Renewal[], today: string): Renewal[] {
  const latest = new Map<string, Renewal>();
  for (const r of renewals) {
    const key = customerKey(r);
    const prev = latest.get(key);
    if (!prev || r.renewal_date > prev.renewal_date || (r.renewal_date === prev.renewal_date && r.created_at > prev.created_at)) {
      latest.set(key, r);
    }
  }
  const from = monthsBefore(today, NOT_RENEWED_MONTHS);
  return [...latest.values()]
    .filter((r) =>
      r.renewal_date >= from && r.renewal_date < today &&
      r.status !== "مكتمل" &&
      !(r.status === "ملغي بسبب" && r.cancel_reason === CLOSED_BUSINESS_REASON) &&
      !r.sales_deal_id)
    .sort((a, b) => b.renewal_date.localeCompare(a.renewal_date));
}
