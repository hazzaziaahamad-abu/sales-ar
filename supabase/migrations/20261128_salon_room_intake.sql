-- ─────────────────────────────────────────────────────────────────────────────
-- «استبيان البيانات الأولية» 📝 في «إدارة مستشاري الصالونات»:
--   المالكة تفتح الرابط العام /intake وتدخل كود صالونها وتعبّي بياناتها بنفسها.
--   intake_code: كود ٨ أرقام لكل صالون (تولّده المستشارة من بطاقة الصالون، فريد على مستوى النظام).
--   intake: { answers, opened_at, saved_at, submitted_at, submit_count, applied }
-- إضافة أعمدة فقط. الوصول عبر مسار /api/public/salon-intake (service role، محروس بالكود).
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.consult_clients add column if not exists intake_code text;
alter table public.consult_clients add column if not exists intake jsonb not null default '{}'::jsonb;
create unique index if not exists consult_clients_intake_code_key on public.consult_clients (intake_code) where intake_code is not null;
