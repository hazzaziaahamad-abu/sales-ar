-- ─────────────────────────────────────────────────────────────────────────────
-- محادثة العميل مع المساعد الذكي داخل «خطة اجتماع العميل» (/offer/meeting?m=<token>):
-- صف واحد لكل رابط، فيه المحادثة وما فهمناه من العميل وطلبه المؤكد.
-- التأكيد «طلب للمراجعة» فقط — ما يغيّر مرحلة الصفقة ولا أرقام المبيعات.
-- الكتابة والقراءة عبر مفتاح الخدمة من مسارات API فقط. إضافات فقط.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.client_meeting_chats (
  meeting_id uuid primary key references public.client_meetings(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb,
  insights jsonb not null default '{}'::jsonb,   -- النشاط، الفروع، الاحتياجات، الاعتراضات
  turns integer not null default 0,              -- عدد رسائل العميل (حد أعلى + منع التعارض)
  kind text not null default 'new' check (kind in ('new', 'upgrade')),
  current_plan text,
  order_tier text,
  order_price numeric,                           -- السعر المعتمد وقت التأكيد (من النظام)
  order_period text,
  confirmed_at timestamptz,
  human_requested_at timestamptz,                -- ضغط «كلّم موظف»
  handled_at timestamptz,                        -- الموظف راجع الطلب
  handled_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_meeting_chats_org_idx on public.client_meeting_chats (org_id, updated_at desc);
alter table public.client_meeting_chats enable row level security;
