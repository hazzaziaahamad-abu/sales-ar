-- ─────────────────────────────────────────────────────────────────────────────
-- «صحتي وانضباطي» — المرحلة ٣: وكيل «المدرب».
-- coach_messages: صف لكل (رسالة × قناة). الكتابة من الخادم فقط (service role عبر /api/cron/coach)،
-- والمالك يقرأ ويعلّم «مقروءة» (read_at) فقط.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,                         -- morning / walk_soon / wind_down / weigh_in / weekly_review / walk_missing / postpone_twice:<id> / late_night / test
  day date not null,                          -- اليوم اللي تخصه الرسالة (منع التكرار)
  channel text not null check (channel in ('in_app', 'whatsapp')),
  type text not null check (type in ('scheduled', 'behavior', 'test', 'urgent')),
  title text not null,
  content text not null,
  url text,
  urgent boolean not null default false,      -- يتجاوز أوقات الصمت
  due_at timestamptz not null default now(),
  deferred_until timestamptz,                 -- لو انولدت وقت صمت
  expires_at timestamptz,                     -- بعدها ما تنرسل (تصير skipped)
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  delivered boolean not null default false,
  sent_at timestamptz,
  error text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, kind, day, channel)
);
create index if not exists coach_messages_pending_idx on public.coach_messages (status, deferred_until) where status = 'pending';
create index if not exists coach_messages_user_sent_idx on public.coach_messages (user_id, sent_at desc);

drop trigger if exists coach_messages_touch on public.coach_messages;
create trigger coach_messages_touch before update on public.coach_messages for each row execute function public.hd_touch_updated_at();

alter table public.coach_messages enable row level security;
drop policy if exists owner_read on public.coach_messages;
create policy owner_read on public.coach_messages for select to authenticated
  using (public.is_owner() and user_id = auth.uid());
drop policy if exists owner_mark_read on public.coach_messages;
create policy owner_mark_read on public.coach_messages for update to authenticated
  using (public.is_owner() and user_id = auth.uid())
  with check (public.is_owner() and user_id = auth.uid());
revoke all on public.coach_messages from anon;
-- المالك يعدّل read_at فقط
revoke update on public.coach_messages from authenticated;
grant update (read_at) on public.coach_messages to authenticated;

-- المؤقت: كل دقيقة (نفس نمط focus-push)
do $$ begin
  perform cron.unschedule('coach');
exception when others then null; end $$;
select cron.schedule('coach', '* * * * *', $cron$
  select net.http_post(
    url     := 'https://sales-ar-seven.vercel.app/api/cron/coach',
    headers := jsonb_build_object('Content-Type', 'application/json',
                 'x-push-secret', (select cron_secret from public.push_config where id = 1)),
    body    := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
$cron$);
