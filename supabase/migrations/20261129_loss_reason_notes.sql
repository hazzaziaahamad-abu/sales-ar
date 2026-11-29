-- البند 2: سبب الخسارة/الإلغاء من قائمة محددة + ملاحظة إجبارية لـ«أخرى».
-- أعمدة اختيارية فقط — لا تمس أي بيانات قائمة. الرجوع: supabase/rollbacks/20261129_loss_reason_notes_down.sql
ALTER TABLE deals    ADD COLUMN IF NOT EXISTS loss_note   text;
ALTER TABLE renewals ADD COLUMN IF NOT EXISTS cancel_note text;
