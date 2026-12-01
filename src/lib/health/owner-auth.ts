// تحقق مسارات «صحتي وانضباطي»: المالك فقط (سوبر أدمن نشط عنده health_goals). خادم فقط.
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/permissions";
import { listOwners, type Owner } from "./coach-server";

export async function requireOwner(): Promise<Owner | NextResponse> {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [owner] = await listOwners(user.id);
  if (!owner) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return owner;
}
