-- البند 10: وسم «يحتاج قرار المدير» على ملاحظات سجل المتابعة + تصنيف المنشنات.
-- أعمدة اختيارية فقط — السجلات القديمة تبقى «تحديثات». الرجوع: supabase/rollbacks/20261129_mention_decisions_down.sql
ALTER TABLE follow_up_notes
  ADD COLUMN IF NOT EXISTS decision_type   text,          -- خصم / استثناء دفع / تفعيل قبل الدفع / أخرى
  ADD COLUMN IF NOT EXISTS decision_status text,          -- pending / decided (NULL = ملاحظة عادية)
  ADD COLUMN IF NOT EXISTS decision_text   text,          -- نص قرار المدير
  ADD COLUMN IF NOT EXISTS decided_by      text,
  ADD COLUMN IF NOT EXISTS decided_at      timestamptz;

ALTER TABLE mention_notifications
  ADD COLUMN IF NOT EXISTS needs_decision  boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS decision_type   text,
  ADD COLUMN IF NOT EXISTS decision_status text;          -- pending / decided

CREATE INDEX IF NOT EXISTS mention_notifications_pending_decisions_idx
  ON mention_notifications (org_id, mentioned_name)
  WHERE needs_decision AND decision_status = 'pending';
