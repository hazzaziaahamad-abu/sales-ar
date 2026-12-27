import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { registerClient } from "@/lib/api/meeting-registration";
import { cleanShopName, saudiMobile } from "@/lib/meeting-agent";

// الرابط العام (/offer/start): العميل يكتب اسم المحل والجوال → صفحة خاصة فيه + تذكرة.
export const runtime = "nodejs";

const MENU_ORG = "00000000-0000-0000-0000-000000000001";
const HOURLY_CAP = 60;          // حد عام على القاعدة يوقف الإغراق حتى لو تعددت السيرفرات
const HOURLY_PER_PHONE = 3;

export async function POST(req: NextRequest) {
  const body = ((await req.json().catch(() => null)) ?? {}) as { name?: unknown; phone?: unknown; kind?: unknown };
  const name = cleanShopName(body.name);
  const phone = saudiMobile(body.phone);
  if (name.length < 2) return NextResponse.json({ error: "اكتب اسم المحل" }, { status: 400 });
  if (!phone) return NextResponse.json({ error: "اكتب جوال سعودي صحيح مثل 05XXXXXXXX" }, { status: 400 });

  const since = new Date(Date.now() - 3600_000).toISOString();
  const { data: recent, error: recentErr } = await supabaseAdmin
    .from("client_meetings").select("contact_phone").eq("source", "self").gte("created_at", since).limit(HOURLY_CAP);
  if (recentErr) return NextResponse.json({ error: "تعذّر البدء، جرّب مرة ثانية" }, { status: 500 });
  if ((recent?.length ?? 0) >= HOURLY_CAP || (recent ?? []).filter((r) => r.contact_phone === phone).length >= HOURLY_PER_PHONE) {
    return NextResponse.json({ error: "طلبات كثيرة الآن، جرّب بعد شوي أو كلّمنا واتساب" }, { status: 429 });
  }

  const token = randomBytes(9).toString("base64url");
  const { data, error } = await supabaseAdmin.from("client_meetings")
    .insert({ org_id: MENU_ORG, product: "menu", source: "self", token, client_name: name, client_phone: phone })
    .select("id").single();
  if (error || !data) return NextResponse.json({ error: "تعذّر البدء، جرّب مرة ثانية" }, { status: 500 });

  const res = await registerClient(token, name, phone, req.nextUrl.origin, body.kind === "upgrade" ? "upgrade" : "new");
  if (!res.ok) {
    await supabaseAdmin.from("client_meetings").delete().eq("id", data.id); // الصف اللي أنشأناه الآن فقط
    return NextResponse.json({ error: res.error }, { status: res.status });
  }
  return NextResponse.json({ token });
}
