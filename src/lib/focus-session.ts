"use client";

// «وضع التركيز» — جلسة واحدة نشطة محفوظة في المتصفح (تصمد أمام التحديث والتنقل بين الصفحات).
// أثناء الجلسة تتأجل التذكيرات والإشعارات (FocusGate) وترجع بعد انتهائها.

import { useSyncExternalStore } from "react";
import type { SliceKind, SliceSpace } from "@/lib/focus-slices";
import { schedulePush } from "@/lib/push-client";

export interface FocusSession {
  sliceId: string;
  title: string;
  parent: string;
  kind: SliceKind;
  space: SliceSpace;
  /** مدة الجلسة المخططة بالدقائق. */
  minutes: number;
  startedAt: number;
  /** وقت الإيقاف المؤقت الحالي (null = شغّالة) ومجموع دقائق الإيقاف السابقة بالملّي ثانية. */
  pausedAt: number | null;
  pausedMs: number;
  /**
   * «صحتي وانضباطي»: جلسة «ابدأ الحين» لمهمة شخصية — sliceId هنا = معرّف صف focus_sessions،
   * والإنهاء يكتب في focus_sessions/personal_tasks بدل /api/focus-slices.
   */
  personal?: { userId: string; taskId: string };
  /** «مكتب الإنجاز»: sliceId = معرّف مهمة manager_tasks، والإنهاء يكتب في /api/manager-tasks. */
  manager?: boolean;
}

/** يُطلق بعد إنهاء جلسة مهمة من «مكتب الإنجاز» — الصفحة تعيد التحميل. */
export const MANAGER_TASKS_CHANGED_EVENT = "cc-manager-tasks-changed";

/** يُطلق بعد إنهاء جلسة مهمة شخصية — تبويب الانضباط يعيد التحميل. */
export const PERSONAL_TASKS_CHANGED_EVENT = "cc-personal-tasks-changed";

/** المدة الافتراضية: ٩٠ د للعميقة و١٥ د للسطحية. */
export const DEFAULT_MINUTES: Record<SliceKind, number> = { deep: 90, shallow: 15 };
export const MINUTE_PRESETS = [15, 25, 45, 60, 90, 120];

const KEY = "cc_focus_session";
const EVENT = "cc-focus-change";
/** يُطلق بعد تعديل شريحة من وضع التركيز — قوائم الشرائح تعيد التحميل. */
export const SLICES_CHANGED_EVENT = "cc-focus-slices-changed";

let cachedRaw: string | null | undefined;
let cached: FocusSession | null = null;

function read(): FocusSession | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* ignore */ }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try { cached = raw ? (JSON.parse(raw) as FocusSession) : null; } catch { cached = null; }
  return cached;
}

/** إشعار جوال «انتهى وقت التركيز» في وقت نهاية الجلسة — يوصل والجوال مقفل. الإيقاف المؤقت يلغيه. */
function syncFocusPush(s: FocusSession | null) {
  if (!s || s.pausedAt) return schedulePush("focus", null);
  schedulePush("focus", s.startedAt + s.pausedMs + s.minutes * 60_000, {
    title: "⏰ انتهى وقت التركيز",
    body: `${s.title} — أنجزتها؟ افتح وعلّمها`,
    url: s.personal ? "/health-discipline" : s.manager ? "/focus-desk" : s.space === "work" ? "/work" : "/ideas",
  });
}

function write(s: FocusSession | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}

export const getFocusSession = () => (typeof window === "undefined" ? null : read());
export const isFocusActive = () => !!getFocusSession();

export function startFocus(s: Omit<FocusSession, "startedAt" | "pausedAt" | "pausedMs">) {
  const next = { ...s, startedAt: Date.now(), pausedAt: null, pausedMs: 0 };
  write(next);
  syncFocusPush(next);
}
export function updateFocus(patch: Partial<FocusSession>) {
  const cur = read();
  if (!cur) return;
  const next = { ...cur, ...patch };
  write(next);
  if ("minutes" in patch || "pausedAt" in patch) syncFocusPush(next);
}
export function endFocus() {
  write(null);
  syncFocusPush(null);
}

/** الوقت المنقضي فعلياً (بدون فترات الإيقاف) بالملّي ثانية. */
export function elapsedMs(s: FocusSession, now = Date.now()) {
  const pausedNow = s.pausedAt ? now - s.pausedAt : 0;
  return Math.max(0, now - s.startedAt - s.pausedMs - pausedNow);
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) cb(); };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useFocusSession(): FocusSession | null {
  return useSyncExternalStore(subscribe, getFocusSession, () => null);
}
export const useFocusActive = () => !!useFocusSession();
