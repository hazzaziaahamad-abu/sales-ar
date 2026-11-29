// البند 12: دور «مشرف — قراءة فقط» — يشوف الصفحات المسموحة لدوره ولا يملك أي صلاحية تعديل.
// يُنشأ من صفحة الأدوار بنفس الاسم؛ الواجهة تفعّل حارس «العرض فقط» والخادم يرفض الكتابة.
export const SUPERVISOR_ROLE_NAME = "مشرف — قراءة فقط";
/** أسماء مقبولة للدور (لتفادي اختلاف الشرطة/المسافات) */
export const SUPERVISOR_ROLE_NAMES = [SUPERVISOR_ROLE_NAME, "مشرف - قراءة فقط", "مشرف قراءة فقط", "supervisor_readonly"];
export const isSupervisorRole = (roleName?: string | null) => !!roleName && SUPERVISOR_ROLE_NAMES.includes(roleName.trim());
