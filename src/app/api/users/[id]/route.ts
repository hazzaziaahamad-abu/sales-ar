import { NextRequest, NextResponse } from "next/server";
import { READONLY_CLAIM } from "@/lib/supervisor-role";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function verifySuperAdmin() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabaseAdmin
    .from("user_profiles")
    .select("is_super_admin")
    .eq("id", user.id)
    .single();

  return profile?.is_super_admin ? user : null;
}

/** المنظمات الإضافية: معرّفات نصية فقط، بدون المنظمة الأساسية وبدون تكرار. */
function cleanExtraOrgs(v: unknown, orgId?: string): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string" && !!x && x !== orgId))];
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await verifySuperAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });

  const { id } = await params;
  const body = await req.json();
  const { name, email, org_id, allowed_pages, is_super_admin, password, extra_org_ids, is_active, is_read_only } = body;

  const profileUpdates: Record<string, unknown> = {};
  if (name !== undefined) profileUpdates.name = name;
  if (email !== undefined) profileUpdates.email = email;
  if (org_id !== undefined) profileUpdates.org_id = org_id;
  if (is_super_admin !== undefined) profileUpdates.is_super_admin = is_super_admin;
  if (extra_org_ids !== undefined) profileUpdates.extra_org_ids = cleanExtraOrgs(extra_org_ids, org_id);

  // إيقاف/تفعيل الحساب: نحظر الدخول في Supabase Auth (يمنع تسجيل الدخول وتجديد الجلسة)
  if (typeof is_active === "boolean") {
    if (!is_active && id === admin.id) {
      return NextResponse.json({ error: "ما تقدر توقف حسابك" }, { status: 400 });
    }
    const { error: banError } = await supabaseAdmin.auth.admin.updateUserById(id, {
      ban_duration: is_active ? "none" : "876000h",
    });
    if (banError) return NextResponse.json({ error: banError.message }, { status: 500 });
    profileUpdates.is_active = is_active;
  }

  // البند 12: «مشرف — قراءة فقط» — العلم في الملف وفي app_metadata (يقرأه الـmiddleware وسياسات RLS)
  if (typeof is_read_only === "boolean") {
    if (is_read_only && id === admin.id) {
      return NextResponse.json({ error: "ما تقدر تخلي حسابك قراءة فقط" }, { status: 400 });
    }
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(id);
    const { error: metaError } = await supabaseAdmin.auth.admin.updateUserById(id, {
      app_metadata: { ...(authUser?.user?.app_metadata ?? {}), [READONLY_CLAIM]: is_read_only },
    });
    if (metaError) return NextResponse.json({ error: metaError.message }, { status: 500 });
    profileUpdates.is_read_only = is_read_only;
    if (is_read_only) profileUpdates.is_super_admin = false;
  }

  // Update auth email and/or password if changed
  const authUpdates: Record<string, string> = {};
  if (email) authUpdates.email = email;
  if (password) authUpdates.password = password;
  if (Object.keys(authUpdates).length > 0) {
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(id, authUpdates);
    if (authError) return NextResponse.json({ error: authError.message }, { status: 500 });
  }

  // Update the user's role allowed_pages if provided
  if (allowed_pages) {
    // Get user's current role
    const { data: profile } = await supabaseAdmin
      .from("user_profiles")
      .select("role_id, roles(is_system)")
      .eq("id", id)
      .single();

    if (profile) {
      const role = profile.roles as unknown as { is_system: boolean } | null;
      if (role && !role.is_system) {
        // Update existing non-system role
        await supabaseAdmin
          .from("roles")
          .update({ allowed_pages, name: name || undefined, org_id: org_id || undefined })
          .eq("id", profile.role_id);
      } else {
        // System role — create a new personal role instead
        const { data: newRole } = await supabaseAdmin
          .from("roles")
          .insert({
            name: name || "مخصص",
            slug: `user_${id.slice(0, 8)}`,
            org_id: org_id || null,
            allowed_pages,
            is_system: false,
          })
          .select()
          .single();

        if (newRole) {
          profileUpdates.role_id = newRole.id;
        }
      }
    }
  }

  const { data, error } = await supabaseAdmin
    .from("user_profiles")
    .update(profileUpdates)
    .eq("id", id)
    .select("*, roles(id, name, slug, allowed_pages), organizations(name, name_ar)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await verifySuperAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });

  const { id } = await params;

  // Prevent deleting yourself
  if (id === admin.id) {
    return NextResponse.json({ error: "Cannot delete your own account" }, { status: 400 });
  }

  // Get user's role before deleting (to clean up non-system roles)
  const { data: profile } = await supabaseAdmin
    .from("user_profiles")
    .select("role_id, roles(is_system)")
    .eq("id", id)
    .single();

  // Delete auth user (cascades to user_profiles)
  const { error } = await supabaseAdmin.auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Clean up non-system role if no other users reference it
  if (profile) {
    const role = profile.roles as unknown as { is_system: boolean } | null;
    if (role && !role.is_system) {
      const { count } = await supabaseAdmin
        .from("user_profiles")
        .select("id", { count: "exact", head: true })
        .eq("role_id", profile.role_id);

      if (count === 0) {
        await supabaseAdmin.from("roles").delete().eq("id", profile.role_id);
      }
    }
  }

  return NextResponse.json({ success: true });
}
