// البند 6: أوقات الشفت لكل موظف — تُضبط من «مركز مهام اليوم ← الفريق وأيام العمل»
// وتُستخدم في «فجوات التسجيل» و«آخر يوم عمل». منطق مشترك (عميل + خادم) بدون أي عميل Supabase.

export interface Shift {
  /** HH:MM بتوقيت الرياض */
  start: string;
  /** HH:MM — لو أصغر من البداية فالشفت يعبر منتصف الليل (مثل 17:00 → 01:00) */
  end: string;
  /** أيام الدوام (0=الأحد … 6=السبت) */
  days: number[];
}

export interface ShiftConfig {
  default: Shift;
  /** استثناءات لكل موظف (بالاسم كما في سجلات الصفقات/التذاكر) */
  byName: Record<string, Shift>;
  /** دقائق بدون تسجيل داخل الشفت قبل «تأخير» */
  warnMin: number;
  /** دقائق بدون تسجيل داخل الشفت قبل «فجوة حرجة» */
  badMin: number;
}

export const SHIFTS_SETTING_KEY = "employee_shifts";

/** نفس الافتراضات اللي كانت ثابتة في الصفحة (٩–٥، وعلي مسائي) لين يعدّلها المدير */
export const DEFAULT_SHIFT_CONFIG: ShiftConfig = {
  default: { start: "09:00", end: "17:00", days: [0, 1, 2, 3, 4] },
  byName: { علي: { start: "17:00", end: "01:00", days: [0, 1, 2, 3, 4] } },
  warnMin: 120,
  badMin: 240,
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const RIYADH_MS = 3 * 3600000;
const DAY_MS = 86400000;

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

function cleanShift(v: unknown, fallback: Shift): Shift {
  const s = (v ?? {}) as Partial<Shift>;
  const days = Array.isArray(s.days) ? [...new Set(s.days.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : fallback.days;
  return {
    start: typeof s.start === "string" && HHMM.test(s.start) ? s.start : fallback.start,
    end: typeof s.end === "string" && HHMM.test(s.end) ? s.end : fallback.end,
    days: days.length ? days : fallback.days,
  };
}

/** ينظّف إعداد الشفتات (من قاعدة البيانات أو من طلب المدير) */
export function parseShiftConfig(v: unknown, workDays?: number[]): ShiftConfig {
  const raw = (v ?? {}) as Partial<ShiftConfig>;
  const base: Shift = { ...DEFAULT_SHIFT_CONFIG.default, days: workDays?.length ? workDays : DEFAULT_SHIFT_CONFIG.default.days };
  const def = cleanShift(raw.default, base);
  const byName: Record<string, Shift> = {};
  const src = raw.byName && typeof raw.byName === "object" ? raw.byName : v ? {} : DEFAULT_SHIFT_CONFIG.byName;
  for (const [name, s] of Object.entries(src)) {
    const k = name.trim();
    if (k) byName[k] = cleanShift(s, def);
  }
  const warn = Number(raw.warnMin), bad = Number(raw.badMin);
  const warnMin = Number.isFinite(warn) && warn >= 5 ? Math.round(warn) : DEFAULT_SHIFT_CONFIG.warnMin;
  const badMin = Number.isFinite(bad) && bad > warnMin ? Math.round(bad) : Math.max(warnMin + 30, DEFAULT_SHIFT_CONFIG.badMin);
  return { default: def, byName, warnMin, badMin };
}

/** شفت الموظف: الاستثناء بالاسم الكامل، ثم بالاسم الأول، وإلا الافتراضي */
export function shiftFor(name: string | null | undefined, cfg: ShiftConfig): Shift {
  const n = (name ?? "").trim();
  if (cfg.byName[n]) return cfg.byName[n];
  const first = n.split(/\s+/)[0];
  for (const [k, s] of Object.entries(cfg.byName)) if (k.split(/\s+/)[0] === first && first) return s;
  return cfg.default;
}

/** تاريخ الرياض YYYY-MM-DD ويوم الأسبوع ودقائق اليوم */
function riyadhParts(t: Date) {
  const s = new Date(t.getTime() + RIYADH_MS);
  return { ymd: s.toISOString().slice(0, 10), dow: s.getUTCDay(), min: s.getUTCHours() * 60 + s.getUTCMinutes() };
}
/** لحظة HH:MM لتاريخ رياض معيّن */
function riyadhAt(ymd: string, min: number): Date {
  return new Date(new Date(`${ymd}T00:00:00Z`).getTime() - RIYADH_MS + min * 60000);
}

/**
 * نافذة الشفت الحالية: هل الموظف داخل شفته الآن، ومتى بدأ الشفت (لو داخله، أو آخر شفت اليوم لو انتهى).
 * الشفت العابر لمنتصف الليل يتبع يوم بدايته.
 */
export function shiftWindow(shift: Shift, now = new Date()): { onShift: boolean; start: Date | null; end: Date | null } {
  const sMin = toMin(shift.start), eMin = toMin(shift.end);
  const overnight = eMin <= sMin;
  const p = riyadhParts(now);
  // شفت بدأ اليوم
  if (shift.days.includes(p.dow) && p.min >= sMin && (overnight || p.min < eMin)) {
    return { onShift: true, start: riyadhAt(p.ymd, sMin), end: riyadhAt(p.ymd, overnight ? eMin + 1440 : eMin) };
  }
  // شفت مسائي بدأ أمس وما خلص
  if (overnight && p.min < eMin) {
    const y = riyadhParts(new Date(now.getTime() - DAY_MS));
    if (shift.days.includes(y.dow)) return { onShift: true, start: riyadhAt(y.ymd, sMin), end: riyadhAt(p.ymd, eMin) };
  }
  // خارج الشفت: نرجع شفت اليوم المنتهي (لو كان يوم دوام) عشان نعرض آخر تسجيل فيه
  if (shift.days.includes(p.dow) && p.min >= (overnight ? sMin : eMin)) {
    return { onShift: false, start: riyadhAt(p.ymd, sMin), end: riyadhAt(p.ymd, overnight ? eMin + 1440 : eMin) };
  }
  return { onShift: false, start: null, end: null };
}

/** هل اللحظة داخل ساعات الشفت (للتسجيلات «خارج الشفت») */
export function inShiftHours(shift: Shift, t: Date): boolean {
  const sMin = toMin(shift.start), eMin = toMin(shift.end);
  const p = riyadhParts(t);
  if (eMin > sMin) return shift.days.includes(p.dow) && p.min >= sMin && p.min < eMin;
  if (p.min >= sMin) return shift.days.includes(p.dow);
  if (p.min < eMin) return shift.days.includes(riyadhParts(new Date(t.getTime() - DAY_MS)).dow);
  return false;
}

const AR = (x: number) => x.toLocaleString("ar-SA");
export function fmtHHMM(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const h12 = h % 12 || 12;
  return `${AR(h12)}:${String(m).padStart(2, "0").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d])} ${h < 12 ? "ص" : "م"}`;
}
export const shiftLabel = (s: Shift) => `${fmtHHMM(s.start)} – ${fmtHHMM(s.end)}`;
