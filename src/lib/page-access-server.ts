import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthUser } from "@/lib/permissions";

/** من يفتح الصفحة ويقدر يعدّل — مع المنظمات المسموحة له (null = الكل). */
export async function getPageAccess(page: string): Promise<{ status: 401 | 403 } | { orgIds: string[] | null }> {
  const user = await getAuthUser();
  if (!user) return { status: 401 };
  const { data } = await supabaseAdmin
    .from("user_profiles")
    .select("org_id, extra_org_ids, is_super_admin, is_active, is_read_only, roles(allowed_pages)")
    .eq("id", user.id)
    .maybeSingle();
  if (!data || data.is_active === false || data.is_read_only === true) return { status: 403 };
  if (data.is_super_admin === true) return { orgIds: null };
  const role = (Array.isArray(data.roles) ? data.roles[0] : data.roles) as { allowed_pages?: string[] | null } | null;
  if (!role?.allowed_pages?.includes(page)) return { status: 403 };
  return { orgIds: [data.org_id as string, ...((data.extra_org_ids as string[] | null) ?? [])] };
}
