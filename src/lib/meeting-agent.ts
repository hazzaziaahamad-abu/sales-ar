// المساعد الذكي في «خطة اجتماع العميل» — أنواع ومنطق خالص (بدون شبكة أو قاعدة).
import type { CalcField, Tier } from "@/lib/sales/meeting-plan-tiers";

export type ChatKind = "new" | "upgrade";
export type Insights = { activity?: string; branches?: string; needs?: string[]; objections?: string[] };

export type ChatMessage = {
  role: "client" | "agent";
  text: string;
  /** ردود جاهزة يضغطها العميل. */
  options?: string[];
  /** باقة مرشحة — السعر دائماً من النظام. */
  tier?: string;
  /** فصل الخطة المرتبط بالرد. */
  chapter?: string;
  calc?: Record<string, number>;
  at?: string;
};

/** الباقة كما تُعرض للعميل في بطاقة الترشيح. */
export type OfferTier = Pick<Tier, "name" | "price" | "period" | "note"> & { points: string[] };

export type ChatOrder = { tier: string; price: number; period: string; confirmed_at: string };

export type ChatView = {
  available: boolean;
  /** كتب اسم المحل والجوال؟ قبلها ما نرسل أي تفاصيل. */
  registered: boolean;
  client_name: string;
  ticket_number: number | null;
  kind: ChatKind;
  current_plan: string | null;
  messages: ChatMessage[];
  tiers: OfferTier[];
  insights: Insights;
  order: ChatOrder | null;
  human_requested: boolean;
};

export type AgentRequest = {
  meeting_id: string;
  token: string;
  client_name: string;
  client_phone: string | null;
  ticket_number: number | null;
  rep_name: string | null;
  kind: ChatKind;
  current_plan: string | null;
  insights: Insights;
  messages: ChatMessage[];
  order: ChatOrder | null;
  human_requested_at: string | null;
  handled_at: string | null;
};

export const CHAPTER_LABEL: Record<string, string> = {
  system: "النظام والباقات",
  activation: "التفعيل",
  site: "تجهيز المنيو",
  training: "تدريب الفريق",
  followup: "المتابعة",
  results: "حاسبة العائد",
};

export const MAX_TURNS = 60;
export const MAX_MESSAGE = 600;

const toLatin = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/* ─── الباقة الحالية والباقات المعروضة ─── */

// أسماء الباقات في التجديدات مكتوبة بأكثر من شكل (الاساسية / Vip / بلس / فودكس…)
const PLAN_RANK: { re: RegExp; label: string; price: number }[] = [
  { re: /كاشير/, label: "الكاشير", price: 1349 },
  { re: /بلس|فودكس/, label: "VIP بلس", price: 1049 },
  { re: /vip/i, label: "VIP", price: 879 },
  { re: /ذهبي/, label: "الذهبية", price: 579 },
  { re: /[أا]ساسي/, label: "الأساسية", price: 349 },
];
export function normalizePlan(name?: string | null) {
  const hit = PLAN_RANK.find((p) => p.re.test(name ?? ""));
  return hit ? { label: hit.label, price: hit.price } : null;
}

/** العميل الحالي يشوف الأعلى من باقته فقط. الكاشير نظام مختلف فيُعرض له الباقي كإضافة. */
export function offeredTiers(tiers: OfferTier[], currentPlan: string | null): OfferTier[] {
  const cur = normalizePlan(currentPlan);
  if (!cur) return tiers;
  if (cur.label === "الكاشير") return tiers.filter((t) => !/كاشير/.test(t.name));
  // نقارن بترتيب الباقة لا بسعرها المعدَّل، عشان تغيير السعر ما يخرّب الترتيب
  return tiers.filter((t) => (normalizePlan(t.name)?.price ?? t.price) > cur.price);
}

/* ─── التسجيل ─── */

/** جوال سعودي بأي صيغة → 05XXXXXXXX، أو null. */
export function saudiMobile(raw: unknown): string | null {
  const d = toLatin(typeof raw === "string" ? raw : "").replace(/\D/g, "").replace(/^(00)?966/, "").replace(/^0/, "");
  return /^5\d{8}$/.test(d) ? `0${d}` : null;
}
export const cleanShopName = (raw: unknown) => (typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 80) : "");

/* ─── الترحيب (ثابت، بدون ذكاء) ─── */

export function greeting(c: { name: string; kind: ChatKind; plan: string | null; expiry: string | null; tiers: OfferTier[] }): ChatMessage {
  const hi = `حياك الله${c.name ? ` ${c.name}` : ""} 👋 أنا المساعد الذكي لقائمة الطلبات.`;
  if (c.kind === "new") {
    return {
      role: "agent",
      text: `${hi}\nأسألك كم سؤال سريع، وأرتّب لك الباقة الأنسب والخطة تتحرك معنا على الصفحة.\n\nوش نوع نشاطك؟`,
      options: ["مطعم", "كوفي", "حلويات ومخبوزات", "فود ترك"],
    };
  }
  const exp = c.expiry
    ? ` وتاريخ تجديدها ${new Date(`${c.expiry}T12:00:00Z`).toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "long", year: "numeric" })}`
    : "";
  if (!c.plan) {
    return {
      role: "agent",
      text: `${hi}\nسعيدين إنك معنا، وخلّنا نشوف كيف نطوّر اشتراكك.\n\nوش باقتك الحالية؟`,
      options: ["الأساسية", "الذهبية", "VIP", "الكاشير", "ما أدري"],
    };
  }
  const has = (re: RegExp) => c.tiers.some((t) => re.test(t.name));
  const options = [
    ...(has(/^VIP$/i) ? ["طلب ودفع أونلاين", "بطاقات الولاء"] : []),
    ...(has(/بلس/) ? ["ربط فودكس"] : []),
    ...(has(/كاشير/) ? ["نظام كاشير"] : []),
    "مو متأكد، ساعدني",
  ];
  return { role: "agent", text: `${hi}\nباقتك الحالية ${c.plan}${exp}.\n\nوش أكثر شي تحس إنه ينقصك اليوم؟`, options };
}

/* ─── ملخص التحويل للموظف ─── */

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/** ملخص ما تم نقاشه: نفس النص لرسالة واتساب العميل ولتذكرته. */
export function handoffSummary(c: {
  name: string; ticket?: number | null; plan: string | null; insights: Insights; messages: ChatMessage[]; order: ChatOrder | null;
}): string {
  const tier = c.messages.findLast((m) => m.tier)?.tier;
  // آخر كلام العميل، بدون طلب الموظف نفسه
  const lastQ = c.messages.findLast((m) => m.role === "client" && !/موظف/.test(m.text))?.text;
  const join = (v?: string[]) => clip((v ?? []).slice(-6).join("، "), 220);
  return [
    c.name && `المحل: ${c.name}`,
    c.ticket && `رقم التذكرة: ${c.ticket}`,
    c.insights.activity && `النشاط: ${c.insights.activity}`,
    c.insights.branches && `الفروع: ${c.insights.branches}`,
    c.plan && `الباقة الحالية: ${c.plan}`,
    join(c.insights.needs) && `الاحتياج: ${join(c.insights.needs)}`,
    c.order
      ? `الطلب المؤكد: ${c.order.tier} — ${c.order.price} ${c.order.period}`
      : tier && `الباقة المقترحة: ${tier}`,
    join(c.insights.objections) && `ملاحظات واستفسارات: ${join(c.insights.objections)}`,
    lastQ && `آخر رسالة: ${clip(lastQ.replace(/\s+/g, " "), 150)}`,
  ].filter(Boolean).map((l) => `• ${l}`).join("\n");
}

/* ─── ضبط مخرجات الذكاء ─── */

const MONEY_RE = /(\d[\d,٬.]*)\s*(?:ريال|ر\.?\s?س|﷼|sar)/gi;
export function moneyIn(text: string): number[] {
  return [...toLatin(text).matchAll(MONEY_RE)].map((m) => Number(m[1].replace(/[,٬]/g, "").replace(/\.$/, "")));
}

/** يرفض أي مبلغ غير معتمد أو نسبة خصم من عند الذكاء. */
export function isReplySafe(text: string, allowed: Set<number>): boolean {
  if (moneyIn(text).some((n) => !allowed.has(n))) return false;
  return !(/خصم|تخفيض/.test(text) && /\d\s*[%٪]/.test(toLatin(text)));
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, n: number, max: number) =>
  Array.isArray(v) ? [...new Set(v.map((x) => str(x, max)).filter(Boolean))].slice(0, n) : [];

export function sanitizeCalc(raw: unknown, fields: CalcField[]): Record<string, number> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, number> = {};
  for (const f of fields) {
    const v = (raw as Record<string, unknown>)[f.key];
    if (typeof v === "number" && Number.isFinite(v)) out[f.key] = Math.min(f.max, Math.max(f.min, v));
  }
  return Object.keys(out).length ? out : undefined;
}

export const SAFE_REPLY = "بخصوص الأسعار، المعتمد هو اللي يظهر لك في بطاقة الباقة، وأي تفاصيل ثانية يأكدها لك الموظف. وش أكثر شي يهمك في النظام؟";

export function sanitizeReply(
  raw: unknown,
  ctx: { tiers: OfferTier[]; calc: CalcField[]; allowedMoney: Set<number>; insights: Insights },
): { message: ChatMessage; insights: Insights } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const text = str(r.reply, 1200);
  if (!text) return null;
  const options = list(r.options, 4, 40).filter((o) => isReplySafe(o, ctx.allowedMoney));
  const tier = ctx.tiers.find((t) => t.name === str(r.tier, 80))?.name;
  const chapter = str(r.chapter, 20);
  const calc = sanitizeCalc(r.calc, ctx.calc);
  const ins = (r.insights && typeof r.insights === "object" ? r.insights : {}) as Record<string, unknown>;
  const merge = (old: string[] | undefined, v: unknown) => [...new Set([...(old ?? []), ...list(v, 6, 120)])].slice(0, 12);
  return {
    message: {
      role: "agent",
      text: isReplySafe(text, ctx.allowedMoney) ? text : SAFE_REPLY,
      ...(options.length ? { options } : {}),
      ...(tier ? { tier } : {}),
      ...(Object.hasOwn(CHAPTER_LABEL, chapter) ? { chapter } : {}),
      ...(calc ? { calc } : {}),
    },
    insights: {
      activity: str(ins.activity, 80) || ctx.insights.activity,
      branches: (typeof ins.branches === "number" ? String(ins.branches) : str(ins.branches, 40)) || ctx.insights.branches,
      needs: merge(ctx.insights.needs, ins.needs),
      objections: merge(ctx.insights.objections, ins.objections),
    },
  };
}
