-- رجوع البند 10 (يحذف وسم القرار ونص القرارات المسجلة على الملاحظات؛ نص الملاحظات نفسها يبقى)
DROP INDEX IF EXISTS mention_notifications_pending_decisions_idx;
ALTER TABLE mention_notifications
  DROP COLUMN IF EXISTS needs_decision,
  DROP COLUMN IF EXISTS decision_type,
  DROP COLUMN IF EXISTS decision_status;
ALTER TABLE follow_up_notes
  DROP COLUMN IF EXISTS decision_type,
  DROP COLUMN IF EXISTS decision_status,
  DROP COLUMN IF EXISTS decision_text,
  DROP COLUMN IF EXISTS decided_by,
  DROP COLUMN IF EXISTS decided_at;
