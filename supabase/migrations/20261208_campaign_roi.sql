-- «عائد الحملات»: قناة الحملة لكل صفقة إعلانية + مصروف الإعلانات الشهري لكل قناة.
-- إضافات فقط — أعمدة فارغة وجدول جديد؛ لا تتغير أي بيانات قائمة.

-- قناة الحملة: ميتا / واتي / قوقل — إلزامية في النموذج لمصدر «حملة اعلانية»
alter table public.deals add column if not exists campaign_channel text
  check (campaign_channel is null or campaign_channel in ('ميتا', 'واتي', 'قوقل'));
-- اسم الحملة (اختياري) — مثل «عرض رمضان» أو اسم الإعلان في مدير الإعلانات
alter table public.deals add column if not exists campaign_name text;
create index if not exists idx_deals_campaign_channel on public.deals (org_id, campaign_month, campaign_channel)
  where campaign_channel is not null;

-- المصروف الفعلي على الإعلانات لكل شهر حملة وقناة (يدخله المدير)
create table if not exists public.ad_spend (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),  -- YYYY-MM
  channel text not null check (channel in ('ميتا', 'واتي', 'قوقل')),
  amount numeric not null default 0 check (amount >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, month, channel)
);
alter table public.ad_spend enable row level security;
drop policy if exists ad_spend_all on public.ad_spend;
create policy ad_spend_all on public.ad_spend for all to authenticated using (true) with check (true);
drop policy if exists cc_readonly_no_insert on public.ad_spend;
create policy cc_readonly_no_insert on public.ad_spend as restrictive for insert to authenticated with check (not cc_is_read_only());
drop policy if exists cc_readonly_no_update on public.ad_spend;
create policy cc_readonly_no_update on public.ad_spend as restrictive for update to authenticated using (not cc_is_read_only()) with check (not cc_is_read_only());
drop policy if exists cc_readonly_no_delete on public.ad_spend;
create policy cc_readonly_no_delete on public.ad_spend as restrictive for delete to authenticated using (not cc_is_read_only());
