// البند 12: «مشرف — قراءة فقط» — علم لكل مستخدم (user_profiles.is_read_only + app_metadata.cc_readonly).
// يشوف الصفحات المسموحة له ولا يملك أي صلاحية تعديل:
//   • الواجهة: حارس «العرض فقط» يعترض أي كتابة من المتصفح.
//   • الخادم: الـmiddleware يرفض أي POST/PUT/PATCH/DELETE على /api.
//   • قاعدة البيانات: سياسات RLS مقيِّدة (migration 20261129_supervisor_readonly).
export const SUPERVISOR_LABEL = "مشرف — قراءة فقط";
export const READONLY_CLAIM = "cc_readonly";

/** هل app_metadata للمستخدم فيها علم القراءة فقط؟ */
export function hasReadOnlyClaim(appMetadata: Record<string, unknown> | null | undefined): boolean {
  const v = appMetadata?.[READONLY_CLAIM];
  return v === true || v === "true";
}
