"use client";

import { RULES_START } from "@/lib/deal-rules";
import { effectiveWorkDays, prevWorkday } from "@/lib/daily-tasks/shared";
import { shiftFor, type ShiftConfig } from "@/lib/shifts";
import { useState, useEffect, useCallback, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { getEditableContent, saveEditableContent, getEditableContentRange } from "@/lib/supabase/db";
import {
  fetchHuddleKpis, kpiStatus, memberOf, targetOf, KPI_DEFS, MEMBER_ROLES, DEFAULT_KPI_TARGETS,
  type HuddleKpis, type KpiKey, type KpiTargets,
} from "@/lib/huddle-kpis";
import { todayLocal, formatMoneyFull, formatMoney } from "@/lib/utils/format";
import { ActionQueue, actionKey, type Nudge } from "@/components/daily-huddle/action-queue";
import { TicketFollowupsView } from "@/components/ticket-followups/ticket-followups-view";
import { SecretaryView } from "@/components/secretary/secretary-view";
import { RecentUpdatesView } from "@/components/recent-updates/recent-updates-view";
import { ChallengesHub } from "@/components/daily-huddle/challenges-hub";
import { WorkTicketsBoard } from "@/components/work-tickets/work-tickets-board";
import { MeetingsBoard } from "@/components/meetings/meetings-board";
import { AchievementsBoard } from "@/components/achievements/achievements-board";
import { VerificationsBoard } from "@/components/verifications/verifications-board";
import { TargetingQualityTab } from "@/components/daily-huddle/targeting-quality";
import { IdeasGarden } from "@/components/ideas/ideas-garden";
import { canUseIdeas } from "@/lib/ideas";
import { TEAM, KEY_PREFIX, weekStart, addDays, type QualityScores } from "@/components/daily-huddle/huddle-shared";
import { HuddleManagersButton } from "@/components/daily-huddle/huddle-managers-button";
import { useHuddleManagers } from "@/lib/huddle-managers";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarClock, Users, Trophy, Save, Check, Settings2, Compass, HeartPulse, Activity, ShieldQuestion, Star, ClipboardCheck, Sprout, MoreHorizontal, BellRing, Eye } from "lucide-react";

// النموذج: اجتماع يومي قصير (Daily Huddle) + لوحة نتائج بمقاييس الأفعال (4DX).
// مؤشرات كل موظف تُقرأ تلقائياً من اللوحة (سجل المتابعة، الصفقات، التذاكر، التجديدات) — راجع lib/huddle-kpis.
// الموظف يكتب هنا فقط: أهم 3 أشياء اليوم + العائق.
const KPI_TARGETS_KEY = `${KEY_PREFIX}_kpi_targets`;

interface DailyPlanLite {
  user_name: string;
  plan_date: string;
  priorities: { key: string; title: string; done?: boolean | null; reason?: string | null }[];
  finished_at?: string | null;
}
/** البنود اللي أجّلها المدير من «قائمة الإجراءات»: مفتاح البند → تاريخ رجوعه (YYYY-MM-DD). */
const SNOOZE_KEY = `${KEY_PREFIX}_action_snooze`;
type SnoozeMap = Record<string, string>;

/** التزام اليوم — يُقيَّم في اليوم التالي: نُفّذ (true) أو لم يُنفَّذ (false). */
interface Commitment {
  text: string;
  done?: boolean;
}

interface Entry {
  /** قديم — أُلغي تسجيل الحضور من الواجهة. */
  attendance?: Attendance;
  commitments?: Commitment[];
  blocker?: string;
  /** قديم — كانت تُدخل يدوياً، صارت تُقرأ من اللوحة. */
  calls?: number;
  offers?: number;
  closes?: number;
  /** تقييمات يومية قديمة — صار التقييم أسبوعياً في تبويب «جودة الاستهداف». */
  quality?: QualityScores;
  updated_by?: string;
  updated_at?: string;
}

type Attendance = "present" | "late" | "absent";

const entryKey = (date: string, member: string) => `${KEY_PREFIX}:${date}:${member}`;

function prevDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const keyDate = (key: string) => key.split(":")[1];
const keyMember = (key: string) => key.split(":")[2];

const rateColor = (v: number) => (v >= 80 ? "text-emerald-400" : v >= 50 ? "text-amber-400" : "text-red-400");

const fmtKpi = (key: KpiKey, v: number) => (KPI_DEFS[key].money ? formatMoneyFull(v) : String(v));

function KpiRow({ k, value, target, kpis }: { k: KpiKey; value: number; target: number; kpis: HuddleKpis }) {
  const def = KPI_DEFS[k];
  const s = kpiStatus(def, value, target, kpis);
  const color = s.ok ? "text-emerald-400" : def.period === "now" ? "text-red-400" : "text-amber-400";
  return (
    <div title={def.hint}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
        <span className="text-muted-foreground min-w-0">{def.label}</span>
        <span className={`font-bold whitespace-nowrap tabular-nums ${color}`}>
          {def.period === "now" ? (
            // «الآن»: الهدف أقصى عدد مقبول — صفر غالباً، فما نكرر «/ الهدف 0»
            value === 0 ? "✓ لا شيء" : <>{value}{target > 0 && <span className="text-muted-foreground font-normal"> / المقبول {target}</span>}</>
          ) : (
            <>
              {def.money ? value.toLocaleString("en-US") : value}
              {target > 0 && <span className="text-muted-foreground font-normal"> / {def.money ? formatMoneyFull(target) : target}</span>}
            </>
          )}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.06] mt-1 overflow-hidden">
        <div className={`h-full ${s.ok ? "bg-emerald-500" : def.period === "now" ? "bg-red-500" : "bg-amber-500"}`} style={{ width: `${s.pct}%` }} />
      </div>
      {def.period === "month" && s.needToday ? (
        <div className="text-[10px] text-muted-foreground/80 mt-0.5">المطلوب اليوم {fmtKpi(k, s.needToday)}</div>
      ) : null}
    </div>
  );
}

function TeamTodayTab({ isManager }: { isManager: boolean }) {
  const { user, activeOrgId } = useAuth();
  const myFirstName = user?.name?.trim().split(/\s+/)[0] ?? "";

  const [date, setDate] = useState(todayLocal());
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [week, setWeek] = useState<{ key: string; value: Entry }[]>([]);
  const [kpis, setKpis] = useState<HuddleKpis | null>(null);
  const [targets, setTargets] = useState<KpiTargets>(DEFAULT_KPI_TARGETS);
  const [snoozes, setSnoozes] = useState<SnoozeMap>({});
  const [editingTargets, setEditingTargets] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // منال تُسجَّل بالإنجليزي أحياناً (Manal) — نطابق بالكرت لا بالنص.
  const myMember = memberOf(myFirstName);
  const canEdit = (member: string) => isManager || myMember === member;
  // الموظف يشوف كرته أول — المدير بالترتيب الثابت
  const cardOrder = !isManager && myMember ? [myMember, ...TEAM.filter((m) => m !== myMember)] : TEAM;
  // من بداية الأسبوع أو قبل ٥ أيام (أيهما أسبق) — يغطي «آخر يوم عمل» بعد الإجازات
  const fromDay = [weekStart(date), addDays(date, -5)].sort()[0];

  // أولويات «مهام اليوم» (★ في «يومي») — مصدر «أهم 3 أشياء» الوحيد لمن هو ضمن أقسام مهام اليوم.
  // نجلبها من أول الأسبوع عشان نقيّم الالتزام تلقائياً: الأولوية «نُفّذت» لو كتب عنها في سجل المتابعة ذاك اليوم.
  const [dailyPlans, setDailyPlans] = useState<DailyPlanLite[]>([]);
  const [deptMembers, setDeptMembers] = useState<string[]>([]);
  const [people, setPeople] = useState<{ user_id: string; name: string }[]>([]);
  const [workDays, setWorkDays] = useState<number[] | null>(null);
  const [shifts, setShifts] = useState<ShiftConfig | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/daily-tasks/team?date=${date}&from=${fromDay}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        const ok = d && d.orgId === activeOrgId;
        setDailyPlans(ok ? d.plans ?? [] : []);
        setDeptMembers(ok ? d.members ?? [] : []);
        setPeople(ok ? d.people ?? [] : []);
        setWorkDays(ok && Array.isArray(d.workDays) ? d.workDays : null);
        setShifts(ok && d.shifts ? d.shifts : null);
      })
      .catch(() => { if (alive) { setDailyPlans([]); setDeptMembers([]); setPeople([]); } });
    return () => { alive = false; };
  }, [date, fromDay, activeOrgId]);
  const planOf = (member: string, day: string) =>
    dailyPlans.find((p) => p.plan_date === day && memberOf(p.user_name) === member && p.priorities?.length) ?? null;
  const dailyPrioritiesOf = (member: string) => planOf(member, date)?.priorities ?? null;
  /** للمدير: رابط «يومي» الموظف (عرض فقط) */
  const myDayHref = (member: string) => {
    const p = people.find((x) => memberOf(x.name) === member);
    return p ? `/my-day?as=${encodeURIComponent(p.user_id)}&name=${encodeURIComponent(p.name)}` : null;
  };

  // التذكيرات الآلية (السوبر أدمن): المعلّقة تنعرض للاعتماد داخل «قائمة الإجراءات»
  const [nudges, setNudges] = useState<Nudge[]>([]);
  const loadNudges = useCallback(async () => {
    if (!user?.isSuperAdmin) return;
    const r = await fetch("/api/ticket-followups", { cache: "no-store" }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    setNudges(j?.open ?? []);
  }, [user?.isSuperAdmin]);
  useEffect(() => { loadNudges(); }, [loadNudges, activeOrgId]);
  const decideNudge = async (payload: object) => {
    const r = await fetch("/api/ticket-followups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({}));
    await loadNudges();
    if (!r.ok) throw new Error(j.error ?? "صار خطأ");
  };

  /** الموظف ضمن أقسام «مهام اليوم» → أولوياته تُختار من «يومي» بدل الكتابة هنا */
  const usesDailyTasks = (member: string) => deptMembers.some((n) => memberOf(n) === member);
  /** أولويات يوم معيّن مع حالة التنفيذ التلقائية */
  // البند 5: الموظف يأشّر كل أولوية عند إنهاء يومه (تمت/لم تتم + سبب) — هذا المرجع.
  // الأيام من تاريخ الإطلاق وبعده: غير المؤشَّر = لم تتم. الأيام الأقدم: تقييم تلقائي من سجل المتابعة كما كان.
  const evaluatedPriorities = (member: string, day: string) => {
    const plan = planOf(member, day);
    if (!plan) return null;
    const marked = plan.priorities.some((p) => typeof p.done === "boolean");
    if (marked || day >= RULES_START) {
      return plan.priorities.map((p) => ({ title: p.title, done: p.done === true, reason: p.reason ?? null }));
    }
    const followed = new Set(kpis?.members[member]?.followedByDay[day] ?? []);
    return plan.priorities.map((p) => ({ title: p.title, done: followed.has(p.key.split(":")[1]), reason: null }));
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [t, rows, k, sz] = await Promise.all([
        getEditableContent<KpiTargets>(KPI_TARGETS_KEY),
        // من بداية الأسبوع أو أمس (أيهما أسبق) — نحتاج أمس لتقييم التزاماته.
        getEditableContentRange<Entry>(`${KEY_PREFIX}:${fromDay}`, `${KEY_PREFIX}:${date}:￿`),
        fetchHuddleKpis(date, fromDay),
        getEditableContent<SnoozeMap>(SNOOZE_KEY).catch(() => null),
      ]);
      if (t) setTargets(t);
      setSnoozes(sz ?? {});
      setKpis(k);
      setWeek(rows);
      const today: Record<string, Entry> = {};
      for (const r of rows) {
        const member = keyMember(r.key);
        if (keyDate(r.key) === date && TEAM.includes(member)) today[member] = r.value;
      }
      setEntries(today);
    } catch (e) {
      console.error(e);
      setError("تعذّر تحميل البيانات");
    } finally {
      setLoading(false);
    }
  }, [date, fromDay]);

  useEffect(() => {
    load();
  }, [load, activeOrgId]);

  function update(member: string, patch: Partial<Entry>) {
    setEntries((prev) => ({ ...prev, [member]: { ...prev[member], ...patch } }));
  }

  // نقرأ آخر نسخة قبل الحفظ حتى لا يمسح المدير والموظف تعديل بعض.
  async function save(member: string, patch?: Partial<Entry>, forDate = date) {
    setSaving(member);
    setError(null);
    try {
      const key = entryKey(forDate, member);
      const latest = (await getEditableContent<Entry>(key)) ?? {};
      const own: Entry = { commitments: entries[member]?.commitments?.filter((c) => c.text.trim()), blocker: entries[member]?.blocker };
      const entry: Entry = {
        ...latest,
        ...(patch ?? own),
        updated_by: user?.name,
        updated_at: new Date().toISOString(),
      };
      await saveEditableContent(key, entry);
      if (forDate === date) setEntries((prev) => ({ ...prev, [member]: entry }));
      setWeek((prev) => [...prev.filter((r) => r.key !== key), { key, value: entry }]);
      setSaved(member);
      setTimeout(() => setSaved((s) => (s === member ? null : s)), 2000);
    } catch (e) {
      console.error(e);
      setError(`تعذّر حفظ بيانات ${member}`);
    } finally {
      setSaving(null);
    }
  }

  // نقرأ آخر نسخة قبل الحفظ (أكثر من مدير ممكن يأجّل بنفس الوقت) ونحذف المنتهي.
  async function snoozeAction(key: string, until: string | null) {
    const today = todayLocal();
    const latest = (await getEditableContent<SnoozeMap>(SNOOZE_KEY)) ?? {};
    const next: SnoozeMap = Object.fromEntries(Object.entries(latest).filter(([, u]) => u > today));
    if (until) next[key] = until;
    else delete next[key];
    await saveEditableContent(SNOOZE_KEY, next);
    setSnoozes(next);
  }

  async function saveTargets() {
    try {
      await saveEditableContent(KPI_TARGETS_KEY, targets);
      setEditingTargets(false);
    } catch (e) {
      console.error(e);
      setError("تعذّر حفظ الأهداف");
    }
  }

  const tgt = (member: string, k: KpiKey) => targetOf(targets, member, k);
  const mk = (member: string) => kpis?.members[member];

  // ── ملخص الفريق ──
  const teamFollowups = TEAM.reduce((s, n) => s + (mk(n)?.values.followups ?? 0), 0);
  const teamFollowupsGoal = TEAM.reduce((s, n) => s + tgt(n, "followups"), 0);
  const followupsHit = TEAM.filter((n) => (mk(n)?.values.followups ?? 0) >= tgt(n, "followups")).length;
  // الإغلاقات تنحسب لصاحب الصفقة فقط (المساعدة لا تتكرر)
  const teamCloses = TEAM.reduce((s, n) => s + (mk(n)?.values.closes ?? 0), 0);
  const teamClosesGoal = TEAM.reduce((s, n) => s + tgt(n, "closes"), 0);
  const teamRevenue = TEAM.reduce((s, n) => s + (mk(n)?.values.closesValue ?? 0) + (mk(n)?.values.renewalsValue ?? 0), 0);
  const teamRevenueGoal = TEAM.reduce((s, n) => s + tgt(n, "closesValue") + tgt(n, "renewalsValue"), 0);
  // «تحتاج انتباه» = عدد بنود «قائمة الإجراءات» بالضبط (كل الصفقات/التجديدات/التذاكر المعلّقة + العوائق)،
  // حتى لو البند خارج مؤشرات دور الموظف (مثلاً تذكرة مسندة لمنال).
  // المؤجّل (تاريخ رجوعه بعد اليوم) يطلع من القائمة والعدّاد
  const todayStr = todayLocal();
  const teamActions = (kpis?.actions ?? []).filter((a) => TEAM.includes(a.member));
  const isSnoozed = (a: { type: string; id: string }) => (snoozes[`${a.type}:${a.id}`] ?? "") > todayStr;
  const actions = teamActions.filter((a) => !isSnoozed(a));
  const snoozedActions = teamActions.filter(isSnoozed).map((item) => ({ item, until: snoozes[actionKey(item)] }));
  const blockers = TEAM.map((m) => ({ member: m, text: entries[m]?.blocker?.trim() ?? "" })).filter((b) => b.text);
  const teamAlerts = actions.length + blockers.length;
  // الموظف: «تحتاج انتباه» = بنوده هو (نفس رقم قائمته) — والمؤجّل يطلع له بنوده فقط
  const ownView = !isManager && !!myMember;
  const alertsCount = ownView
    ? actions.filter((a) => a.member === myMember).length + blockers.filter((b) => b.member === myMember).length
    : teamAlerts;
  const visibleSnoozed = ownView ? snoozedActions.filter((s) => s.item.member === myMember) : snoozedActions;
  const isToday = date === todayLocal();
  const winning = followupsHit === TEAM.length;

  // البند 7: «أمس» = آخر يوم عمل للموظف (شفته المضبوط، وإلا أيام عمل المنشأة؛ الجمعة إجازة افتراضياً)
  const yesterdayOf = (member: string) => {
    const days = shifts && Object.keys(shifts.byName).some((k) => memberOf(k) === member)
      ? shiftFor(Object.keys(shifts.byName).find((k) => memberOf(k) === member), shifts).days
      : effectiveWorkDays(workDays);
    return prevWorkday(date, days);
  };
  const yesterdayLabel = (member: string) => {
    const y = yesterdayOf(member);
    return y === prevDay(date) ? "أمس" : `آخر يوم عمل (${new Date(`${y}T12:00:00Z`).toLocaleDateString("ar-SA", { weekday: "long", timeZone: "UTC" })})`;
  };
  const yesterdayEntry = (member: string) => week.find((r) => keyDate(r.key) === yesterdayOf(member) && keyMember(r.key) === member)?.value;

  function setCommitmentText(member: string, i: number, text: string) {
    const list = [...(entries[member]?.commitments ?? [])];
    while (list.length < 3) list.push({ text: "" });
    list[i] = { ...list[i], text };
    update(member, { commitments: list });
  }

  function markCommitment(member: string, i: number, done: boolean) {
    const list = [...(yesterdayEntry(member)?.commitments ?? [])];
    list[i] = { ...list[i], done: list[i].done === done ? undefined : done };
    save(member, { commitments: list }, yesterdayOf(member));
  }

  // ── لوحة الأسبوع ──
  const ws = weekStart(date);
  const weekDays: string[] = [];
  for (let d = ws; d <= date; d = addDays(d, 1)) weekDays.push(d);
  const todayStr0 = todayLocal();
  const weekRows = TEAM.map((member) => {
    // الالتزام لكل يوم: أولويات «مهام اليوم» (تقييم تلقائي) لو موجودة، وإلا «أهم 3 أشياء» المكتوبة هنا.
    // اليوم الحالي ما ينحسب لين يخلص.
    const evaluated = weekDays.filter((d) => d < todayStr0).flatMap((d): { done?: boolean }[] => {
      const auto = evaluatedPriorities(member, d);
      if (auto) return auto;
      const entry = week.find((r) => keyMember(r.key) === member && keyDate(r.key) === d)?.value;
      return (entry?.commitments ?? []).filter((c) => c.done !== undefined);
    });
    const byDay = mk(member)?.followupsByDay ?? {};
    // الجمعة إجازة — ما تنحسب في أيام الأسبوع إلا لو فيها متابعات
    const workDays = weekDays.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 5 || (byDay[d] ?? 0) > 0);
    return {
      member,
      commitRate: evaluated.length ? Math.round((evaluated.filter((c) => c.done).length / evaluated.length) * 100) : null,
      commitDone: evaluated.filter((c) => c.done).length,
      commitTotal: evaluated.length,
      hitDays: workDays.filter((d) => (byDay[d] ?? 0) >= tgt(member, "followups")).length,
      workDays: workDays.length,
      followups: weekDays.reduce((s, d) => s + (byDay[d] ?? 0), 0),
      closes: (mk(member)?.values.closes ?? 0) + (mk(member)?.values.assists ?? 0) + (mk(member)?.values.renewalsPaid ?? 0),
    };
  }).sort((a, b) => b.hitDays - a.hitDays || b.followups - a.followups);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-violet-500/15 flex items-center justify-center shrink-0">
            <CalendarClock className="w-4 h-4 text-violet-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-foreground">الفريق اليوم — قائمة الطلبات</h2>
            <p className="text-xs text-muted-foreground">الأرقام تُقرأ تلقائياً من اللوحة — ما تحتاج تكتب أي رقم</p>
          </div>
        </div>
        <input
          type="date"
          value={date}
          max={todayLocal()}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="px-3 py-2 rounded-[14px] bg-white/[0.04] border border-white/[0.08] text-sm text-foreground"
        />
      </div>

      {/* الإيقاع — سطر واحد بدل 3 كروت عشان الأرقام تطلع أول الشاشة على الجوال */}
      <p className="text-[11px] text-muted-foreground -mt-3">
        <span className="text-violet-400 font-bold">12:40</span> الاجتماع اليومي (10 دقائق) ·{" "}
        <span className="text-violet-400 font-bold">السبت 1:30</span> اجتماع الأسبوع · كل تواصل مع عميل = ملاحظة في «سجل المتابعة»
      </p>

      {error && <div className="rounded-[14px] p-3 text-sm bg-red-500/10 text-red-400 border border-red-500/20">{error}</div>}

      {/* Team summary */}
      <div className={`cc-card rounded-2xl p-4 border ${winning ? "border-emerald-500/25" : "border-amber-500/25"}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-400" />
            <span className="text-sm font-bold text-foreground">الفريق اليوم</span>
          </div>
          <span className={`text-xs font-bold px-3 py-1 rounded-full ${winning ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}`}>
            {winning ? "الكل حقق هدف المتابعة اليوم 🎯" : `${followupsHit} من ${TEAM.length} حققوا هدف المتابعة`}
          </span>
          {isManager && (
            <button onClick={() => setEditingTargets((v) => !v)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <Settings2 className="w-3.5 h-3.5" /> أهداف الفريق
            </button>
          )}
        </div>

        {editingTargets && (
          <div className="mt-3 space-y-3 rounded-xl bg-white/[0.02] border border-white/[0.06] p-3">
            <p className="text-[11px] text-muted-foreground">المتابعات هدف يومي · الإغلاقات والمبالغ والتجديدات هدف شهري · المؤشرات الحمراء (تذاكر مفتوحة، بلا متابعة) الهدف أقصى عدد مقبول.</p>
            {TEAM.map((member) => (
              <div key={member}>
                <div className="text-xs font-bold text-foreground mb-1">{member}</div>
                <div className="flex flex-wrap gap-2">
                  {MEMBER_ROLES[member].kpis.map((k) => (
                    <label key={k} className="text-[11px] text-muted-foreground">
                      {KPI_DEFS[k].label}
                      <input
                        type="number"
                        min={0}
                        value={tgt(member, k)}
                        onChange={(e) => {
                          const v = Math.max(0, Number(e.target.value) || 0);
                          setTargets((t) => ({ ...t, [member]: { ...DEFAULT_KPI_TARGETS[member], ...t[member], [k]: v } }));
                        }}
                        className="block w-24 mt-1 px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-sm text-foreground"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <Button size="sm" onClick={saveTargets}>حفظ الأهداف</Button>
          </div>
        )}

        {kpis && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
            {[
              { label: "متابعات اليوم", value: String(teamFollowups), goal: String(teamFollowupsGoal), p: teamFollowupsGoal ? (teamFollowups / teamFollowupsGoal) * 100 : 100 },
              { label: "إغلاقات الشهر", value: String(teamCloses), goal: String(teamClosesGoal), p: teamClosesGoal ? (teamCloses / teamClosesGoal) * 100 : 100 },
              // مختصر (3.9K / 33K ر.س) عشان ما ينكسر على الجوال — الرقم الكامل في التلميح
              { label: "مبيعات + تجديدات الشهر", value: formatMoney(teamRevenue).replace(" ر.س", ""), goal: formatMoney(teamRevenueGoal), p: teamRevenueGoal ? (teamRevenue / teamRevenueGoal) * 100 : 100, title: `${formatMoneyFull(teamRevenue)} من ${formatMoneyFull(teamRevenueGoal)}` },
            ].map((x) => (
              <div key={x.label} title={"title" in x ? x.title : undefined} className="min-w-0">
                <div className="text-xs text-muted-foreground truncate">{x.label}</div>
                <div className="text-sm font-bold text-foreground tabular-nums whitespace-nowrap">
                  {x.value}<span className="text-muted-foreground font-normal text-xs"> / {x.goal}</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.06] mt-1 overflow-hidden">
                  <div className={`h-full ${x.p >= 100 ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${Math.min(100, x.p)}%` }} />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => document.getElementById("huddle-actions")?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="min-w-0 text-xs text-muted-foreground text-right cursor-pointer hover:text-foreground"
            >
              {ownView ? "بنودك تحتاج انتباه" : "تحتاج انتباه الآن"}
              <div className={`text-lg font-bold leading-tight ${alertsCount ? "text-red-400" : "text-emerald-400"}`}>{alertsCount}</div>
              {alertsCount > 0 && <div className="text-[10px] underline">عرض القائمة ↓</div>}
            </button>
          </div>
        )}
      </div>

      {/* قائمة الإجراءات — البنود الفعلية وراء «تحتاج انتباه» مع إجراء مباشر لكل بند */}
      {kpis && (
        <div id="huddle-actions" className="scroll-mt-20">
          <ActionQueue
            actions={actions}
            blockers={blockers}
            members={TEAM}
            defaultMember={!isManager ? myMember ?? undefined : undefined}
            isPastDate={!isToday}
            onRefresh={load}
            refreshing={loading}
            isManager={isManager}
            snoozed={visibleSnoozed}
            onSnooze={snoozeAction}
            nudges={nudges}
            onNudge={user?.isSuperAdmin ? decideNudge : undefined}
          />
        </div>
      )}

      {/* Member cards */}
      {loading || !kpis ? (
        <div className="grid gap-3 md:grid-cols-2">
          {TEAM.map((n) => <Skeleton key={n} className="h-64 rounded-2xl" />)}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {cardOrder.map((member) => {
            const e = entries[member] ?? {};
            const editable = canEdit(member);
            const k = kpis.members[member];
            const role = MEMBER_ROLES[member];
            const metGoal = k.values.followups >= tgt(member, "followups");
            const yesterday = yesterdayOf(member);
            const yLabel = yesterdayLabel(member);
            const y = yesterdayEntry(member);
            const yCommitments = y?.commitments ?? [];
            const yAuto = evaluatedPriorities(member, yesterday);
            const yFollowups = k.followupsByDay[yesterday] ?? 0;
            const closedYesterday = kpis.closedDeals.filter((d) => d.day === yesterday && d.owner === member);
            const helpedYesterday = kpis.closedDeals.filter((d) => d.day === yesterday && d.helpers.includes(member));
            const commitments = [...(e.commitments ?? [])];
            while (commitments.length < 3) commitments.push({ text: "" });
            const helpedBy = Object.entries(k.helpedBy);
            return (
              <div key={member} id={`huddle-member-${member}`} className={`scroll-mt-20 cc-card rounded-2xl p-4 border ${metGoal ? "border-emerald-500/25" : "border-white/[0.06]"}`}>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-violet-500/15 text-violet-400 flex items-center justify-center text-sm font-bold">
                    {member[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-foreground">{member}</span>
                      {metGoal && <Trophy className="w-4 h-4 text-emerald-400" />}
                    </div>
                    <div className="text-[11px] text-muted-foreground">{role.title}</div>
                  </div>
                  {isManager && myDayHref(member) && (
                    <Link
                      href={myDayHref(member)!}
                      className="mr-auto flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 h-8 text-[11px] font-bold text-amber-400 hover:bg-amber-500/20"
                    >
                      <Eye className="h-3.5 w-3.5" /> يومه
                    </Link>
                  )}
                </div>

                {/* المؤشرات التلقائية */}
                <div className="space-y-2.5 mt-3">
                  {role.kpis.map((key) => (
                    <KpiRow key={key} k={key} value={k.values[key]} target={tgt(member, key)} kpis={kpis} />
                  ))}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    {k.closesToday > 0 && <span className="text-emerald-400">إغلاقات اليوم: {k.closesToday}</span>}
                    {role.kpis.includes("openTickets") && <span>تذاكر حُلّت اليوم: {k.resolvedToday}</span>}
                    {helpedBy.length > 0 && (
                      <span className="text-cyan-400">تحويل ناجح: {helpedBy.map(([h, c]) => `${c} بمساعدة ${h}`).join("، ")}</span>
                    )}
                  </div>
                </div>

                <div className="space-y-3 mt-3">
                  {/* أمس: أرقام تلقائية + تقييم التزامات أمس */}
                  <div className="rounded-xl bg-white/[0.02] border border-white/[0.06] p-3">
                    <div className="text-xs text-muted-foreground">
                      {yLabel}: <span className={`font-medium ${yFollowups >= tgt(member, "followups") ? "text-emerald-400" : "text-foreground"}`}>{yFollowups} متابعة</span>
                      <span className="opacity-60"> / {tgt(member, "followups")}</span>
                    </div>
                    {closedYesterday.length > 0 && (
                      <div className="text-xs text-emerald-400 mt-1">
                        صفقات منجزة {yLabel}: <span className="font-bold">{closedYesterday.length}</span> · {formatMoneyFull(closedYesterday.reduce((s, d) => s + d.deal_value, 0))}
                        <span className="text-muted-foreground"> — {closedYesterday.map((d) => d.client_name + (d.helpers.length ? ` (بمساعدة ${d.helpers.join("، ")})` : "")).join("، ")}</span>
                      </div>
                    )}
                    {helpedYesterday.length > 0 && (
                      <div className="text-xs text-cyan-400 mt-1">
                        ساعدت في إغلاق {yLabel}: {helpedYesterday.map((d) => `${d.client_name}${d.owner ? ` (${d.owner})` : ""}`).join("، ")}
                      </div>
                    )}
                    {yAuto && (
                      <div className="space-y-1 mt-2">
                        <div className="text-[11px] text-muted-foreground">أولويات {yLabel} ★ — {yesterday >= RULES_START ? "حسب تأشير الموظف عند إنهاء يومه" : "تقييم تلقائي من سجل المتابعة"}</div>
                        {yAuto.map((p, i) => (
                          <div key={i} className={`flex items-center justify-between gap-2 text-sm ${p.done ? "text-emerald-400" : "text-red-400"}`}>
                            <span className={p.done ? "" : "line-through"}>{p.title}{!p.done && p.reason ? <span className="text-amber-400 no-underline"> — {p.reason}</span> : null}</span>
                            <span className="shrink-0 text-xs">{p.done ? "✅ تمت" : "❌ لم تتم"}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {!yAuto && yCommitments.length > 0 && (
                      <div className="space-y-1 mt-2">
                        <div className="text-[11px] text-muted-foreground">التزامات {yLabel} — هل نُفّذت؟</div>
                        {yCommitments.map((c, i) => (
                          <div key={i} className="flex items-center justify-between gap-2">
                            <span className={`text-sm ${c.done === true ? "text-emerald-400" : c.done === false ? "text-red-400 line-through" : "text-foreground"}`}>
                              {c.text}
                            </span>
                            <div className="flex gap-1 shrink-0">
                              {([true, false] as const).map((d) => (
                                <button
                                  key={String(d)}
                                  disabled={!editable || saving === member}
                                  onClick={() => markCommitment(member, i, d)}
                                  className={`w-7 h-6 rounded-md text-xs transition-all ${
                                    c.done === d ? (d ? "bg-emerald-500/20 ring-1 ring-emerald-500/40" : "bg-red-500/20 ring-1 ring-red-500/40") : "bg-white/[0.04] opacity-60"
                                  } ${editable ? "hover:opacity-100" : "cursor-default"}`}
                                >
                                  {d ? "✅" : "❌"}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-muted-foreground">
                    أهم 3 أشياء اليوم
                    {dailyPrioritiesOf(member) ? (
                    <div className="space-y-1.5 mt-1">
                      {dailyPrioritiesOf(member)!.map((p, i) => (
                        <div key={p.key} className="block w-full px-3 py-1.5 rounded-lg bg-cyan-dim/40 border border-cyan/20 text-sm text-foreground">
                          {i + 1}. {p.title}
                        </div>
                      ))}
                      <div className="text-[10px] text-cyan">من «مهام اليوم»</div>
                    </div>
                    ) : usesDailyTasks(member) ? (
                    <div className="mt-1 rounded-lg border border-dashed border-white/[0.1] px-3 py-2 text-[12px]">
                      {myMember === member ? (
                        <Link href="/my-day" className="text-cyan underline">اختر أولوياتك الثلاث ★ من «يومي» ←</Link>
                      ) : (
                        <span>ما اختار أولوياته في «يومي» بعد</span>
                      )}
                    </div>
                    ) : (
                    <div className="space-y-1.5 mt-1">
                      {commitments.slice(0, 3).map((c, i) => (
                        <input
                          key={i}
                          value={c.text}
                          readOnly={!editable}
                          placeholder={editable ? `${i + 1}. مثال: إغلاق عميل / متابعة 5 عروض` : ""}
                          onChange={(ev) => setCommitmentText(member, i, ev.target.value)}
                          className="block w-full px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-sm text-foreground"
                        />
                      ))}
                    </div>
                    )}
                  </div>

                  <label className="block text-xs text-muted-foreground">
                    عائق تحتاج فيه مساعدة (اختياري)
                    <input
                      value={e.blocker ?? ""}
                      readOnly={!editable}
                      onChange={(ev) => update(member, { blocker: ev.target.value })}
                      className={`block w-full mt-1 px-3 py-1.5 rounded-lg bg-white/[0.04] border text-sm text-foreground ${
                        e.blocker?.trim() ? "border-red-500/40 text-red-300" : "border-white/[0.08]"
                      }`}
                    />
                  </label>
                </div>

                {editable && (
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-[11px] text-muted-foreground">
                      {e.updated_at ? `آخر تحديث: ${new Date(e.updated_at).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}` : ""}
                    </span>
                    <Button size="sm" className="gap-1.5" disabled={saving === member} onClick={() => save(member)}>
                      {saved === member ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                      {saved === member ? "تم الحفظ" : "حفظ"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Weekly scoreboard */}
      <div className="cc-card rounded-2xl p-4 border border-white/[0.06]">
        <div className="flex items-center gap-2 mb-3">
          <Trophy className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-bold text-foreground">لوحة الأسبوع (من الأحد حتى {date})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground border-b border-white/[0.06]">
                <th className="text-right py-2 font-medium">#</th>
                <th className="text-right py-2 font-medium">الموظف</th>
                <th className="text-center py-2 font-medium">أيام تحقيق المتابعة</th>
                <th className="text-center py-2 font-medium">متابعات الأسبوع</th>
                <th className="text-center py-2 font-medium">الالتزام</th>
                <th className="text-center py-2 font-medium">إنجازات الشهر</th>
              </tr>
            </thead>
            <tbody>
              {weekRows.map((r, i) => (
                <tr key={r.member} className="border-b border-white/[0.04] last:border-0">
                  <td className="py-2 text-muted-foreground">{i + 1}</td>
                  <td className="py-2 font-bold text-foreground">{r.member}</td>
                  <td className={`py-2 text-center font-bold ${r.workDays ? rateColor((r.hitDays / r.workDays) * 100) : "text-muted-foreground"}`}>
                    {r.hitDays}/{r.workDays}
                  </td>
                  <td className="py-2 text-center">{r.followups}</td>
                  <td className={`py-2 text-center font-bold ${r.commitRate !== null ? rateColor(r.commitRate) : "text-muted-foreground"}`}>
                    {r.commitRate !== null ? <span title={`${r.commitDone} من ${r.commitTotal}`}>{r.commitRate}%</span> : "—"}
                  </td>
                  <td className="py-2 text-center">{r.closes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-muted-foreground mt-2">أيام تحقيق المتابعة: الأيام اللي وصل فيها الموظف لهدف المتابعات (الجمعة مستثناة). إنجازات الشهر: إغلاقات + مساعدات + تجديدات محصّلة. الالتزام: الأولويات المنجزة ÷ المكتوبة (من تأشير الموظف عند إنهاء يومه).</p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   الصفحة: تبويبات المتابعة اليومية
   تجمع الاجتماع اليومي مع أقسام منقولة من «السكرتير التنفيذي» و«التحديثات الأخيرة».
═══════════════════════════════════════════════════════════════ */
const TABS = [
  { key: "team", label: "الفريق اليوم", icon: Users },
  { key: "quality", label: "جودة الاستهداف", icon: Star },
  { key: "compass", label: "بوصلة اليوم", icon: Compass },
  { key: "verify", label: "طلبات التحقق", icon: ClipboardCheck },
  { key: "health", label: "صحة الأقسام", icon: HeartPulse },
  { key: "activity", label: "نشاط الفريق", icon: Activity },
  { key: "challenges", label: "التحديات والطلبات والتطويرات", icon: ShieldQuestion },
  { key: "ideas", label: "البذور", icon: Sprout },
  { key: "nudges", label: "التذكيرات الآلية", icon: BellRing },
] as const;

type TabKey = (typeof TABS)[number]["key"];
const MANAL_ONLY_TABS: TabKey[] = ["compass", "health", "activity", "challenges", "ideas"];
/** التبويبات الظاهرة دائماً — الباقي تحت «المزيد» عشان ما يصير شريط تبويبات يتمرر على الجوال. */
const PRIMARY_TABS: TabKey[] = ["team", "verify", "quality"];

export default function DailyHuddlePage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 rounded-2xl" />}>
      <DailyHuddleTabs />
    </Suspense>
  );
}

function DailyHuddleTabs() {
  // ?tab=verify — رابط مباشر لتبويب (مثلاً من رسالة واتساب لطلب تحقق)
  const searchParams = useSearchParams();
  const { user, isImpersonating } = useAuth();
  // «البذور» و«بوصلة اليوم» و«صحة الأقسام» و«نشاط الفريق» و«التحديات والطلبات والتطويرات» للمدير ومنال فقط
  const tabs = TABS.filter((t) => (t.key === "nudges" ? !!user?.isSuperAdmin : !MANAL_ONLY_TABS.includes(t.key) || canUseIdeas(user)));
  const initialTab = tabs.find((t) => t.key === searchParams.get("tab"))?.key ?? "team";
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [verifyPending, setVerifyPending] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreTabs = tabs.filter((t) => !PRIMARY_TABS.includes(t.key));
  const activeMore = moreTabs.find((t) => t.key === tab);
  const huddleManagers = useHuddleManagers();
  const { isManager } = huddleManagers;

  // عدّاد على تبويب «طلبات التحقق»: للموظف = طلبات تنتظر رده، للمدير = ردود تنتظر المطابقة
  useEffect(() => {
    fetch("/api/verifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.me) return;
        const list = (d.requests ?? []) as { status: string; assignee_id: string }[];
        // «الدخول كموظف»: نحسب على الموظف المعروض لا على جلسة الأدمن
        const me = isImpersonating && user ? { id: user.id, isManager } : d.me;
        setVerifyPending(me.isManager
          ? list.filter((x) => x.status === "answered").length
          : list.filter((x) => x.status === "pending" && x.assignee_id === me.id).length);
      })
      .catch(() => undefined);
  }, [isImpersonating, user, isManager]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-violet-500/15 flex items-center justify-center shrink-0">
          <CalendarClock className="w-5 h-5 text-violet-400" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-foreground">المتابعة اليومية</h1>
          <p className="text-xs text-muted-foreground">الأرقام والإجراءات المطلوبة من مكان واحد</p>
        </div>
        {huddleManagers.isOwner && (
          <div className="mr-auto">
            <HuddleManagersButton managers={huddleManagers.managers} onSave={huddleManagers.save} />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex gap-2 flex-wrap">
          {tabs.filter((t) => PRIMARY_TABS.includes(t.key)).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => { setTab(key); setMoreOpen(false); }}
              className={`flex items-center gap-1.5 shrink-0 rounded-[14px] px-3 py-2 text-sm font-bold transition-all border ${
                tab === key
                  ? "bg-violet-500/15 text-violet-300 border-violet-500/30"
                  : "bg-white/[0.03] text-muted-foreground hover:text-foreground border-white/[0.06]"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {key === "verify" && verifyPending > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-teal-500 text-white text-[10px] font-bold flex items-center justify-center">{verifyPending}</span>
              )}
            </button>
          ))}
          {moreTabs.length > 0 && (
            <button
              onClick={() => setMoreOpen((v) => !v)}
              className={`flex items-center gap-1.5 shrink-0 rounded-[14px] px-3 py-2 text-sm font-bold transition-all border ${
                activeMore
                  ? "bg-violet-500/15 text-violet-300 border-violet-500/30"
                  : "bg-white/[0.03] text-muted-foreground hover:text-foreground border-white/[0.06]"
              }`}
            >
              {activeMore ? <activeMore.icon className="w-4 h-4" /> : <MoreHorizontal className="w-4 h-4" />}
              {activeMore ? activeMore.label : "المزيد"}
              <span className="text-[10px] opacity-70">{moreOpen ? "▴" : "▾"}</span>
            </button>
          )}
        </div>
        {moreOpen && moreTabs.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-2">
            {moreTabs.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => { setTab(key); setMoreOpen(false); }}
                className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-right border ${
                  tab === key ? "bg-violet-500/15 text-violet-300 border-violet-500/30" : "bg-transparent text-muted-foreground hover:text-foreground border-transparent"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === "team" && <TeamTodayTab isManager={isManager} />}
      {tab === "quality" && <TargetingQualityTab isManager={isManager} />}
      {tab === "compass" && canUseIdeas(user) && <SecretaryView embedded sections={["compass", "yesterday", "priorities", "tasks", "quickTasks"]} />}
      {tab === "verify" && <VerificationsBoard onPendingChange={setVerifyPending} />}
      {tab === "health" && canUseIdeas(user) && <SecretaryView embedded sections={["hotCold", "supportHealth", "renewalHealth"]} />}
      {tab === "activity" && canUseIdeas(user) && <RecentUpdatesView embedded tabs={["updates", "log"]} />}
      {tab === "challenges" && canUseIdeas(user) && <ChallengesTab />}
      {tab === "ideas" && canUseIdeas(user) && <IdeasGarden />}
      {tab === "nudges" && user?.isSuperAdmin && <TicketFollowupsView />}
    </div>
  );
}

/** تبويب «التحديات والطلبات والتطويرات»: الطلبات والتطويرات + الاجتماعات + الإنجازات + التحديات (كل واحد في قسم). */
function ChallengesTab() {
  const [view, setView] = useState<"tickets" | "meetings" | "achievements" | "challenges">("tickets");
  return (
    <div className="space-y-4">
      <div className="flex gap-0.5 rounded-xl bg-white/[0.04] border border-white/[0.06] p-1 w-fit max-w-full overflow-x-auto">
        {([["tickets", "الطلبات والتطويرات"], ["meetings", "الاجتماعات"], ["achievements", "الإنجازات"], ["challenges", "التحديات"]] as const).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setView(k)}
            className={`px-4 py-1.5 rounded-lg text-[13px] font-bold whitespace-nowrap transition-colors ${view === k ? "bg-violet-500/20 text-violet-300" : "text-muted-foreground hover:text-foreground"}`}
          >
            {l}
          </button>
        ))}
      </div>
      {view === "tickets" && <WorkTicketsBoard embedded />}
      {view === "meetings" && <MeetingsBoard embedded />}
      {view === "achievements" && <AchievementsBoard embedded />}
      {view === "challenges" && <ChallengesHub />}
    </div>
  );
}
