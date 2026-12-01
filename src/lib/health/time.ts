// الوقت بتوقيت الرياض (UTC+3 ثابت، بدون توقيت صيفي).
const OFFSET = 3 * 3600_000;

export const WEEKDAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export interface RiyadhClock {
  ymd: string;      // YYYY-MM-DD
  weekday: number;  // 0=الأحد
  minutes: number;  // دقائق منذ منتصف الليل
}

export function riyadhClock(now: Date = new Date()): RiyadhClock {
  const s = new Date(now.getTime() + OFFSET);
  return {
    ymd: s.toISOString().slice(0, 10),
    weekday: s.getUTCDay(),
    minutes: s.getUTCHours() * 60 + s.getUTCMinutes(),
  };
}

/** "05:45" أو "05:45:00" ← 345 */
export function toMin(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** 345 ← "05:45" (يلف بعد ٢٤ ساعة) */
export function toHHMM(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** عرض عربي ١٢ ساعة: «٤:٠٠ م» */
export function fmtClock(minOrHHMM: number | string): string {
  const min = typeof minOrHHMM === "string" ? toMin(minOrHHMM) : minOrHHMM;
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const suffix = h24 < 12 ? "ص" : "م";
  return `${h.toLocaleString("ar-SA")}:${(m % 60).toLocaleString("ar-SA", { minimumIntegerDigits: 2 })} ${suffix}`;
}

export function weekdayOf(ymd: string): number {
  return new Date(`${ymd}T00:00:00Z`).getUTCDay();
}

export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** b − a بالأيام */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** آخر جمعة (أو اليوم لو جمعة). */
export function lastFriday(ymd: string): string {
  return addDays(ymd, -((weekdayOf(ymd) - 5 + 7) % 7));
}

export const fmtDateAr = (ymd: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("ar-SA-u-ca-gregory", { timeZone: "UTC", ...opts });

/**
 * وقت المحاكاة للاختبار: ?at=2026-12-07T17:45 (بتوقيت الرياض) في رابط الصفحة.
 * يرجع null لو ما فيه.
 */
export function parseSimulatedNow(search: string): Date | null {
  const at = new URLSearchParams(search).get("at");
  if (!at) return null;
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at}+03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
