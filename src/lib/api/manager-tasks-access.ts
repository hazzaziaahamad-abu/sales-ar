import { NextResponse } from "next/server";
import { getTicketAccess } from "@/lib/api/work-ticket-access";
import { isSuperAdmin } from "@/lib/permissions";

/** «مكتب الإنجاز» خاص بالسوبر أدمن — وكل مستخدم يشوف مهامه هو فقط. */
export async function getManagerTaskAccess(): Promise<{ userId: string; orgId: string } | NextResponse> {
  const access = await getTicketAccess();
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await isSuperAdmin(access.userId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return { userId: access.userId, orgId: access.orgId };
}

export const MANAGER_TASK_COLS = "id, title, notes, kind, minutes_spent, done_at, sort_order, created_at";
