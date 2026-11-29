-- البند 12: حساب «مشرف — قراءة فقط».
-- 1) علم على المستخدم (يضبطه السوبر أدمن من «إدارة المستخدمين»؛ ينعكس أيضاً في app_metadata.cc_readonly).
-- 2) سياسات RLS «مقيِّدة» (RESTRICTIVE) على كل جدول مفعّل فيه RLS: تمنع الإضافة/التعديل/الحذف لمن عليه العلم
--    فقط. لا تأثير على باقي المستخدمين ولا على service role (يتجاوز RLS). القراءة ما تتأثر.
-- الرجوع: supabase/rollbacks/20261129_supervisor_readonly_down.sql
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS is_read_only boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.cc_is_read_only() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'cc_readonly')::boolean, false)
      OR EXISTS (SELECT 1 FROM public.user_profiles WHERE id = auth.uid() AND is_read_only);
$$;
REVOKE ALL ON FUNCTION public.cc_is_read_only() FROM public;
GRANT EXECUTE ON FUNCTION public.cc_is_read_only() TO authenticated, anon;

DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS cc_readonly_no_insert ON public.%I', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS cc_readonly_no_update ON public.%I', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS cc_readonly_no_delete ON public.%I', t.relname);
    EXECUTE format('CREATE POLICY cc_readonly_no_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.cc_is_read_only())', t.relname);
    EXECUTE format('CREATE POLICY cc_readonly_no_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.cc_is_read_only()) WITH CHECK (NOT public.cc_is_read_only())', t.relname);
    EXECUTE format('CREATE POLICY cc_readonly_no_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT public.cc_is_read_only())', t.relname);
  END LOOP;
END $$;
-- ملاحظة: الجداول اللي RLS فيها غير مفعّل ما تتأثر بالسياسات — الحماية فيها من حارس الواجهة والـmiddleware.
