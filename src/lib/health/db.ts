// قراءة/كتابة «صحتي وانضباطي» من المتصفح — محمية بـ RLS (is_owner() and user_id = auth.uid()).
import { createClient } from "@/lib/supabase/client";
import { defaultScheduleRows, emptyHabits } from "./defaults";
import type { BodyLog, DailyHabits, HealthGoals, ScheduleBlock } from "./types";
import { BLOCK_COLS, HABIT_COLS, rowToBlock, rowToGoals } from "./mappers";


function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
/** مثل check لكن للعمليات اللي ترجع صف واحد إلزامياً (.single()). */
function one<R extends { data: unknown; error: { message: string } | null }>(res: R): NonNullable<R["data"]> {
  const d = check(res);
  if (d == null) throw new Error("لم يُرجع الخادم بيانات");
  return d as NonNullable<R["data"]>;
}

/** الأهداف — ولو ما فيه صف (مالك جديد) ننشئ الافتراضي + الجدول. */
export async function loadGoals(userId: string): Promise<HealthGoals> {
  const sb = createClient();
  const row = check(await sb.from("health_goals").select("*").eq("user_id", userId).maybeSingle());
  if (row) return rowToGoals(row);
  const created = one(await sb.from("health_goals").insert({ user_id: userId }).select("*").single());
  const { count } = await sb.from("schedule_blocks").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (!count) await resetSchedule(userId);
  return rowToGoals(created);
}

export async function saveGoals(userId: string, patch: Partial<Omit<HealthGoals, "user_id">>): Promise<HealthGoals> {
  const sb = createClient();
  return rowToGoals(one(await sb.from("health_goals").update(patch).eq("user_id", userId).select("*").single()));
}

export async function loadBlocks(userId: string): Promise<ScheduleBlock[]> {
  const sb = createClient();
  const rows = check(await sb.from("schedule_blocks").select(BLOCK_COLS).eq("user_id", userId).order("weekday").order("start_time"));
  return (rows ?? []).map(rowToBlock);
}

export async function saveBlock(userId: string, b: Omit<ScheduleBlock, "id"> & { id?: string }): Promise<ScheduleBlock> {
  const sb = createClient();
  const payload = { ...b, user_id: userId, end_time: b.end_time || null };
  const q = b.id
    ? sb.from("schedule_blocks").update(payload).eq("id", b.id).eq("user_id", userId)
    : sb.from("schedule_blocks").insert(payload);
  return rowToBlock(one(await q.select(BLOCK_COLS).single()));
}

export async function deleteBlock(userId: string, id: string): Promise<void> {
  check(await createClient().from("schedule_blocks").delete().eq("id", id).eq("user_id", userId));
}

/** يمسح الجدول ويرجّع النسختين الافتراضيتين. */
export async function resetSchedule(userId: string): Promise<ScheduleBlock[]> {
  const sb = createClient();
  check(await sb.from("schedule_blocks").delete().eq("user_id", userId));
  const rows = check(await sb.from("schedule_blocks").insert(defaultScheduleRows().map((r) => ({ ...r, user_id: userId }))).select(BLOCK_COLS));
  return (rows ?? []).map(rowToBlock);
}

export async function loadHabits(userId: string, dates: string[]): Promise<Record<string, DailyHabits>> {
  const sb = createClient();
  const sorted = [...dates].sort();
  const rows = check(await sb.from("daily_habits").select(HABIT_COLS).eq("user_id", userId)
    .gte("date", sorted[0]).lte("date", sorted[sorted.length - 1]));
  const out: Record<string, DailyHabits> = {};
  for (const d of dates) out[d] = emptyHabits(d);
  for (const r of rows ?? []) out[r.date] = { ...(r as DailyHabits), steps: Number(r.steps) };
  return out;
}

export async function saveHabits(userId: string, h: DailyHabits): Promise<void> {
  check(await createClient().from("daily_habits").upsert({ ...h, user_id: userId }, { onConflict: "user_id,date" }));
}

export async function loadBodyLogs(userId: string): Promise<BodyLog[]> {
  const sb = createClient();
  const rows = check(await sb.from("body_logs").select("id, date, weight, waist").eq("user_id", userId).order("date"));
  return (rows ?? []).map((r) => ({ id: r.id, date: r.date, weight: Number(r.weight), waist: r.waist == null ? null : Number(r.waist) }));
}

export async function saveBodyLog(userId: string, l: Omit<BodyLog, "id">): Promise<BodyLog> {
  const sb = createClient();
  const r = one(await sb.from("body_logs").upsert({ ...l, user_id: userId }, { onConflict: "user_id,date" }).select("id, date, weight, waist").single());
  return { id: r.id, date: r.date, weight: Number(r.weight), waist: r.waist == null ? null : Number(r.waist) };
}

export async function deleteBodyLog(userId: string, id: string): Promise<void> {
  check(await createClient().from("body_logs").delete().eq("id", id).eq("user_id", userId));
}
