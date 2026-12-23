-- «مبيعات Q»: قسم مبيعات ثالث في قائمة الطلبات (deals.sales_type = 'q').
-- إضافة فقط: نوسّع القيم المسموحة — لا يغيّر أي بيانات موجودة.

alter table public.renewals drop constraint if exists renewals_sales_type_check;
alter table public.renewals add constraint renewals_sales_type_check
  check (sales_type in ('office', 'support', 'q'));

alter table public.dept_targets drop constraint if exists dept_targets_department_check;
alter table public.dept_targets add constraint dept_targets_department_check
  check (department in ('office', 'support', 'q', 'renewals'));

alter table public.verification_requests drop constraint if exists verification_requests_scope_check;
alter table public.verification_requests add constraint verification_requests_scope_check
  check (scope in ('support', 'office', 'q', 'all', 'renewals'));

-- متابعة العناصر الساكتة: صفقات Q لها تصنيفها (نفس الدالة السابقة + حالة q)
create or replace function public.followup_items(p_source text default null, p_id uuid default null)
returns table (
  source text, category text, id uuid, org_id uuid, item_number integer, title text,
  assignee text, assignee_id uuid, last_activity timestamptz
)
language sql stable
set search_path = public
as $$
  select 'support', 'ticket', t.id, t.org_id, t.ticket_number, coalesce(nullif(t.client_name, ''), t.issue, ''),
         trim(t.assigned_agent_name), null::uuid,
         greatest(t.created_at, t.updated_at, t.reopened_at,
           (select max(n.created_at) from follow_up_notes n where n.entity_type = 'ticket' and n.entity_id = t.id))
  from tickets t
  where (p_source is null or p_source = 'support') and (p_id is null or t.id = p_id)
    and t.status not in ('محلول', 'مغلق') and coalesce(trim(t.assigned_agent_name), '') <> ''
  union all
  select 'work', 'work', w.id, w.org_id, w.ticket_number, coalesce(w.title, ''),
         trim(w.assigned_to_name), w.assigned_to,
         greatest(w.created_at, w.updated_at,
           (select max(e.created_at) from work_ticket_events e where e.ticket_id = w.id))
  from work_tickets w
  where (p_source is null or p_source = 'work') and (p_id is null or w.id = p_id)
    and w.status in ('open', 'in_progress') and coalesce(trim(w.assigned_to_name), '') <> ''
  union all
  select 'deal', case d.sales_type when 'support' then 'support_sales' when 'q' then 'q_sales' else 'office_sales' end,
         d.id, d.org_id, null::integer, coalesce(d.client_name, ''),
         trim(d.assigned_rep_name), null::uuid,
         greatest(d.created_at, d.updated_at, d.last_contact::timestamptz,
           (select max(n.created_at) from follow_up_notes n where n.entity_type = 'deal' and n.entity_id = d.id))
  from deals d
  where (p_source is null or p_source = 'deal') and (p_id is null or d.id = p_id)
    and d.stage not in ('مكتملة', 'مرفوض مع سبب', 'استهداف خاطئ', 'كنسل التجربة', 'غير مهتم')
    and (d.callback_date is null or d.callback_date <= now())   -- له موعد اتصال قادم ← ما نستعجله
    and coalesce(trim(d.assigned_rep_name), '') <> ''
  union all
  select 'renewal', 'renewal', r.id, r.org_id, null::integer, coalesce(r.customer_name, ''),
         trim(r.assigned_rep), null::uuid,
         greatest(r.created_at, r.updated_at,
           (select max(n.created_at) from follow_up_notes n where n.entity_type = 'renewal' and n.entity_id = r.id))
  from renewals r
  where (p_source is null or p_source = 'renewal') and (p_id is null or r.id = p_id)
    and r.status not in ('مكتمل', 'ملغي بسبب', 'إيقاف مؤقت', 'مؤجل مؤقتاً')
    and (r.renewal_date is null or r.renewal_date <= current_date + 7)   -- تجديد بعيد ← مو وقته
    and coalesce(trim(r.assigned_rep), '') <> ''
$$;
