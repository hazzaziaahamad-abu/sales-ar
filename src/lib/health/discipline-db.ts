// قراءة/كتابة «الانضباط» — RLS: is_owner() and user_id = auth.uid().
import { createClient } from "@/lib/supabase/client";
import type { DailyPriority, DailyReview, FocusSessionRow, PersonalTask, PostponeReason, ProcrastinationEntry } from "./types";

const TASK_COLS = "id, title, quick, parent_id, planned_for, done_at, postpone_count, created_at";
const FOCUS_COLS = "id, task_id, started_at, ended_at, planned_minutes, actual_minutes, completed";
const LOG_COLS = "id, task_id, reason, postponed_at, postponed_to, split_into";

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
function one<R extends { data: unknown; error: { message: string } | null }>(res: R): NonNullable<R["data"]> {
  const d = check(res);
  if (d == null) throw new Error("لم يُرجع الخادم بيانات");
  return d as NonNullable<R["data"]>;
}

export interface DisciplineSnapshot {
  tasks: PersonalTask[];
  priorities: DailyPriority[];
  focus: FocusSessionRow[];
  logs: ProcrastinationEntry[];
  reviews: Record<string, DailyReview>;
}

/**
 * المهام: كل المفتوحة + المنجزة من `since` (للـ streak والمراجعة).
 * الأولويات والمراجعات وسجل التأجيل والتركيز: من `since`.
 */
export async function loadDiscipline(userId: string, since: string): Promise<DisciplineSnapshot> {
  const sb = createClient();
  const sinceTs = `${since}T00:00:00+03:00`;
  const [open, done, prios, focus, logs, reviews] = await Promise.all([
    sb.from("personal_tasks").select(TASK_COLS).eq("user_id", userId).is("done_at", null).order("created_at"),
    sb.from("personal_tasks").select(TASK_COLS).eq("user_id", userId).gte("done_at", sinceTs).order("done_at"),
    sb.from("daily_priorities").select("date, rank, task_id").eq("user_id", userId).gte("date", since),
    sb.from("focus_sessions").select(FOCUS_COLS).eq("user_id", userId).gte("started_at", sinceTs).order("started_at"),
    sb.from("procrastination_log").select(LOG_COLS).eq("user_id", userId).gte("postponed_at", sinceTs).order("postponed_at"),
    sb.from("daily_reviews").select("date, done_text, postponed_text, why, tomorrow_top").eq("user_id", userId).gte("date", since),
  ]);
  const tasks = [...(check(open) ?? []), ...(check(done) ?? [])] as PersonalTask[];
  // أولويات تشير لمهام منجزة قبل `since` — نجيبها عشان ما تضيع
  const p = (check(prios) ?? []) as DailyPriority[];
  const known = new Set(tasks.map((t) => t.id));
  const missing = [...new Set(p.map((x) => x.task_id).filter((id) => !known.has(id)))];
  if (missing.length) tasks.push(...((check(await sb.from("personal_tasks").select(TASK_COLS).in("id", missing)) ?? []) as PersonalTask[]));
  const rv: Record<string, DailyReview> = {};
  for (const r of check(reviews) ?? []) rv[r.date] = { date: r.date, done_text: r.done_text ?? "", postponed_text: r.postponed_text ?? "", why: r.why ?? "", tomorrow_top: r.tomorrow_top ?? "" };
  return {
    tasks,
    priorities: p,
    focus: (check(focus) ?? []) as FocusSessionRow[],
    logs: (check(logs) ?? []).map((l) => ({ ...l, split_into: Array.isArray(l.split_into) ? (l.split_into as string[]) : null })) as ProcrastinationEntry[],
    reviews: rv,
  };
}

export async function createTask(userId: string, t: { title: string; quick?: boolean; parent_id?: string | null; planned_for: string | null }): Promise<PersonalTask> {
  return one(await createClient().from("personal_tasks")
    .insert({ user_id: userId, title: t.title.trim(), quick: !!t.quick, parent_id: t.parent_id ?? null, planned_for: t.planned_for })
    .select(TASK_COLS).single()) as PersonalTask;
}

export async function updateTask(userId: string, id: string, patch: Partial<Pick<PersonalTask, "title" | "quick" | "planned_for" | "done_at" | "postpone_count">>): Promise<PersonalTask> {
  return one(await createClient().from("personal_tasks").update(patch).eq("id", id).eq("user_id", userId).select(TASK_COLS).single()) as PersonalTask;
}

export async function deleteTask(userId: string, id: string): Promise<void> {
  check(await createClient().from("personal_tasks").delete().eq("id", id).eq("user_id", userId));
}

/** يضع مهمة في خانة (date, rank) — يستبدل أي مهمة كانت فيها، ويشيلها من خانة ثانية بنفس اليوم. */
export async function setPriority(userId: string, date: string, rank: number, taskId: string): Promise<void> {
  const sb = createClient();
  check(await sb.from("daily_priorities").delete().eq("user_id", userId).eq("date", date).or(`rank.eq.${rank},task_id.eq.${taskId}`));
  check(await sb.from("daily_priorities").insert({ user_id: userId, date, rank, task_id: taskId }));
}

export async function clearPriority(userId: string, date: string, rank: number): Promise<void> {
  check(await createClient().from("daily_priorities").delete().eq("user_id", userId).eq("date", date).eq("rank", rank));
}

export async function logPostpone(userId: string, e: { task_id: string; reason: PostponeReason; postponed_to: string | null; split_into: string[] | null }): Promise<ProcrastinationEntry> {
  const r = one(await createClient().from("procrastination_log").insert({ user_id: userId, ...e }).select(LOG_COLS).single());
  return { ...(r as ProcrastinationEntry), split_into: e.split_into };
}

export async function startFocusRow(userId: string, taskId: string, minutes: number): Promise<FocusSessionRow> {
  return one(await createClient().from("focus_sessions")
    .insert({ user_id: userId, task_id: taskId, planned_minutes: minutes }).select(FOCUS_COLS).single()) as FocusSessionRow;
}

export async function endFocusRow(userId: string, id: string, actualMinutes: number, completed: boolean): Promise<void> {
  check(await createClient().from("focus_sessions")
    .update({ ended_at: new Date().toISOString(), actual_minutes: actualMinutes, completed }).eq("id", id).eq("user_id", userId));
}

export async function saveReview(userId: string, r: DailyReview): Promise<void> {
  check(await createClient().from("daily_reviews").upsert({ ...r, user_id: userId }, { onConflict: "user_id,date" }));
}
