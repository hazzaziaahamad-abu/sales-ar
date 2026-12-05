-- ─────────────────────────────────────────────────────────────────────────────
-- «مكتب الإنجاز» 🎯: قائمة مهام شخصية للسوبر أدمن — تُسحب من الشريط الجانبي لمنطقة
-- التركيز في المنتصف وتبدأ جلسة تركيز بمؤقت.
-- minutes_spent: مجموع دقائق التركيز الفعلية على المهمة (تتراكم مع كل جلسة).
-- إضافات فقط — بدون تعديل أي بيانات قائمة.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.manager_tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null,
  title text not null,
  notes text not null default '',
  kind text not null default 'shallow' check (kind in ('deep', 'shallow')),
  minutes_spent integer not null default 0,
  done_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists manager_tasks_owner_idx on public.manager_tasks (org_id, user_id, sort_order);
alter table public.manager_tasks enable row level security;
