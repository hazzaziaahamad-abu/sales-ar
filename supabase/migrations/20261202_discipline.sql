-- ─────────────────────────────────────────────────────────────────────────────
-- «صحتي وانضباطي» — المرحلة ٢ (الانضباط: افعلها الآن).
-- نفس الحماية: RLS is_owner() and user_id = auth.uid().
-- ─────────────────────────────────────────────────────────────────────────────

-- مهام شخصية (مستقلة عن مهام الفريق). parent_id = قطعة من مهمة مقطّعة («قطع البيتزا»).
create table if not exists public.personal_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 300),
  quick boolean not null default false,                 -- قاعدة الدقيقتين
  parent_id uuid references public.personal_tasks(id) on delete cascade,
  planned_for date,                                     -- اليوم المخطط (null = بدون تاريخ)
  done_at timestamptz,
  postpone_count smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists personal_tasks_open_idx on public.personal_tasks (user_id, planned_for) where done_at is null;
create index if not exists personal_tasks_done_idx on public.personal_tasks (user_id, done_at) where done_at is not null;

-- أهم ٣ لليوم (الأولى = الأصعب). «منجزة» تُشتق من personal_tasks.done_at.
create table if not exists public.daily_priorities (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  rank smallint not null check (rank between 1 and 3),
  task_id uuid not null references public.personal_tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, date, rank),
  unique (user_id, date, task_id)
);

-- جلسات «ابدأ الحين»
create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.personal_tasks(id) on delete set null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  planned_minutes smallint not null check (planned_minutes between 1 and 240),
  actual_minutes smallint check (actual_minutes >= 0),
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists focus_sessions_user_started_idx on public.focus_sessions (user_id, started_at desc);

-- سجل التأجيل
create table if not exists public.procrastination_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references public.personal_tasks(id) on delete cascade,
  reason text not null check (reason in ('big','vague','boring','anxious','not_now')),
  postponed_at timestamptz not null default now(),
  postponed_to date,                                    -- null = ما تأجلت (انقطعت بدلاً من ذلك)
  split_into jsonb,                                     -- عناوين القطع لو انقطعت
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists procrastination_log_user_idx on public.procrastination_log (user_id, postponed_at desc);

-- المراجعة المسائية
create table if not exists public.daily_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  done_text text,
  postponed_text text,
  why text,
  tomorrow_top text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

do $$
declare t text;
begin
  foreach t in array array['personal_tasks','daily_priorities','focus_sessions','procrastination_log','daily_reviews'] loop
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
