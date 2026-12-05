-- «مكتب الإنجاز»: مدة الجلسة المختارة لكل مهمة (٥/١٥/٢٥/٤٥/٩٠ د) — النوع يُشتق منها (٤٥ د فأكثر = عميقة).
-- إضافة فقط.
alter table public.manager_tasks
  add column if not exists planned_minutes integer not null default 15
  check (planned_minutes between 5 and 240);
update public.manager_tasks set planned_minutes = 90 where kind = 'deep' and planned_minutes = 15;
