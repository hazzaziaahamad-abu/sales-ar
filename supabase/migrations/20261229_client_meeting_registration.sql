-- صفحة لكل عميل: قبل ما يبدأ الحوار يكتب اسم المحل ورقم الجوال، وتنفتح له تذكرة «طلب عميل».
-- source: rep = رابط من موظف على صفقة · self = العميل سجّل بنفسه من الرابط العام (/offer/start).
-- إضافات فقط.
alter table public.client_meetings
  add column if not exists source text not null default 'rep' check (source in ('rep', 'self')),
  add column if not exists registered_at timestamptz,
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists ticket_id uuid references public.work_tickets(id) on delete set null;
create index if not exists client_meetings_contact_phone_idx on public.client_meetings (contact_phone) where contact_phone is not null;
