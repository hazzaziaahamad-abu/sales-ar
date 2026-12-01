// «المدرب» على الخادم: يجمع البيانات، يقرر المستحق، يحترم أوقات الصمت، ويرسل (داخل التطبيق + واتساب).
// خادم فقط — يستخدم service role.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendPushToUser } from "@/lib/push";
import { sendTextFromOrg, isWaConfigured } from "@/lib/wa/client";
import { BLOCK_COLS, HABIT_COLS, LOG_COLS, TASK_COLS, rowToBlock, rowToGoals } from "./mappers";
import { dueMessages, type CoachState, type PlannedMessage } from "./coach-plan";
import { emptyHabits } from "./defaults";
import { quietAt } from "./quiet";
import { addDays, riyadhClock } from "./time";
import type { BodyLog, DailyHabits, DailyPriority, PersonalTask, ProcrastinationEntry } from "./types";

export type Channel = "in_app" | "whatsapp";
const CHANNELS: Channel[] = ["in_app", "whatsapp"];
const PROD_URL = "https://sales-ar-seven.vercel.app";

export function appUrl(path: string): string {
  const base = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || PROD_URL).replace(/\/+$/, "");
  return `${base.includes("localhost") ? PROD_URL : base}${path}`;
}

export interface Owner { id: string; orgId: string; name: string; phone: string | null }

/** المالك/الملّاك: سوبر أدمن نشط عنده health_goals. */
export async function listOwners(userId?: string): Promise<Owner[]> {
  let q = supabaseAdmin.from("health_goals").select("user_id, whatsapp_phone");
  if (userId) q = q.eq("user_id", userId);
  const { data: goals } = await q;
  if (!goals?.length) return [];
  const { data: profiles } = await supabaseAdmin.from("user_profiles")
    .select("id, org_id, name, is_super_admin, is_active").in("id", goals.map((g) => g.user_id));
  return (profiles ?? [])
    .filter((p) => p.is_super_admin && p.is_active !== false)
    .map((p) => ({ id: p.id, orgId: String(p.org_id), name: p.name ?? "", phone: goals.find((g) => g.user_id === p.id)?.whatsapp_phone ?? null }));
}

export async function loadCoachState(userId: string, today: string): Promise<CoachState | null> {
  const since = addDays(today, -59);
  const sinceTs = `${since}T00:00:00+03:00`;
  const [g, b, h, p, open, done, l, bl] = await Promise.all([
    supabaseAdmin.from("health_goals").select("*").eq("user_id", userId).maybeSingle(),
    supabaseAdmin.from("schedule_blocks").select(BLOCK_COLS).eq("user_id", userId),
    supabaseAdmin.from("daily_habits").select(HABIT_COLS).eq("user_id", userId).gte("date", since),
    supabaseAdmin.from("daily_priorities").select("date, rank, task_id").eq("user_id", userId).gte("date", since),
    supabaseAdmin.from("personal_tasks").select(TASK_COLS).eq("user_id", userId).is("done_at", null),
    supabaseAdmin.from("personal_tasks").select(TASK_COLS).eq("user_id", userId).gte("done_at", sinceTs),
    supabaseAdmin.from("procrastination_log").select(LOG_COLS).eq("user_id", userId).gte("postponed_at", sinceTs),
    supabaseAdmin.from("body_logs").select("id, date, weight, waist").eq("user_id", userId).order("date"),
  ]);
  if (!g.data) return null;
  const habits: Record<string, DailyHabits> = {};
  for (const r of h.data ?? []) habits[r.date] = { ...emptyHabits(r.date), ...(r as DailyHabits), steps: Number(r.steps) };
  return {
    goals: rowToGoals(g.data),
    blocks: (b.data ?? []).map(rowToBlock),
    habits,
    priorities: (p.data ?? []) as DailyPriority[],
    tasks: [...(open.data ?? []), ...(done.data ?? [])] as PersonalTask[],
    logs: (l.data ?? []) as ProcrastinationEntry[],
    bodyLogs: (bl.data ?? []).map((r) => ({ id: r.id, date: r.date, weight: Number(r.weight), waist: r.waist == null ? null : Number(r.waist) })) as BodyLog[],
  };
}

export function waText(title: string, content: string, url?: string | null) {
  return `*🧭 ${title}*\n${content}${url ? `\n\n${appUrl(url)}` : ""}`;
}

/** يرسل رسالة على قناة — يرجع الحالة النهائية. */
export async function deliver(owner: Owner, channel: Channel, m: { kind: string; title: string; content: string; url: string | null; urgent: boolean }):
  Promise<{ status: "sent" | "failed" | "skipped"; error: string | null }> {
  try {
    if (channel === "in_app") {
      // الرسالة تظهر في صندوق المدرب داخل التطبيق + إشعار جوال (لو مشترك)
      await sendPushToUser(owner.id, { title: `🧭 ${m.title}`, body: m.content, url: m.url ?? "/health-discipline", tag: `coach-${m.kind.split(":")[0]}`, urgent: m.urgent });
      return { status: "sent", error: null };
    }
    if (!owner.phone) return { status: "skipped", error: "no_phone" };
    if (!isWaConfigured()) return { status: "skipped", error: "wa_not_configured" };
    await sendTextFromOrg(owner.orgId, owner.phone, waText(m.title, m.content, m.url));
    return { status: "sent", error: null };
  } catch (e) {
    return { status: "failed", error: (e as Error).message.slice(0, 500) };
  }
}

export interface CoachReport {
  owner: string; now: string; quiet: { quiet: boolean; reason: string | null; until: string | null };
  planned: { kind: string; day: string; title: string; deferredUntil: string | null; skipped: boolean }[];
  delivered: { kind: string; channel: Channel; status: string; error: string | null }[];
  deferred: number; expired: number;
}

/**
 * دورة واحدة (كل دقيقة من pg_cron).
 * dry=true: يحسب فقط بدون كتابة أو إرسال — للاختبار بمحاكاة الوقت (?at=).
 */
export async function runCoach(now: Date, opts: { dry?: boolean; userId?: string } = {}): Promise<CoachReport[]> {
  const reports: CoachReport[] = [];
  for (const owner of await listOwners(opts.userId)) {
    const today = riyadhClock(now).ymd;
    const state = await loadCoachState(owner.id, today);
    if (!state) continue;
    const q = quietAt(state.blocks, state.goals.wake_time, now);
    const report: CoachReport = {
      owner: owner.name, now: now.toISOString(),
      quiet: { quiet: q.quiet, reason: q.reason, until: q.until?.toISOString() ?? null },
      planned: [], delivered: [], deferred: 0, expired: 0,
    };

    // ١) المستحق ولم يُنشأ بعد
    const [{ data: recent }, { data: twice }] = await Promise.all([
      supabaseAdmin.from("coach_messages").select("kind, day").eq("user_id", owner.id).gte("day", addDays(today, -2)),
      supabaseAdmin.from("coach_messages").select("kind, day").eq("user_id", owner.id).like("kind", "postpone\\_twice:%"),
    ]);
    const seen = new Set([...(recent ?? []), ...(twice ?? [])].map((e) => (e.kind.startsWith("postpone_twice:") ? e.kind : `${e.kind}|${e.day}`)));
    const fresh = dueMessages(state, now).filter((m) => !seen.has(m.kind.startsWith("postpone_twice:") ? m.kind : `${m.kind}|${m.day}`));

    const rows = fresh.flatMap((m: PlannedMessage) => {
      const deferredUntil = q.quiet && q.until ? q.until : null;
      const skipped = !!deferredUntil && deferredUntil >= m.expiresAt;
      report.planned.push({ kind: m.kind, day: m.day, title: m.title, deferredUntil: deferredUntil?.toISOString() ?? null, skipped });
      return CHANNELS.map((channel) => ({
        user_id: owner.id, kind: m.kind, day: m.day, channel, type: m.type, title: m.title, content: m.content, url: m.url,
        urgent: false, due_at: m.dueAt.toISOString(), deferred_until: deferredUntil?.toISOString() ?? null,
        expires_at: m.expiresAt.toISOString(), status: skipped ? "skipped" : "pending", error: skipped ? "expired_in_quiet" : null,
      }));
    });
    if (opts.dry) { reports.push(report); continue; }
    if (rows.length) await supabaseAdmin.from("coach_messages").upsert(rows, { onConflict: "user_id,kind,day,channel", ignoreDuplicates: true });

    // ٢) التسليم: المعلّق اللي حان وقته
    const nowIso = now.toISOString();
    const { data: pending } = await supabaseAdmin.from("coach_messages")
      .select("id, kind, channel, title, content, url, urgent, expires_at, deferred_until")
      .eq("user_id", owner.id).eq("status", "pending").or(`deferred_until.is.null,deferred_until.lte.${nowIso}`).limit(50);
    for (const m of pending ?? []) {
      if (m.expires_at && new Date(m.expires_at) <= now) {
        await supabaseAdmin.from("coach_messages").update({ status: "skipped", error: "expired" }).eq("id", m.id);
        report.expired++;
        continue;
      }
      if (q.quiet && !m.urgent) {
        const until = q.until!;
        const dead = m.expires_at && new Date(m.expires_at) <= until;
        await supabaseAdmin.from("coach_messages").update(dead ? { status: "skipped", error: "expired_in_quiet" } : { deferred_until: until.toISOString() }).eq("id", m.id);
        if (dead) report.expired++; else report.deferred++;
        continue;
      }
      // نحجز الصف قبل الإرسال (لو دورتين تداخلت ما تنرسل مرتين)
      const { data: claimed } = await supabaseAdmin.from("coach_messages").update({ status: "sent", sent_at: nowIso })
        .eq("id", m.id).eq("status", "pending").select("id");
      if (!claimed?.length) continue;
      const r = await deliver(owner, m.channel as Channel, m);
      await supabaseAdmin.from("coach_messages").update({ status: r.status, error: r.error, delivered: r.status === "sent" }).eq("id", m.id);
      report.delivered.push({ kind: m.kind, channel: m.channel as Channel, status: r.status, error: r.error });
    }
    reports.push(report);
  }
  return reports;
}
