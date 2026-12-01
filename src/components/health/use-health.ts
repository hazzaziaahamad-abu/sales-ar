"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/health/db";
import { emptyHabits } from "@/lib/health/defaults";
import { addDays, parseSimulatedNow, riyadhClock, type RiyadhClock } from "@/lib/health/time";
import type { BodyLog, DailyHabits, HealthGoals, ScheduleBlock } from "@/lib/health/types";

/** ساعة الرياض — تتحدث كل ٣٠ ثانية. تدعم المحاكاة: ?at=2026-12-07T17:45 */
export function useRiyadhClock(): { clock: RiyadhClock; simulated: boolean } {
  const [state, setState] = useState<{ clock: RiyadhClock; simulated: boolean }>(() => ({ clock: riyadhClock(), simulated: false }));
  useEffect(() => {
    const sim = parseSimulatedNow(window.location.search);
    const startReal = Date.now();
    const tick = () => {
      const now = sim ? new Date(sim.getTime() + (Date.now() - startReal)) : new Date();
      setState({ clock: riyadhClock(now), simulated: !!sim });
    };
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  return state;
}

export const HABIT_DAYS = 60;

export function useHealthData() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { clock, simulated } = useRiyadhClock();
  const today = clock.ymd;
  const yesterday = useMemo(() => addDays(today, -1), [today]);
  /** آخر ٦٠ يوم من العادات — للـ streak ونسبة الالتزام. */
  const habitDates = useMemo(() => Array.from({ length: HABIT_DAYS }, (_, i) => addDays(today, -i)), [today]);

  const [goals, setGoals] = useState<HealthGoals | null>(null);
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const [habits, setHabits] = useState<Record<string, DailyHabits>>({});
  const [logs, setLogs] = useState<BodyLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const g = await db.loadGoals(userId);
      const [b, h, l] = await Promise.all([db.loadBlocks(userId), db.loadHabits(userId, habitDates), db.loadBodyLogs(userId)]);
      setGoals(g); setBlocks(b); setHabits(h); setLogs(l); setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [userId, habitDates]);
  useEffect(() => { reload(); }, [reload]);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    try { const r = await fn(); setError(null); return r; }
    catch (e) { setError((e as Error).message); return undefined; }
  }, []);

  const updateHabits = useCallback((date: string, patch: Partial<DailyHabits>) => {
    if (!userId) return;
    const next = { ...(habits[date] ?? emptyHabits(date)), ...patch, date };
    setHabits((prev) => ({ ...prev, [date]: next }));
    run(() => db.saveHabits(userId, next));
  }, [userId, run, habits]);

  const updateGoals = useCallback(async (patch: Partial<Omit<HealthGoals, "user_id">>) => {
    if (!userId) return;
    const g = await run(() => db.saveGoals(userId, patch));
    if (g) setGoals(g);
    return g;
  }, [userId, run]);

  const upsertBlock = useCallback(async (b: Omit<ScheduleBlock, "id"> & { id?: string }) => {
    if (!userId) return;
    const saved = await run(() => db.saveBlock(userId, b));
    if (saved) setBlocks((prev) => (b.id ? prev.map((x) => (x.id === saved.id ? saved : x)) : [...prev, saved]));
    return saved;
  }, [userId, run]);

  const removeBlock = useCallback(async (id: string) => {
    if (!userId) return;
    await run(() => db.deleteBlock(userId, id));
    setBlocks((prev) => prev.filter((x) => x.id !== id));
  }, [userId, run]);

  const resetBlocks = useCallback(async () => {
    if (!userId) return;
    const b = await run(() => db.resetSchedule(userId));
    if (b) setBlocks(b);
  }, [userId, run]);

  const addLog = useCallback(async (l: Omit<BodyLog, "id">) => {
    if (!userId) return;
    const saved = await run(() => db.saveBodyLog(userId, l));
    if (saved) setLogs((prev) => [...prev.filter((x) => x.date !== saved.date), saved].sort((a, b) => a.date.localeCompare(b.date)));
    return saved;
  }, [userId, run]);

  const removeLog = useCallback(async (id: string) => {
    if (!userId) return;
    await run(() => db.deleteBodyLog(userId, id));
    setLogs((prev) => prev.filter((x) => x.id !== id));
  }, [userId, run]);

  return {
    clock, simulated, today, yesterday, goals, blocks, habits, logs, loading, error,
    updateHabits, updateGoals, upsertBlock, removeBlock, resetBlocks, addLog, removeLog, reload,
  };
}

export type HealthData = ReturnType<typeof useHealthData>;
