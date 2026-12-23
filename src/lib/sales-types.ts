// أقسام المبيعات: المكتب، الدعم، ومبيعات Q — المصدر الوحيد للأسماء والصفحات.
import { isSupportSalesMerged } from "@/lib/sales-merge";

export type SalesType = "office" | "support" | "q";
export const SALES_TYPES: SalesType[] = ["office", "support", "q"];

export const SALES_TYPE_LABEL: Record<SalesType, string> = { office: "مبيعات المكتب", support: "مبيعات الدعم", q: "مبيعات Q" };
export const SALES_TYPE_SHORT: Record<SalesType, string> = { office: "مكتب", support: "دعم", q: "Q" };
export const SALES_TYPE_PAGE: Record<SalesType, string> = { office: "/sales", support: "/support-sales", q: "/q-sales" };
/** بادئة كود العميل (S-0001 / D-0001 / Q-0001) */
export const SALES_TYPE_PREFIX: Record<SalesType, "S" | "D" | "Q"> = { office: "S", support: "D", q: "Q" };

/** القيمة من قاعدة البيانات ← قسم معروف (الفاضي أو غير المعروف = المكتب). */
export function toSalesType(raw: unknown): SalesType {
  return raw === "support" || raw === "q" ? raw : "office";
}

/** «مبيعات Q» موجودة في قائمة الطلبات فقط — نحجز أقسامها مدموجة في «المبيعات». */
export function hasQSales(orgId?: string | null): boolean {
  return !!orgId && !isSupportSalesMerged(orgId);
}

/** صفحة الصفقة حسب قسمها، مع مراعاة دمج الأقسام في نحجز. */
export function salesPagePath(raw: unknown, orgId?: string | null): string {
  return isSupportSalesMerged(orgId) ? "/sales" : SALES_TYPE_PAGE[toSalesType(raw)];
}
