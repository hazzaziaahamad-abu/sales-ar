"use client";

// البند 4: أهداف مؤشرات المبيعات والتجديدات — قابلة للتعديل من «مركز مهام اليوم ← الأهداف»
// بدل ما تكون ثابتة في الكود. تُحفظ في sales_guide_settings (مفتاح/قيمة) لكل منظمة.
import { useEffect, useState } from "react";
import { getEditableContent, saveEditableContent } from "@/lib/supabase/db";
import { KPI_TARGETS } from "@/lib/utils/constants";

export interface SalesKpiTargets {
  /** متوسط دورة البيع (يوم) — الأقل أفضل */
  avg_cycle_days: number;
  /** قيمة الأنبوب (ر.س) — الصفقات المفتوحة */
  pipeline_value: number;
  /** متوسط قيمة المبيع (ر.س) — الصفقات المكتملة */
  avg_deal_value: number;
  /** معدل التجديد (%) */
  renewal_rate: number;
  /** معدل الإلغاء (%) — الأقل أفضل */
  churn_max: number;
}

export const SALES_KPI_TARGETS_KEY = "sales_kpi_targets";
export const SALES_KPI_TARGETS_EVENT = "sales-kpi-targets-updated";

/** القيم الافتراضية = اللي كانت ثابتة في الكود (لين يعدّلها المدير) */
export const DEFAULT_SALES_KPI_TARGETS: SalesKpiTargets = {
  avg_cycle_days: KPI_TARGETS.avg_cycle_days,
  pipeline_value: KPI_TARGETS.pipeline_value,
  avg_deal_value: KPI_TARGETS.avg_deal_value,
  renewal_rate: KPI_TARGETS.renewal_rate,
  churn_max: KPI_TARGETS.churn_max,
};

export const SALES_KPI_FIELDS: { key: keyof SalesKpiTargets; label: string; unit: string; hint: string }[] = [
  { key: "avg_cycle_days", label: "متوسط دورة البيع", unit: "يوم", hint: "الأقل أفضل — من إضافة الصفقة لين الدفع" },
  { key: "pipeline_value", label: "قيمة الأنبوب", unit: "ر.س", hint: "مجموع قيمة الصفقات المفتوحة" },
  { key: "avg_deal_value", label: "متوسط قيمة المبيع", unit: "ر.س", hint: "متوسط قيمة الصفقات المكتملة" },
  { key: "renewal_rate", label: "معدل التجديد", unit: "%", hint: "نسبة التجديدات المكتملة" },
  { key: "churn_max", label: "معدل الإلغاء (الحد الأعلى)", unit: "%", hint: "الأقل أفضل" },
];

function sanitize(v: Partial<SalesKpiTargets> | null | undefined): SalesKpiTargets {
  const out = { ...DEFAULT_SALES_KPI_TARGETS };
  for (const f of SALES_KPI_FIELDS) {
    const n = Number(v?.[f.key]);
    if (Number.isFinite(n) && n > 0) out[f.key] = n;
  }
  return out;
}

export async function loadSalesKpiTargets(): Promise<SalesKpiTargets> {
  try {
    return sanitize(await getEditableContent<Partial<SalesKpiTargets>>(SALES_KPI_TARGETS_KEY));
  } catch {
    return { ...DEFAULT_SALES_KPI_TARGETS };
  }
}

export async function saveSalesKpiTargets(t: SalesKpiTargets): Promise<void> {
  await saveEditableContent(SALES_KPI_TARGETS_KEY, sanitize(t));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SALES_KPI_TARGETS_EVENT));
}

/** يقرأ الأهداف ويتحدّث فوراً لو انحفظت من نفس المتصفح */
export function useSalesKpiTargets(orgId?: string | null): SalesKpiTargets {
  const [t, setT] = useState<SalesKpiTargets>(DEFAULT_SALES_KPI_TARGETS);
  useEffect(() => {
    let alive = true;
    const load = () => loadSalesKpiTargets().then((v) => { if (alive) setT(v); });
    load();
    window.addEventListener(SALES_KPI_TARGETS_EVENT, load);
    window.addEventListener("focus", load);
    return () => { alive = false; window.removeEventListener(SALES_KPI_TARGETS_EVENT, load); window.removeEventListener("focus", load); };
  }, [orgId]);
  return t;
}
