// الجوالات مخزّنة بصيغ مختلفة (05… / 5… / +966 5…) وبعضها فيه مسافات خاصة ورموز
// اتجاه غير مرئية من النسخ، فمقارنتها كنص تفشل. هنا نقارن الأرقام فقط.

const MIN_PHONE_DIGITS = 7;

function digitsOf(value: string | null | undefined): string {
  return (value || "")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\D/g, "");
}

/** أرقام الجوال الأساسية (آخر 9 بدون المقدمة)، أو "" إذا البحث ليس رقم جوال. */
export function phoneSearchCore(query: string): string {
  if (/\p{L}/u.test(query)) return "";
  const digits = digitsOf(query);
  const core = digits.length > 9 ? digits.slice(-9) : digits.replace(/^0+/, "");
  return core.length >= MIN_PHONE_DIGITS ? core : "";
}

/** نمط ilike يتجاهل أي رموز بين الأرقام. أوسع من المطلوب — صفِّ النتائج بـ phoneMatchesCore. */
export function phoneLikePattern(core: string): string {
  return `%${core.split("").join("%")}%`;
}

export function phoneMatchesCore(phone: string | null | undefined, core: string): boolean {
  return core !== "" && digitsOf(phone).includes(core);
}
