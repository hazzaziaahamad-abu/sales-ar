-- ─────────────────────────────────────────────────────────────────────────────
-- «مكتب الإنجاز» — المراجعات الدورية 🔁: مهام دائمة تحتاج مراجعة كل فترة
-- (صلاحية الدومينات، رصيد الرسائل النصية، شهادة https لدومين…).
-- every_days: كل كم يوم تُراجع. last_checked_at: آخر مراجعة (null = ما رُوجعت أبداً = مستحقة الحين).
-- last_note: ملاحظة آخر مراجعة (مثلاً: الرصيد ١٢٠٠ رسالة).
-- إضافات فقط.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.manager_checks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null,
  title text not null,
  every_days integer not null default 7 check (every_days between 1 and 365),
  link text not null default '',
  last_checked_at timestamptz,
  last_note text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists manager_checks_owner_idx on public.manager_checks (org_id, user_id, sort_order);
alter table public.manager_checks enable row level security;
