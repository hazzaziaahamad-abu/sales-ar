-- ─────────────────────────────────────────────────────────────────────────────
-- «صحتي وانضباطي» — المرحلة ١ (الصحة).
-- قسم شخصي للمالك فقط (is_super_admin). كل الجداول محمية بـ RLS:
--   is_owner() and user_id = auth.uid()
-- الأوقات كلها بتوقيت الرياض (time بدون منطقة = ساعة الحائط في الرياض).
-- ─────────────────────────────────────────────────────────────────────────────

-- المالك = سوبر أدمن نشط
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.is_super_admin and coalesce(p.is_active, true)
       from public.user_profiles p where p.id = auth.uid()),
    false);
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

create or replace function public.hd_touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ── الأهداف والإعدادات (صف واحد للمالك) ──
create table if not exists public.health_goals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  start_weight numeric(5,1) not null default 100,
  target_weight numeric(5,1) not null default 85,
  milestones jsonb not null default '[95, 90, 85]'::jsonb,
  celebrated_milestones jsonb not null default '[]'::jsonb,   -- مراحل انعرض احتفالها
  start_date date not null default '2026-12-01',
  exercise text not null default 'مشي',
  sleep_current time not null default '00:00',
  sleep_target time not null default '22:00',
  wake_time time not null default '05:45',
  water_goal smallint not null default 8 check (water_goal between 1 and 30),
  last_meal_time time not null default '20:00',
  focus_minutes smallint not null default 25 check (focus_minutes between 5 and 180),
  whatsapp_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── الجدول اليومي (قابل للتعديل من الواجهة) ──
create table if not exists public.schedule_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),   -- 0=الأحد … 6=السبت
  start_time time not null,
  end_time time,                                                -- null = حدث نقطي (خطة اليوم / نوم)
  type text not null check (type in ('planning','job','health','work','family','review','sleep','other')),
  title text not null,
  protected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists schedule_blocks_user_day_idx on public.schedule_blocks (user_id, weekday, start_time);

-- ── الممارسات اليومية ──
create table if not exists public.daily_habits (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  walk_minutes smallint not null default 0 check (walk_minutes >= 0),
  steps integer not null default 0 check (steps >= 0),
  water_cups smallint not null default 0 check (water_cups >= 0),
  meals_ok boolean not null default false,
  family_done boolean not null default false,
  slept_on_time boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

-- ── القياس الأسبوعي ──
create table if not exists public.body_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  weight numeric(5,1) not null check (weight between 30 and 300),
  waist numeric(5,1) check (waist is null or waist between 30 and 250),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);

-- ── updated_at + RLS ──
do $$
declare t text;
begin
  foreach t in array array['health_goals','schedule_blocks','daily_habits','body_logs'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.hd_touch_updated_at()', t || '_touch', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format(
      'create policy owner_all on public.%I for all to authenticated
         using (public.is_owner() and user_id = auth.uid())
         with check (public.is_owner() and user_id = auth.uid())', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- ── البذرة: الأهداف + الجدولين للمالك ──
insert into public.health_goals (user_id)
select id from public.user_profiles where is_super_admin = true
on conflict (user_id) do nothing;

insert into public.schedule_blocks (user_id, weekday, start_time, end_time, type, title, protected)
select p.id, d.wd, b.st::time, b.et::time, b.ty, b.ti, b.pr
from public.user_profiles p
cross join (values (0),(3),(4),(5),(6)) as d(wd)
cross join (values
  ('05:45', null,    'planning', 'خطة اليوم', false),
  ('07:00', '15:30', 'job',      'الدوام', false),
  ('16:00', '16:45', 'health',   'مشي', false),
  ('16:45', '17:30', 'work',     'شغل MENU', false),
  ('17:30', '18:30', 'family',   'وقت الأسرة', true),
  ('18:30', '21:30', 'work',     'شغل MENU — بلوكات تركيز', false),
  ('21:30', '22:00', 'review',   'تسليم للفريق + مراجعة مسائية + تهدئة', false),
  ('22:00', null,    'sleep',    'نوم', false)
) as b(st, et, ty, ti, pr)
where p.is_super_admin = true
  and not exists (select 1 from public.schedule_blocks s where s.user_id = p.id);

insert into public.schedule_blocks (user_id, weekday, start_time, end_time, type, title, protected)
select p.id, d.wd, b.st::time, b.et::time, b.ty, b.ti, b.pr
from public.user_profiles p
cross join (values (1),(2)) as d(wd)
cross join (values
  ('05:45', null,    'planning', 'خطة اليوم', false),
  ('07:00', '15:30', 'job',      'الدوام', false),
  ('16:00', '16:45', 'health',   'مشي', false),
  ('16:45', '17:30', 'work',     'شغل MENU', false),
  ('17:30', '20:30', 'family',   'وقت الأسرة', true),
  ('20:30', '21:30', 'work',     'أهم مهمة واحدة فقط', false),
  ('21:30', '22:00', 'review',   'مراجعة + تهدئة', false),
  ('22:00', null,    'sleep',    'نوم', false)
) as b(st, et, ty, ti, pr)
where p.is_super_admin = true
  and not exists (select 1 from public.schedule_blocks s where s.user_id = p.id and s.weekday in (1, 2));
