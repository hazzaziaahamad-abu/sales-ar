-- «صحتي وانضباطي»: الجمعة يوم الأسرة (إجازة — مشي + أكل صحي)، والسبت يوم البزنس.
-- يستبدل بلوكات الجمعة والسبت للمالك (نفس defaults.ts: FAMILY_SCHEDULE / BUSINESS_SCHEDULE).

delete from public.schedule_blocks s
using public.user_profiles p
where s.user_id = p.id and p.is_super_admin = true and s.weekday in (5, 6);

insert into public.schedule_blocks (user_id, weekday, start_time, end_time, type, title, protected)
select p.id, 5, b.st::time, b.et::time, b.ty, b.ti, b.pr
from public.user_profiles p
cross join (values
  ('05:45', null,    'planning', 'خطة اليوم + قياس الوزن الأسبوعي', false),
  ('07:00', '07:45', 'health',   'مشي صباحي', false),
  ('08:00', '21:30', 'family',   'يوم الأسرة — أكل صحي بدون شغل', true),
  ('21:30', '22:00', 'review',   'مراجعة + تهدئة', false),
  ('22:00', null,    'sleep',    'نوم', false)
) as b(st, et, ty, ti, pr)
where p.is_super_admin = true;

insert into public.schedule_blocks (user_id, weekday, start_time, end_time, type, title, protected)
select p.id, 6, b.st::time, b.et::time, b.ty, b.ti, b.pr
from public.user_profiles p
cross join (values
  ('05:45', null,    'planning', 'خطة اليوم', false),
  ('07:00', '12:00', 'work',     'MENU — بلوكات تركيز عميق', false),
  ('12:00', '13:00', 'other',    'غداء واستراحة', false),
  ('13:00', '16:00', 'work',     'MENU — اجتماعات ومتابعات', false),
  ('16:00', '16:45', 'health',   'مشي', false),
  ('16:45', '17:30', 'work',     'شغل MENU', false),
  ('17:30', '18:30', 'family',   'وقت الأسرة', true),
  ('18:30', '21:30', 'work',     'MENU — خطة الأسبوع وبلوكات تركيز', false),
  ('21:30', '22:00', 'review',   'مراجعة أسبوعية + تهدئة', false),
  ('22:00', null,    'sleep',    'نوم', false)
) as b(st, et, ty, ti, pr)
where p.is_super_admin = true;
