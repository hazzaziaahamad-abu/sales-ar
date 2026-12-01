// أوقات الصمت — دالة نقية واحدة يستخدمها المدرب وإشعارات التطبيق والحالة للفريق.
//   - أثناء أي بلوك protected (وقت الأسرة) ← صمت حتى نهاية البلوك
//   - بعد ٢١:٣٠ وحتى الاستيقاظ ← صمت حتى الصباح
// الاستثناء الوحيد: التصعيدات «العاجلة» (يقرره المستدعي).
import type { ScheduleBlock } from "./types";
import { inProtectedBlock } from "./progression";
import { addDays, riyadhClock, toHHMM, toMin } from "./time";

export const QUIET_FROM_MIN = 21 * 60 + 30;

/** تاريخ (YYYY-MM-DD) + دقائق بتوقيت الرياض ← Date. */
export function riyadhDate(ymd: string, minutes: number): Date {
  const extra = Math.floor(minutes / 1440);
  return new Date(`${addDays(ymd, extra)}T${toHHMM(minutes)}:00+03:00`);
}

export interface QuietState {
  quiet: boolean;
  reason: "protected" | "night" | null;
  blockTitle: string | null;
  /** متى ينتهي الصمت (أول لحظة يُسمح فيها بالإرسال). null لو ما فيه صمت. */
  until: Date | null;
}

function single(blocks: ScheduleBlock[], wakeTime: string, now: Date): QuietState {
  const c = riyadhClock(now);
  const wake = toMin(wakeTime);
  if (c.minutes >= QUIET_FROM_MIN) return { quiet: true, reason: "night", blockTitle: null, until: riyadhDate(addDays(c.ymd, 1), wake) };
  if (c.minutes < wake) return { quiet: true, reason: "night", blockTitle: null, until: riyadhDate(c.ymd, wake) };
  const b = inProtectedBlock(blocks, c.weekday, c.minutes);
  if (b) {
    const end = b.end_time ? toMin(b.end_time) || 1440 : 1440;
    const until = end >= QUIET_FROM_MIN ? riyadhDate(addDays(c.ymd, 1), wake) : riyadhDate(c.ymd, end);
    return { quiet: true, reason: "protected", blockTitle: b.title, until };
  }
  return { quiet: false, reason: null, blockTitle: null, until: null };
}

/** حالة الصمت الآن — ونهاية الصمت الفعلية (لو بلوكين محميين ورا بعض نكمل للي بعده). */
export function quietAt(blocks: ScheduleBlock[], wakeTime: string, now: Date): QuietState {
  const first = single(blocks, wakeTime, now);
  let until = first.until;
  for (let i = 0; until && i < 4; i++) {
    const next = single(blocks, wakeTime, until);
    if (!next.quiet || !next.until || next.until <= until) break;
    until = next.until;
  }
  return { ...first, until };
}
