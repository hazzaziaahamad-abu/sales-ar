-- «لم يجدد إلى الآن»: ربط التجديد بالمبيعة التي نُقل إليها.
-- إضافة فقط: عمود فاضي — لا يغيّر أي بيانات موجودة. حذف المبيعة يرجّع العميل للقائمة.
alter table public.renewals
  add column if not exists sales_deal_id uuid references public.deals(id) on delete set null;

create index if not exists renewals_sales_deal_id_idx
  on public.renewals (sales_deal_id) where sales_deal_id is not null;

notify pgrst, 'reload schema';
