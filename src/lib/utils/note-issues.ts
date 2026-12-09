/* Detects a contact problem (closed / no answer / wrong number) in a follow-up note. */
export type NoteIssue = "مقفل" | "لا يرد" | "رقم خطأ";
const ISSUE_PATTERNS: { label: NoteIssue; keys: string[] }[] = [
  { label: "رقم خطأ", keys: ["رقمخطا", "رقمغلط", "الرقمخطا", "الرقمغلط", "رقمغيرصحيح", "الرقمغيرصحيح", "رقمخاطي", "خارجالخدمه", "الرقمغيرمستخدم", "رقمغيرمستخدم", "غيرموجود"] },
  { label: "مقفل", keys: ["مقفل", "مقفول", "مغلق", "مسكر", "مطفي", "مطفا", "مغلوق", "خارجالتغطيه", "خارجنطاقالتغطيه", "غيرمتاح", "لايمكنالاتصال", "لايمكنالوصول"] },
  { label: "لا يرد", keys: ["مايرد", "لايرد", "لميرد", "مارد", "ماردوا", "مايردون", "لايجيب", "مايجاوب", "لايجاوب", "مايرفع", "عدمالرد", "بدونرد", "لاتوجداستجابه", "مافيرد", "ماحدرد", "محدرد", "ولاحدرد", "لاحدرد", "لايوجدرد", "مايوجدرد", "مافيهرد", "لاردود", "ماتمالرد", "لميتمالرد", "لاتوجداجابه", "يقطعالاتصال", "قطعالاتصال", "يقطعالخط", "قطعالخط", "يسكرالخط", "سكرالخط", "يقفلالخط", "قفلالخط", "يرفضالمكالمه", "رفضالمكالمه", "يرفضالاتصال", "رفضالاتصال", "يكنسلالمكالمه", "كنسلالمكالمه", "يطنش", "مشغول", "noanswer"] },
];
function normalizeArabic(t: string): string {
  return t
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ئ|ؤ/g, "ي")
    .replace(/\s+/g, "");
}
export function detectNoteIssue(note?: string): NoteIssue | null {
  if (!note) return null;
  const n = normalizeArabic(note);
  for (const p of ISSUE_PATTERNS) {
    if (p.keys.some((k) => n.includes(k))) return p.label;
  }
  return null;
}
