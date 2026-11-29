import { NextRequest, NextResponse } from "next/server";
import { createMiddlewareClient } from "@/lib/supabase/middleware";
import { hasReadOnlyClaim } from "@/lib/supervisor-role";

// These paths are called server-to-server and carry their own auth, so they
// must bypass the Supabase-session gate:
//   /api/wa/webhook        — OpenWA gateway, HMAC-signed
//   /api/cron/*            — Supabase pg_cron, guarded by CRON_SECRET
//   /api/render/task-card  — public image, payload HMAC-signed in the token
// /content/<token> + /api/public/content-plan — رابط مشاركة خطة المحتوى (محروس بالتوكن)
// /flow + /api/public/contact-flow — مسار الاتصال للموظفين، عرض فقط (مفاتيح محدّدة)
// /api/public/meeting-plan — محتوى خطة اجتماع العميل (قراءة عامة، التعديل يتحقق من السوبر أدمن داخل المسار)
// /salon-room + /api/salon-room — إدارة مستشاري الصالونات (محروسة بكود الفريق وكوكي موقّع داخل المسارات)
// /intake + /api/public/salon-intake — استبيان المالكة (محروس بكود الصالون داخل المسار)
const PUBLIC_PATHS = [
  "/login",
  "/auth/callback",
  "/gift",
  "/submit",
  "/offer",
  "/flow",
  "/api/public/contact-flow",
  "/api/public/meeting-plan",
  "/api/public/client-meeting/",
  "/salon-room",
  "/api/salon-room",
  "/intake",
  "/api/public/salon-intake",
  "/content/",
  "/api/public/content-plan/",
  "/api/offer/track",
  "/api/wa/webhook",
  "/api/cron/",
  "/api/render/task-card",
  // تقرير المشرف (قراءة فقط): يتحقق داخل المسار من جلسة المدير أو توكن SUPERVISOR_READ_TOKEN — بدونهما 401
  "/api/supervisor-summary",
];

// أقصى مهلة لفحص الجلسة عبر Supabase. لو تأخّر Supabase (مثلاً تأخير بين
// منطقتين) نرجع بدون تعليق الـmiddleware كي لا يسقط الموقع بخطأ 504.
const AUTH_TIMEOUT_MS = 3000;

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

async function getUserWithTimeout(
  supabase: ReturnType<typeof createMiddlewareClient>["supabase"]
) {
  try {
    const result = await Promise.race([
      supabase.auth.getUser(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), AUTH_TIMEOUT_MS)),
    ]);
    return result?.data?.user ?? null;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublicPath = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  const { supabase, response } = createMiddlewareClient(request);

  // المسارات العامة (صفحة العرض، الويبهوكس…) لا تحتاج فحص جلسة إطلاقاً.
  // الاستثناء /login: نحاول تحويل المسجَّل دخوله إلى لوحة التحكم — لكن فقط إذا
  // رجّع Supabase مستخدماً فعلياً خلال المهلة؛ عند التأخّر نعرض صفحة الدخول.
  if (isPublicPath) {
    if (pathname === "/login") {
      const user = await getUserWithTimeout(supabase);
      if (user) {
        const dashUrl = request.nextUrl.clone();
        dashUrl.pathname = "/daily-huddle";
        return NextResponse.redirect(dashUrl);
      }
    }
    return response;
  }

  // مسار محميّ: نحدّث كوكيز الجلسة فقط (تدوير التوكن) بدون أي تحويل.
  // حماية الصفحات تتم من طرف العميل عبر AuthGate الذي يحوّل غير المسجَّل إلى
  // /login. لذلك يجب ألّا يحوّل الـmiddleware هنا — فحصٌ بطيء أو فاشل على الحافة
  // كان يقذف المستخدم المسجَّل إلى /login فتنشأ حلقة /dashboard ⇄ /login،
  // كما أن انتظار Supabase كان يُسقط الموقع بخطأ 504.
  const user = await getUserWithTimeout(supabase);

  // البند 12: حساب «مشرف — قراءة فقط» ما يقدر يكتب عبر أي مسار API (خادم بصلاحية service role)
  if (user && pathname.startsWith("/api/") && WRITE_METHODS.has(request.method) && hasReadOnlyClaim(user.app_metadata)) {
    return NextResponse.json({ error: "حساب قراءة فقط — التعديل غير مسموح" }, { status: 403 });
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
