-- رجوع البند 12: يحذف سياسات القراءة فقط والدالة والعمود (المستخدمين يرجعون عاديين)
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS cc_readonly_no_insert ON public.%I', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS cc_readonly_no_update ON public.%I', t.relname);
    EXECUTE format('DROP POLICY IF EXISTS cc_readonly_no_delete ON public.%I', t.relname);
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS public.cc_is_read_only();
ALTER TABLE user_profiles DROP COLUMN IF EXISTS is_read_only;
