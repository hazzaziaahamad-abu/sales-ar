// نسخ عملاء قائمة الطلبات إلى نحجز على دفعات لاستهدافهم بنظام HR — القواعد المشتركة بين الواجهة والسيرفر.
import { LOST_STAGES, phoneKey } from "@/lib/client-meetings";
import { CLOSED_BUSINESS_REASON } from "@/lib/not-renewed";

export const MENU_ORG_ID = "00000000-0000-0000-0000-000000000001";

export const HR_GROUPS = ["customers", "open", "lost"] as const;
export type HrGroup = (typeof HR_GROUPS)[number];
export const HR_GROUP_LABEL: Record<HrGroup, string> = {
  customers: "عملاء اشتركوا",
  open: "قيد المتابعة",
  lost: "ما اشتركوا",
};

export const HR_BATCH_DEFAULT = 100;
export const HR_BATCH_MAX = 200;

const HR_CATEGORY = "نظام HR - دفعة ";
export const hrCategory = (batch: number) => `${HR_CATEGORY}${batch}`;

/** رقم دفعة HR من تصنيف المبيعة، أو 0 لو ليست منها. */
export function hrBatchOf(category?: string | null): number {
  return category?.startsWith(HR_CATEGORY) ? parseInt(category.slice(HR_CATEGORY.length), 10) || 0 : 0;
}

/** رقم الدفعة التالية حسب تصنيفات مبيعات نحجز الحالية. */
export function nextHrBatch(categories: (string | null)[]): number {
  return 1 + categories.reduce((max, c) => Math.max(max, hrBatchOf(c)), 0);
}

export interface HrSourceDeal {
  client_name: string;
  client_phone: string | null;
  client_code: string | null;
  stage: string;
  plan: string | null;
  loss_reason: string | null;
  deal_date: string | null;
}

/** أرقام ما تنفع للاستهداف أصلاً: رقم خطأ، استهداف خاطئ، أو محل مغلق. */
function isUnusable(d: HrSourceDeal): boolean {
  return d.stage === "استهداف خاطئ" || d.loss_reason === "رقم خطأ" || !!d.loss_reason?.startsWith("المحل مغلق");
}

/**
 * عميل واحد لكل رقم جوال، الأحدث أولاً، مقسّمين حسب حالتهم في قائمة الطلبات.
 * من اشترك مرة يُحسب «اشترك» حتى لو له مبيعة أخرى مرفوضة.
 */
export function groupHrCandidates(
  deals: HrSourceDeal[],
  skipPhones: Set<string>,
): Record<HrGroup, (HrSourceDeal & { key: string })[]> {
  const rank = (d: HrSourceDeal) => (d.stage === "مكتملة" ? 0 : LOST_STAGES.includes(d.stage) ? 2 : 1);
  const best = new Map<string, HrSourceDeal>();
  const unusable = new Set<string>();
  const sorted = [...deals].sort((a, b) => (b.deal_date ?? "").localeCompare(a.deal_date ?? ""));
  for (const d of sorted) {
    const key = phoneKey(d.client_phone);
    if (!key || skipPhones.has(key)) continue;
    if (isUnusable(d)) { unusable.add(key); continue; }
    const current = best.get(key);
    if (!current || rank(d) < rank(current)) best.set(key, d);
  }
  const out: Record<HrGroup, (HrSourceDeal & { key: string })[]> = { customers: [], open: [], lost: [] };
  for (const [key, d] of best) {
    const r = rank(d);
    if (r !== 0 && unusable.has(key)) continue;
    out[HR_GROUPS[r]].push({ ...d, key });
  }
  for (const g of HR_GROUPS) out[g].sort((a, b) => (b.deal_date ?? "").localeCompare(a.deal_date ?? ""));
  return out;
}

/** جوالات المحلات التي أغلقت حسب سجل التجديدات. */
export function closedPhones(rows: { customer_phone: string | null; cancel_reason: string | null }[]): string[] {
  return rows.filter((r) => r.cancel_reason === CLOSED_BUSINESS_REASON).map((r) => phoneKey(r.customer_phone)).filter(Boolean);
}
