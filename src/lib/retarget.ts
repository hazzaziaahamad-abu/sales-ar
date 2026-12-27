// التحليل الذكي لعملاء «لم يجدد إلى الآن»: هل العميل مناسب لإعادة الاستهداف؟
export const RETARGET_VERDICTS = ["ready", "check", "avoid"] as const;
export type RetargetVerdict = (typeof RETARGET_VERDICTS)[number];

export interface RetargetAnalysis {
  verdict: RetargetVerdict;
  reason: string;
  next_step: string;
  analyzed_at: string;
}

export const RETARGET_VERDICT_LABEL: Record<RetargetVerdict, string> = {
  ready: "مناسب للاستهداف",
  check: "يحتاج تحقق",
  avoid: "غير مناسب",
};

/** حد العملاء في كل طلب تحليل (يضمن انتهاء الطلب قبل مهلة السيرفر) */
export const RETARGET_ANALYZE_BATCH = 10;
