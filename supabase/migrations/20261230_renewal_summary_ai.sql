-- ملخص التجديدات في السكرتير التنفيذي: التقرير الذكي لكل عميل.
-- إضافة فقط: عمود فاضي — لا يغيّر أي بيانات موجودة.
--   summary_ai: { outlook, summary, obstacle, next_step, status, analyzed_at }
alter table public.renewals
  add column if not exists summary_ai jsonb;

notify pgrst, 'reload schema';
