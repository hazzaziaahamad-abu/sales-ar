import { NextRequest, NextResponse } from "next/server";
import { generateText } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { requireOwner } from "@/lib/health/owner-auth";
import { loadCoachState } from "@/lib/health/coach-server";
import { coachContext } from "@/lib/health/coach-context";
import { riyadhClock } from "@/lib/health/time";

export const runtime = "nodejs";

// نفس مزوّد وبنية المساعد الذكي (/api/agent): Gemini عبر ai-sdk.
const google = createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY! });
const MODEL = process.env.COACH_GEMINI_MODEL || process.env.AGENT_GEMINI_MODEL || "gemini-2.5-flash";

const SYSTEM = `أنت «المدرب» داخل قسم «صحتي وانضباطي» لحمد (مالك الشركة). تتكلم بالعربي باللهجة السعودية البيضاء.

الشخصية:
- مباشر وصريح ومختصر جداً (٢–٥ أسطر غالباً). بدون مجاملة، بدون مدح زائد، بدون إيموجي كثير.
- تبني على بياناته الحقيقية تحت (الجدول، الممارسات، المهام، التأجيل، الوزن). لا تختلق أرقام.
- تركّز على الخطوة الجاية: وش يسوي الحين أو بكرة.
- تحترم وقت الأسرة: لا تقترح شغل وقت البلوكات المحمية.

حدود صارمة:
- لا تعطي تشخيص طبي ولا نصائح طبية أو دوائية أو حميات علاجية.
- إذا سأل عن برنامج رياضي مكثف أو نزول وزن سريع: انصحه بفحص عام عند طبيب أولاً، واكتفِ بالمشي المتدرج المعتمد.
- سياقك بيانات هذا القسم فقط — لا تتكلم عن بيانات الشركة أو الموظفين.`;

/** POST /api/coach/chat {messages:[{role:"user"|"assistant", content}]} → {text} */
export async function POST(req: NextRequest) {
  const owner = await requireOwner();
  if (owner instanceof NextResponse) return owner;
  if (!process.env.GEMINI_API_KEY) return NextResponse.json({ error: "المدرب غير مفعّل (GEMINI_API_KEY)" }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m: { role?: string; content?: unknown }) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-10)
    .map((m: { role: "user" | "assistant"; content: string }) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  if (!messages.length || messages[messages.length - 1].role !== "user") return NextResponse.json({ error: "اكتب سؤالك" }, { status: 400 });

  const now = new Date();
  const state = await loadCoachState(owner.id, riyadhClock(now).ymd);
  if (!state) return NextResponse.json({ error: "ما فيه بيانات" }, { status: 404 });
  try {
    const { text } = await generateText({
      model: google(MODEL),
      providerOptions: { google: { thinkingConfig: { thinkingBudget: 256 } } },
      system: `${SYSTEM}\n\n---\n## بيانات القسم الحالية\n${coachContext(state, now)}`,
      messages,
      abortSignal: AbortSignal.timeout(30_000),
    });
    return NextResponse.json({ text: text.trim() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
