-- «لم يجدد إلى الآن»: مراجعة العميل قبل إعادة استهدافه + نتيجة التحليل الذكي.
-- إضافة فقط: أعمدة فاضية — لا تغيّر أي بيانات موجودة.
--   retarget_verified_at/by: متى ومن تحقق أن العميل جاهز لإعادة الاستهداف (null = قيد المراجعة).
--   retarget_ai: { verdict: ready|check|avoid, reason, next_step, analyzed_at }
alter table public.renewals
  add column if not exists retarget_verified_at timestamptz,
  add column if not exists retarget_verified_by text,
  add column if not exists retarget_ai jsonb;

notify pgrst, 'reload schema';
