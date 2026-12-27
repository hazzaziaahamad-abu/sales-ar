import { NextRequest, NextResponse } from "next/server";
import { registerClient } from "@/lib/api/meeting-registration";
import { cleanShopName, saudiMobile } from "@/lib/meeting-agent";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ token: string }> };

/** POST { name, phone } → تسجيل العميل على رابط الموظف قبل ما يبدأ الحوار. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const body = ((await req.json().catch(() => null)) ?? {}) as { name?: unknown; phone?: unknown };
  const name = cleanShopName(body.name);
  const phone = saudiMobile(body.phone);
  if (name.length < 2) return NextResponse.json({ error: "اكتب اسم المحل" }, { status: 400 });
  if (!phone) return NextResponse.json({ error: "اكتب جوال سعودي صحيح مثل 05XXXXXXXX" }, { status: 400 });
  const res = await registerClient((await params).token, name, phone, req.nextUrl.origin);
  return res.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: res.error }, { status: res.status });
}
