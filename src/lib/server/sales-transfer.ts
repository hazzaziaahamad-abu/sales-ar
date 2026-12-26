// أدوات النقل بين أقسام المبيعات (السيرفر فقط).
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthUser } from "@/lib/permissions";
import { SALES_TYPE_PREFIX, type SalesType } from "@/lib/sales-types";

/** المدير فقط: السوبر أدمن أو دور «مدير» — مع المنظمات المسموحة له (null = الكل). */
export async function getManager(): Promise<{ status: 401 | 403 } | { name: string; orgIds: string[] | null }> {
  const user = await getAuthUser();
  if (!user) return { status: 401 };
  const { data } = await supabaseAdmin
    .from("user_profiles")
    .select("name, org_id, extra_org_ids, is_super_admin, is_active, roles(name)")
    .eq("id", user.id)
    .maybeSingle();
  if (!data || data.is_active === false) return { status: 403 };
  const name = (data.name as string | null) || "المدير";
  if (data.is_super_admin === true) return { name, orgIds: null };
  const role = (Array.isArray(data.roles) ? data.roles[0] : data.roles) as { name?: string } | null;
  if (role?.name !== "مدير" && role?.name !== "admin") return { status: 403 };
  return { name, orgIds: [data.org_id as string, ...((data.extra_org_ids as string[] | null) ?? [])] };
}

/** الكود التالي في القسم الجديد (S-0001 / D-0001 / Q-0001) */
export async function nextClientCode(orgId: string, type: SalesType): Promise<string> {
  const prefix = SALES_TYPE_PREFIX[type];
  const { data, error } = await supabaseAdmin.from("deals").select("client_code")
    .eq("org_id", orgId).like("client_code", `${prefix}-%`)
    .order("client_code", { ascending: false }).limit(1);
  if (error) throw error;
  const last = parseInt(data?.[0]?.client_code?.match(/\d+$/)?.[0] ?? "0", 10);
  return `${prefix}-${String(last + 1).padStart(4, "0")}`;
}
