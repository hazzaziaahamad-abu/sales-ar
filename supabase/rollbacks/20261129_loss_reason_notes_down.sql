-- رجوع البند 2 (يحذف نص ملاحظة «أخرى» فقط؛ loss_reason/cancel_reason تبقى)
ALTER TABLE deals    DROP COLUMN IF EXISTS loss_note;
ALTER TABLE renewals DROP COLUMN IF EXISTS cancel_note;
