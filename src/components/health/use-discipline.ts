"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/health/discipline-db";
import { PERSONAL_TASKS_CHANGED_EVENT, getFocusSession, startFocus } from "@/lib/focus-session";
import { addDays } from "@/lib/health/time";
import type { DailyReview, PersonalTask, PostponeReason } from "@/lib/health/types";
import { HABIT_DAYS } from "./use-health";

export function useDisciplineData(today: string) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const since = useMemo(() => addDays(today, -(HABIT_DAYS - 1)), [today]);
  const [snap, setSnap] = useState<db.DisciplineSnapshot>({ tasks: [], priorities: [], focus: [], logs: [], reviews: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!userId) return;
    try { setSnap(await db.loadDiscipline(userId, since)); setError(null); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [userId, since]);

  useEffect(() => {
    reload();
    window.addEventListener(PERSONAL_TASKS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(PERSONAL_TASKS_CHANGED_EVENT, reload);
  }, [reload]);

  /** يشغّل عملية ثم يعيد التحميل (المصدر الوحيد للحقيقة = القاعدة). */
  const act = useCallback(async (fn: (uid: string) => Promise<unknown>) => {
    if (!userId) return false;
    try { await fn(userId); await reload(); return true; }
    catch (e) { setError((e as Error).message); return false; }
  }, [userId, reload]);

  const tasksById = useMemo(() => new Map(snap.tasks.map((t) => [t.id, t])), [snap.tasks]);

  const addTask = (title: string, opts: { quick?: boolean; planned_for?: string | null; parent_id?: string | null; rank?: number; rankDate?: string } = {}) =>
    act(async (uid) => {
      const t = await db.createTask(uid, { title, quick: opts.quick, parent_id: opts.parent_id, planned_for: opts.planned_for === undefined ? today : opts.planned_for });
      if (opts.rank) await db.setPriority(uid, opts.rankDate ?? today, opts.rank, t.id);
    });

  const setDone = (t: PersonalTask, done: boolean) => act(async (uid) => {
    await db.updateTask(uid, t.id, { done_at: done ? new Date().toISOString() : null });
    // آخر قطعة منجزة ← المهمة الأم منجزة تلقائياً
    if (done && t.parent_id) {
      const siblings = snap.tasks.filter((x) => x.parent_id === t.parent_id && x.id !== t.id);
      if (siblings.every((x) => x.done_at)) await db.updateTask(uid, t.parent_id, { done_at: new Date().toISOString() });
    }
  });

  const removeTask = (t: PersonalTask) => act((uid) => db.deleteTask(uid, t.id));
  const pickPriority = (rank: number, taskId: string, date = today) => act((uid) => db.setPriority(uid, date, rank, taskId));
  const unpickPriority = (rank: number, date = today) => act((uid) => db.clearPriority(uid, date, rank));

  const postpone = (t: PersonalTask, reason: PostponeReason, to: string) => act(async (uid) => {
    await db.logPostpone(uid, { task_id: t.id, reason, postponed_to: to, split_into: null });
    await db.updateTask(uid, t.id, { planned_for: to, postpone_count: t.postpone_count + 1 });
  });

  /** «قطع البيتزا»: القطع تصير مهام فرعية لليوم، والمهمة الأم تبقى. */
  const split = (t: PersonalTask, reason: PostponeReason, pieces: string[]) => act(async (uid) => {
    const clean = pieces.map((p) => p.trim()).filter(Boolean);
    await db.logPostpone(uid, { task_id: t.id, reason, postponed_to: null, split_into: clean });
    for (const p of clean) await db.createTask(uid, { title: p, parent_id: t.id, planned_for: t.planned_for && t.planned_for > today ? t.planned_for : today });
  });

  /** «ابدأ الحين»: يسجّل الجلسة ويفتح مؤقت التركيز العام. */
  const startNow = async (t: PersonalTask, minutes: number) => {
    if (!userId) return;
    if (getFocusSession()) { setError("فيه جلسة تركيز شغّالة — أنهها أول"); return; }
    try {
      const row = await db.startFocusRow(userId, t.id, minutes);
      startFocus({ sliceId: row.id, title: t.title, parent: "", kind: minutes >= 45 ? "deep" : "shallow", space: "work", minutes, personal: { userId, taskId: t.id } });
    } catch (e) { setError((e as Error).message); }
  };

  /** المراجعة المسائية + «أهم مهمة لبكرة» تنحط تلقائياً في خانة ١ لبكرة. */
  const saveReview = (r: DailyReview) => act(async (uid) => {
    await db.saveReview(uid, r);
    const title = r.tomorrow_top.trim();
    if (!title) return;
    const tomorrow = addDays(r.date, 1);
    const existing = snap.priorities.find((p) => p.date === tomorrow && p.rank === 1);
    const cur = existing ? tasksById.get(existing.task_id) : undefined;
    if (cur?.title === title) return;
    const t = await db.createTask(uid, { title, planned_for: tomorrow });
    await db.setPriority(uid, tomorrow, 1, t.id);
  });

  return { ...snap, tasksById, loading, error, setError, reload, addTask, setDone, removeTask, pickPriority, unpickPriority, postpone, split, startNow, saveReview };
}

export type DisciplineData = ReturnType<typeof useDisciplineData>;
