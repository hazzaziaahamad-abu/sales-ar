import { GoogleGenerativeAI, GoogleGenerativeAIFetchError, type Part } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export type InlineImage = { mimeType: string; data: string }; // data = base64 بدون بادئة data:

export function getGeminiModel() {
  return genAI.getGenerativeModel({
    model: process.env.GEMINI_MODEL || "gemini-3-flash-preview",
  });
}

export async function generateContent(prompt: string): Promise<string> {
  const model = getGeminiModel();
  const result = await model.generateContent(prompt);
  return result.response.text();
}

export async function generateJSON<T>(prompt: string): Promise<T> {
  const text = await generateContent(prompt);
  // Extract JSON from markdown code blocks if present
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : text.trim();
  return JSON.parse(jsonStr) as T;
}

// ─── توليد JSON مع إعادة محاولة وبديل للموديل ───────────────────────────────

const FALLBACK_MODEL = "gemini-3.6-flash";
const ATTEMPT_TIMEOUT_MS = 18_000;

/** مثل generateJSON لكن: يطلب JSON صريح، يعيد المحاولة مع الأخطاء المؤقتة، وينتقل للموديل البديل لو الأساسي غير موجود (404). */
export async function generateJSONReliable<T>(prompt: string): Promise<T> {
  let modelName = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
  for (let attempt = 1; ; attempt++) {
    try {
      const model = genAI.getGenerativeModel(
        { model: modelName, generationConfig: { responseMimeType: "application/json" } },
        { timeout: ATTEMPT_TIMEOUT_MS }
      );
      const result = await model.generateContent(prompt);
      return JSON.parse(result.response.text()) as T;
    } catch (error) {
      const status = error instanceof GoogleGenerativeAIFetchError ? error.status : undefined;
      const modelMissing = status === 404 && modelName !== FALLBACK_MODEL;
      const transient = status === undefined || status >= 500;
      if (attempt >= 3 || !(modelMissing || transient)) throw error;
      console.warn(`gemini attempt ${attempt} failed (${modelName}, status ${status ?? "none"})`);
      if (modelMissing) modelName = FALLBACK_MODEL;
      else await new Promise((r) => setTimeout(r, attempt * 700));
    }
  }
}

/** سبب الفشل برسالة مفهومة للموظف، بدون تفاصيل حساسة. */
export function describeGeminiError(error: unknown): string {
  if (!process.env.GEMINI_API_KEY) return "مفتاح الذكاء الاصطناعي غير مضاف في إعدادات السيرفر";
  if (error instanceof SyntaxError) return "رد الذكاء الاصطناعي غير مكتمل، حاول مرة ثانية";
  const status = error instanceof GoogleGenerativeAIFetchError ? error.status : undefined;
  const message = error instanceof Error ? error.message : "";
  if (status === 401 || status === 403 || /API[ _]key/i.test(message)) return "مفتاح الذكاء الاصطناعي مرفوض أو موقوف";
  if (status === 429) return "انتهى رصيد الذكاء الاصطناعي أو حد الاستخدام";
  if (status === 404) return "موديل الذكاء الاصطناعي غير متاح";
  if (status !== undefined && status >= 500) return "خدمة الذكاء الاصطناعي مشغولة، حاول بعد قليل";
  return status ? `رمز الخطأ ${status}` : "تعذّر الحصول على رد من الذكاء الاصطناعي";
}

// يقرأ نصاً + صوراً (مثل سكرين شوت محادثة) ويرجّع JSON
export async function generateJSONWithImages<T>(prompt: string, images: InlineImage[]): Promise<T> {
  const model = getGeminiModel();
  const parts: Part[] = [
    { text: prompt },
    ...images.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } })),
  ];
  const result = await model.generateContent(parts);
  const text = result.response.text();
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : text.trim();
  return JSON.parse(jsonStr) as T;
}

// ─── توليد الصور (نموذج Gemini للصور) ─────────────────────────────────────────
// نستخدم REST مباشرة لأن مكتبة @google/generative-ai ما تدعم responseModalities/imageConfig.

export type ImageAspect = "1:1" | "4:5" | "9:16" | "3:4" | "16:9";

/** يولّد صورة من وصف (+ صور مساعدة اختيارية: لقطة شاشة تنحط في الجوال، أو مرجع للستايل). يرجّع base64. */
export async function generateImage(
  prompt: string,
  images: InlineImage[] = [],
  aspectRatio: ImageAspect = "4:5"
): Promise<InlineImage> {
  const model = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      contents: [{
        role: "user",
        parts: [{ text: prompt }, ...images.map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } }))],
      }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio } },
    }),
  });
  if (!res.ok) throw new Error(`image model ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  const parts: { inlineData?: InlineImage; inline_data?: { mime_type: string; data: string } }[] =
    json?.candidates?.[0]?.content?.parts ?? [];
  for (const p of parts) {
    if (p.inlineData?.data) return { mimeType: p.inlineData.mimeType || "image/png", data: p.inlineData.data };
    if (p.inline_data?.data) return { mimeType: p.inline_data.mime_type || "image/png", data: p.inline_data.data };
  }
  throw new Error("image model returned no image");
}
