// «استبيان البيانات الأولية» 📝: المالكة تعبّي بيانات صالونها بنفسها قبل اجتماع التشخيص.
//   - كل صالون في «إدارة مستشاري الصالونات» له كود خاص (intake_code) تولّده المستشارة.
//   - المالكة تفتح الرابط العام /intake، تدخل الكود، وتعبّي الأقسام خطوة خطوة.
//   - عند الإرسال تنزل الإجابات تلقائياً في التشخيص الأولي (الملاحظات + خط الأساس كـ«تقديري»)
//     بدون ما تمسح أي شي كتبته المستشارة.
// مشترك بين الصفحة العامة ومسار الـ API وبطاقة الصالون.

import type { KpiKey } from "@/lib/salon-growth";

export const BUSINESS_TYPES = ["صالون فقط", "خدمات منزلية فقط", "صالون + خدمات منزلية"] as const;

/** نوع النشاط يحدّد الأسئلة: salon = لمن عندها مقر، home = لمن تقدّم خدمات منزلية، both = للي تجمع الاثنين. */
export type IntakeAudience = "salon" | "home" | "both";
export type IntakeField = { only?: IntakeAudience } & (
  | { id: string; kind: "text" | "textarea" | "url" | "phone"; label: string; hint?: string; placeholder?: string; note?: string; profile?: "owner_name" | "phone" | "city" }
  | { id: string; kind: "choice" | "multi"; label: string; hint?: string; options: string[]; note?: string }
  | { id: string; kind: "number"; label: string; hint?: string; unit: string; kpi?: KpiKey; max?: number }
);

export type IntakeSection = { id: string; title: string; intro: string; fields: IntakeField[] };

/**
 * الأقسام والأسئلة. `note` = مفتاح سؤال في «محاور النقاش» بالتشخيص (تنزل الإجابة فيه)،
 * `kpi` = مؤشر في خط الأساس (ينزل الرقم كتقديري)، `profile` = حقل في بيانات الصالون.
 */
export const INTAKE_SECTIONS: IntakeSection[] = [
  {
    id: "basics", title: "بيانات النشاط", intro: "معلومات أساسية نتعرّف فيها على نشاطك.",
    fields: [
      { id: "business_type", kind: "choice", label: "وش نوع نشاطك؟", options: [...BUSINESS_TYPES] },
      { id: "owner_name", kind: "text", label: "اسم المالكة / المديرة", profile: "owner_name" },
      { id: "phone", kind: "phone", label: "رقم الجوال (واتساب)", placeholder: "05xxxxxxxx", profile: "phone" },
      { id: "city", kind: "text", label: "المدينة", profile: "city" },
      { id: "district", kind: "text", label: "حي الصالون / موقعه", only: "salon" },
      { id: "home_areas", kind: "textarea", label: "وش الأحياء أو المدن اللي تغطونها بالخدمات المنزلية؟", only: "home" },
      { id: "years", kind: "choice", label: "كم صار لك في هذا النشاط؟", options: ["أقل من سنة", "١–٣ سنوات", "٣–٥ سنوات", "أكثر من ٥ سنوات"] },
      { id: "branches", kind: "number", label: "عدد الفروع", unit: "فرع", max: 100, only: "salon" },
      { id: "staff", kind: "number", label: "عدد الموظفات (الخبيرات)", unit: "موظفة", max: 500 },
      { id: "chairs", kind: "number", label: "عدد الكراسي / الغرف", unit: "كرسي", max: 500, only: "salon" },
      { id: "home_staff", kind: "number", label: "كم موظفة تطلع للخدمات المنزلية؟", unit: "موظفة", max: 500, only: "home" },
      { id: "home_fee", kind: "text", label: "رسوم الزيارة المنزلية / المواصلات", placeholder: "مثال: ٥٠ ر.س داخل المدينة", only: "home" },
      { id: "home_min", kind: "text", label: "هل فيه حد أدنى للطلب المنزلي؟", placeholder: "مثال: ٣٠٠ ر.س", only: "home" },
      { id: "hours", kind: "text", label: "أوقات الدوام", placeholder: "مثال: ١٠ص – ١٠م، الجمعة من ٤م" },
      { id: "services_top", kind: "multi", label: "أكثر الخدمات طلباً عندكم", options: ["صبغات", "قص وتصفيف", "بروتين وعناية بالشعر", "أظافر", "مكياج", "بشرة", "ليزر", "حنّاء", "عرايس", "مساج وسبا"] },
      { id: "price_level", kind: "choice", label: "مستوى الأسعار مقارنة بالسوق", options: ["اقتصادي", "متوسط", "مرتفع", "فاخر"] },
    ],
  },
  {
    id: "goals", title: "أهدافك والتحديات", intro: "وش تبين توصلين له، ووش اللي مزعجك اليوم؟",
    fields: [
      { id: "owner_target", kind: "textarea", label: "وش الدخل الشهري اللي تبين توصلين له؟", note: "owner_target" },
      { id: "owner_pain", kind: "textarea", label: "وش أكبر مشكلة مزعجتك في الصالون اليوم؟", note: "owner_pain" },
      { id: "owner_tried", kind: "textarea", label: "وش جرّبتي قبل (عروض، إعلانات، مسوّقين…) وما نجح؟", note: "owner_tried" },
      { id: "priority", kind: "multi", label: "وش أهم شي تبين يتحسّن؟", options: ["زيادة العميلات الجدد", "رجوع العميلات القديمات", "رفع متوسط الفاتورة", "تقليل الغياب والإلغاء", "تحسين السوشال ميديا", "تقييمات قوقل", "تنظيم الحجوزات", "أداء الموظفات"] },
    ],
  },
  {
    id: "numbers", title: "الأرقام", intro: "أرقام تقريبية تكفي — نبي نعرف نقطة البداية عشان نقيس التحسّن بعدين.",
    fields: [
      { id: "revenue", kind: "number", label: "متوسط الدخل الشهري (آخر ٣ أشهر)", unit: "ر.س", kpi: "revenue" },
      { id: "invoices", kind: "number", label: "عدد الفواتير بالشهر تقريباً", unit: "فاتورة", kpi: "invoices" },
      { id: "aov", kind: "number", label: "متوسط الفاتورة", unit: "ر.س", kpi: "aov" },
      { id: "active_clients", kind: "number", label: "كم عميلة زارتكم خلال آخر ٣ أشهر؟", unit: "عميلة", kpi: "active_clients" },
      { id: "new_clients", kind: "number", label: "كم عميلة جديدة تجيكم بالشهر؟", unit: "عميلة", kpi: "new_clients" },
      { id: "noshow_rate", kind: "number", label: "نسبة الغياب والإلغاء تقريباً", unit: "٪", kpi: "noshow_rate", max: 100 },
      { id: "members", kind: "number", label: "عدد المشتركات في باقات أو رصيد مسبق", unit: "عضوة", kpi: "members" },
      { id: "home_share", kind: "number", label: "كم نسبة الدخل من الخدمات المنزلية تقريباً؟", unit: "٪", max: 100, only: "both" },
      { id: "has_records", kind: "choice", label: "هل عندكم سجل للعميلات (أسماء، أرقام، آخر زيارة)؟", options: ["نعم، في نظام", "نعم، في دفتر أو إكسل", "جزئياً", "لا"] },
    ],
  },
  {
    id: "costs", title: "التكاليف الشهرية", intro: "أرقام تقريبية بالشهر — نحتاجها نعرف هامش الربح ونحدّد ميزانية تسويق واقعية. اللي ما يخصّك تخطّيه.",
    fields: [
      { id: "cost_rent", kind: "number", label: "إيجار المحل", unit: "ر.س", only: "salon" },
      { id: "cost_salaries", kind: "number", label: "الرواتب والعمولات", unit: "ر.س" },
      { id: "cost_bills", kind: "number", label: "الفواتير (كهرباء، ماء، إنترنت)", unit: "ر.س", only: "salon" },
      { id: "cost_products", kind: "number", label: "المواد والمنتجات", unit: "ر.س" },
      { id: "cost_transport", kind: "number", label: "المواصلات / السائق للزيارات المنزلية", unit: "ر.س", only: "home" },
      { id: "cost_ads", kind: "number", label: "الإعلانات والتسويق", unit: "ر.س" },
      { id: "cost_other", kind: "number", label: "تكاليف ثانية (اشتراكات، صيانة، تراخيص…)", unit: "ر.س" },
    ],
  },
  {
    id: "clients", title: "العميلات والتشغيل", intro: "كيف تشتغلون اليوم مع العميلة من الحجز لين ترجع.",
    fields: [
      { id: "booking", kind: "multi", label: "كيف تحجز العميلة؟", options: ["اتصال", "واتساب", "إنستقرام", "نظام / تطبيق حجز", "تجي بدون موعد (للصالون)"] },
      { id: "ret_followup", kind: "textarea", label: "هل تتواصلون مع العميلة بعد الزيارة أو تذكّرونها بموعدها الجاي؟ كيف؟", note: "ret_followup" },
      { id: "ret_absent", kind: "textarea", label: "لما تغيب عميلة شهرين — هل أحد ينتبه ويتواصل معها؟", note: "ret_absent" },
      { id: "up_commission", kind: "textarea", label: "كيف رواتب الموظفات؟ هل فيه عمولة على الخدمات أو الإضافات؟", note: "up_commission" },
      { id: "ops_peaks", kind: "textarea", label: "متى أوقات الضغط؟ ومتى أوقات الفراغ؟", note: "ops_peaks" },
      { id: "mem_current", kind: "textarea", label: "عندكم عروض أو باقات حالياً (شهرية، عروس، رصيد مسبق)؟ اذكريها", note: "mem_current" },
    ],
  },
  {
    id: "digital", title: "التواجد الرقمي والإعلان", intro: "حساباتكم وإعلاناتكم — حطّي الروابط أو اليوزرات.",
    fields: [
      { id: "instagram", kind: "url", label: "حساب إنستقرام", placeholder: "@salon أو رابط الحساب" },
      { id: "snapchat", kind: "url", label: "حساب سناب شات", placeholder: "اليوزر أو الرابط" },
      { id: "tiktok", kind: "url", label: "حساب تيك توك", placeholder: "اليوزر أو الرابط" },
      { id: "google_maps", kind: "url", label: "رابط الصالون في قوقل ماب", only: "salon", placeholder: "https://maps.app.goo.gl/…" },
      { id: "google_rating", kind: "number", label: "تقييم قوقل", unit: "من ٥", kpi: "google_rating", max: 5 },
      { id: "google_reviews", kind: "number", label: "عدد مراجعات قوقل", unit: "مراجعة", kpi: "google_reviews" },
      { id: "ig_followers", kind: "number", label: "عدد متابعين إنستقرام", unit: "متابع", kpi: "ig_followers" },
      { id: "posts_week", kind: "number", label: "كم منشور تنزّلون بالأسبوع (كل المنصات)؟", unit: "منشور", kpi: "posts_week", max: 200 },
      { id: "dig_accounts", kind: "textarea", label: "مين يدير الحسابات؟ ووش نوع المحتوى اللي تنزّلونه؟", note: "dig_accounts" },
      { id: "rep_spend", kind: "textarea", label: "كم تصرفون على الإعلانات بالشهر، وعلى أي منصة؟ ومن وين تجي العميلات الجدد غالباً؟", note: "rep_spend" },
    ],
  },
  {
    id: "share", title: "الملفات والملاحظات", intro: "آخر خطوة — وش تقدرين تشاركينه معنا قبل الاجتماع؟",
    fields: [
      { id: "can_share", kind: "multi", label: "وش تقدرين ترسلين لنا؟", options: ["تقرير المبيعات لآخر ٣–٦ أشهر", "قائمة العميلات", "قائمة الخدمات والأسعار", "جدول الموظفات ودوامهن", "نتائج إعلانات سابقة"] },
      { id: "meeting_time", kind: "text", label: "أنسب وقت للاجتماع معك", placeholder: "مثال: الأحد بعد العصر" },
      { id: "extra", kind: "textarea", label: "أي شي ثاني تحبين نعرفه؟" },
    ],
  },
];

export const INTAKE_FIELDS: IntakeField[] = INTAKE_SECTIONS.flatMap((s) => s.fields);

/** يظهر السؤال حسب نوع النشاط (لو ما اختارت بعد نعامله كصالون). */
export function fieldVisible(f: IntakeField, answers: Record<string, IntakeAnswer>) {
  const t = answers.business_type;
  const home = t === BUSINESS_TYPES[1] || t === BUSINESS_TYPES[2];
  const salon = t !== BUSINESS_TYPES[1];
  if (f.only === "both") return t === BUSINESS_TYPES[2];
  if (f.only === "home") return home;
  if (f.only === "salon") return salon;
  return true;
}

export type IntakeAnswer = string | number | string[] | null;
export type Intake = {
  answers: Record<string, IntakeAnswer>;
  opened_at: string | null;     // أول فتح بالكود
  saved_at: string | null;      // آخر حفظ (مسودة أو إرسال)
  submitted_at: string | null;  // آخر إرسال نهائي
  submit_count: number;
  /** ما نُقل للتشخيص في آخر إرسال — عشان التعديل اللاحق يحدّث بس اللي ما غيّرته المستشارة. */
  applied: Record<string, IntakeAnswer>;
};
export const EMPTY_INTAKE: Intake = { answers: {}, opened_at: null, saved_at: null, submitted_at: null, submit_count: 0, applied: {} };

/** الكود: ٨ أرقام (سهل الكتابة من الجوال). */
export const INTAKE_CODE_LEN = 8;
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function normalizeIntakeCode(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/\D/g, "")
    .slice(0, 16);
}
export const formatIntakeCode = (c: string) => (c.length === 8 ? `${c.slice(0, 4)} ${c.slice(4)}` : c);
export const INTAKE_PATH = "/intake";

/** تنظيف إجابات واردة من العميل حسب تعريف الحقول (يتجاهل أي مفتاح غير معروف). */
export function sanitizeAnswers(v: unknown): Record<string, IntakeAnswer> {
  const out: Record<string, IntakeAnswer> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  const src = v as Record<string, unknown>;
  for (const f of INTAKE_FIELDS) {
    if (!(f.id in src)) continue;
    const raw = src[f.id];
    if (f.kind === "number") {
      if (raw === null || raw === "" || raw === undefined) { out[f.id] = null; continue; }
      const n = Number(normalizeDigits(String(raw)).replace(/[,،٬\s]/g, ""));
      out[f.id] = Number.isFinite(n) ? Math.min(Math.max(n, 0), f.max ?? 1e9) : null;
    } else if (f.kind === "multi") {
      out[f.id] = Array.isArray(raw) ? [...new Set(raw.map(String).filter((x) => f.options.includes(x)))] : [];
    } else if (f.kind === "choice") {
      out[f.id] = typeof raw === "string" && f.options.includes(raw) ? raw : null;
    } else {
      const max = f.kind === "textarea" ? 2000 : 300;
      const s = String(raw ?? "").trim().slice(0, max);
      out[f.id] = s || null;
    }
  }
  return out;
}

export function normalizeDigits(s: string) {
  return s.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d))).replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d))).replace("٫", ".");
}

export const isAnswered = (v: IntakeAnswer | undefined) =>
  v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0);

export const answerText = (v: IntakeAnswer | undefined) =>
  !isAnswered(v) ? "" : Array.isArray(v) ? v.join("، ") : String(v);

export function intakeProgress(answers: Record<string, IntakeAnswer>) {
  const shown = INTAKE_FIELDS.filter((f) => fieldVisible(f, answers));
  const done = shown.filter((f) => isAnswered(answers[f.id])).length;
  return { done, total: shown.length };
}

type ApplyTarget = {
  owner_name: string | null; phone: string | null; city: string | null;
  baseline: Partial<Record<KpiKey, number | null>>;
  diagnosis: { notes?: Record<string, string>; baseline?: Partial<Record<KpiKey, { value: number | null; estimated: boolean }>>; baseline_locked_at?: string | null; [k: string]: unknown };
};

/**
 * ينقل إجابات الاستبيان للتشخيص: يعبّي الفاضي فقط، أو اللي لسه نفس قيمة الإرسال السابق
 * (يعني المستشارة ما عدّلته). خط الأساس المعتمد ما يتغيّر. يرجع الحقول المتغيّرة + ما نُقل.
 */
export function applyIntake(c: ApplyTarget, answers: Record<string, IntakeAnswer>, prev: Record<string, IntakeAnswer>) {
  const fields: Record<string, unknown> = {};
  const applied: Record<string, IntakeAnswer> = {};
  const same = (cur: unknown, id: string) => cur === null || cur === undefined || cur === "" || (id in prev && cur === prev[id]);
  const notes = { ...(c.diagnosis.notes ?? {}) };
  const baseline = { ...c.baseline };
  const estimated = { ...(c.diagnosis.baseline ?? {}) };
  let notesChanged = false;
  let baseChanged = false;
  const locked = !!c.diagnosis.baseline_locked_at;

  for (const f of INTAKE_FIELDS) {
    const v = answers[f.id];
    if (!isAnswered(v)) continue;
    if ("profile" in f && f.profile) {
      const cur = c[f.profile];
      if (same(cur, f.id)) { fields[f.profile] = String(v); applied[f.id] = String(v); }
      else if (prev[f.id] !== undefined) applied[f.id] = prev[f.id];
    }
    if ("note" in f && f.note) {
      const text = answerText(v);
      if (same(notes[f.note], f.id)) { notes[f.note] = text; applied[f.id] = text; notesChanged = true; }
      else if (prev[f.id] !== undefined) applied[f.id] = prev[f.id];
    }
    if (f.kind === "number" && f.kpi && typeof v === "number" && !locked) {
      if (same(baseline[f.kpi], f.id)) {
        baseline[f.kpi] = v; estimated[f.kpi] = { value: v, estimated: true }; applied[f.id] = v; baseChanged = true;
      } else if (prev[f.id] !== undefined) applied[f.id] = prev[f.id];
    }
  }
  if (baseChanged) fields.baseline = baseline;
  if (notesChanged || baseChanged) fields.diagnosis = { ...c.diagnosis, notes, baseline: estimated };
  return { fields, applied };
}

/** إجمالي التكاليف الشهرية من قسم التكاليف (الظاهرة حسب نوع النشاط فقط) + الهامش التقريبي مقابل الدخل. */
export function intakeCosts(answers: Record<string, IntakeAnswer>) {
  const fields = INTAKE_SECTIONS.find((s) => s.id === "costs")?.fields ?? [];
  const vals = fields.filter((f) => fieldVisible(f, answers)).map((f) => answers[f.id]).filter((v): v is number => typeof v === "number");
  if (!vals.length) return null;
  const total = vals.reduce((a, b) => a + b, 0);
  const revenue = typeof answers.revenue === "number" && answers.revenue > 0 ? answers.revenue : null;
  return { total, revenue, profit: revenue === null ? null : revenue - total, margin: revenue === null ? null : ((revenue - total) / revenue) * 100 };
}
