"use client";

import { useMemo, useState } from "react";
import { Flame, Footprints, Moon, Plus, Star, Timer, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { StreakBeads, WaxSeal } from "@/components/ui/wax-seal";
import {
  dailyCompliance, dayDiscipline, disciplineStreak, doneDay, openForDay, prioritySlots,
} from "@/lib/health/discipline";
import { emptyHabits } from "@/lib/health/defaults";
import { addDays, fmtDateAr, riyadhClock } from "@/lib/health/time";
import type { PersonalTask } from "@/lib/health/types";
import type { HealthData } from "./use-health";
import { useDisciplineData, type DisciplineData } from "./use-discipline";
import { QuickTask, TaskCard, type TaskActions } from "./task-card";
import { PostponeDialog } from "./postpone-dialog";
import { EveningReview } from "./evening-review";

const num = (n: number) => n.toLocaleString("ar-SA");
const inputCls = "h-10 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring dark:bg-input/30";
const RANK_LABEL = ["", "الأصعب أولاً", "الثانية", "الثالثة"];

export function DisciplineTab({ health }: { health: HealthData }) {
  const d = useDisciplineData(health.clock.ymd);
  return <DisciplineView health={health} d={d} />;
}

export function DisciplineView({ health, d }: { health: HealthData; d: DisciplineData }) {
  const { goals, clock, habits } = health;
  const today = clock.ymd;
  const [postponing, setPostponing] = useState<PersonalTask | null>(null);

  const piecesOf = useMemo(() => {
    const m = new Map<string, PersonalTask[]>();
    for (const t of d.tasks) if (t.parent_id) m.set(t.parent_id, [...(m.get(t.parent_id) ?? []), t]);
    for (const arr of m.values()) arr.sort((a, b) => a.created_at.localeCompare(b.created_at));
    return m;
  }, [d.tasks]);

  if (!goals) return null;
  const slots = prioritySlots(clock.weekday);
  const todayPrios = d.priorities.filter((p) => p.date === today && p.rank <= slots).sort((a, b) => a.rank - b.rank);
  const prioIds = new Set(todayPrios.map((p) => p.task_id));
  const open = openForDay(d.tasks, today).filter((t) => !t.parent_id);
  const quick = open.filter((t) => t.quick && !prioIds.has(t.id));
  const others = open.filter((t) => !t.quick && !prioIds.has(t.id));
  const doneToday = d.tasks.filter((t) => doneDay(t) === today);
  const postponedToday = d.logs.filter((l) => riyadhClock(new Date(l.postponed_at)).ymd === today);
  const focusToday = d.focus.filter((f) => riyadhClock(new Date(f.started_at)).ymd === today);
  const focusMin = focusToday.reduce((s, f) => s + (f.actual_minutes ?? 0), 0);

  const check = (ymd: string) => dayDiscipline(ymd, goals, habits, d.priorities, d.tasksById);
  const todayD = check(today);
  const streak = disciplineStreak(today, (x) => check(x).disciplined, 59);
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const sealed = new Set(last7.filter((x) => check(x).disciplined));
  const comp = dailyCompliance(today, goals, habits[today] ?? emptyHabits(today), todayD.top);

  const actions: TaskActions = {
    onDone: (t, done) => d.setDone(t, done),
    onStart: (t) => d.startNow(t, goals.focus_minutes),
    onPostpone: (t) => setPostponing(t),
    onDelete: (t) => d.removeTask(t),
  };

  return (
    <div className="space-y-4">
      {d.error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          {d.error} <button onClick={() => d.setError(null)} className="underline">تمام</button>
        </div>
      )}

      {/* ── الـ streak + الالتزام ── */}
      <section className="rounded-2xl border p-4" style={{ background: "#1C1530", borderColor: "#352A57" }}>
        <div className="flex items-center gap-4">
          <WaxSeal size={72} muted={!todayD.disciplined} rotate={todayD.disciplined ? -8 : 0} className="text-xl">
            {todayD.disciplined ? <Flame className="h-7 w-7" /> : <span className="text-sm">{num(streak)}</span>}
          </WaxSeal>
          <div className="min-w-0 flex-1">
            <p className="text-xs" style={{ color: "#AFA0C9" }}>التزام متواصل</p>
            <p className="text-2xl font-extrabold" style={{ color: "#F0D580", fontFamily: "Cairo, sans-serif" }}>{num(streak)} <span className="text-sm">يوم</span></p>
            <div className="mt-1.5"><StreakBeads dates={last7} filled={sealed} size={14} titleOf={(x) => fmtDateAr(x, { weekday: "long", day: "numeric", month: "short" })} /></div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1.5 text-[11px]">
          {([["أهم مهمة", todayD.top, Star], ["المشي", todayD.walk, Footprints], ["النوم", todayD.sleep, Moon]] as const).map(([label, ok, Icon]) => (
            <span key={label} className={cn("flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold", ok ? "bg-amber-400/20 text-amber-200" : "bg-white/[0.04] text-[#8a7fa8]")}>
              <Icon className="h-3.5 w-3.5" /> {label} {ok ? "✓" : ""}
            </span>
          ))}
        </div>
        <p className="mt-2 text-[10px]" style={{ color: "#8a7fa8" }}>يوم منضبط = أهم مهمة منجزة + المشي + النوم في الموعد.</p>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-foreground">نسبة الالتزام اليوم</h2>
          <span className="text-xl font-extrabold tabular-nums text-foreground">{num(comp.pct)}٪</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${comp.pct}%` }} /></div>
        <div className="mt-2 flex flex-wrap gap-1">
          {comp.items.map((i) => (
            <span key={i.key} className={cn("rounded-full px-2 py-0.5 text-[10px]", i.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.04] text-muted-foreground")}>{i.label}{i.ok && " ✓"}</span>
          ))}
        </div>
        <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground"><Timer className="h-3 w-3" /> تركيز اليوم: {num(focusMin)} دقيقة في {num(focusToday.length)} جلسة</p>
      </section>

      {/* ── قاعدة الدقيقتين: أعلى القائمة ── */}
      {quick.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-sky-300"><Zap className="h-4 w-4" /> سريعة — أقل من دقيقتين</h2>
          <ul className="space-y-1.5">{quick.map((t) => <QuickTask key={t.id} task={t} onDone={(x) => d.setDone(x, true)} />)}</ul>
        </section>
      )}

      {/* ── أهم ٣ ── */}
      <section className="rounded-2xl border border-border bg-card p-4">
        <header className="mb-3">
          <h2 className="flex items-center gap-1.5 text-base font-bold text-foreground"><Star className="h-4 w-4 text-amber-400" /> {slots === 1 ? "أهم مهمة اليوم" : "أهم ٣ اليوم"}</h2>
          <p className="text-xs text-muted-foreground">{slots === 1 ? "الاثنين والثلاثاء: مهمة وحدة فقط — والباقي للأسرة." : "حدّدها الصبح. الأولى هي الأصعب — ابدأ فيها."}</p>
        </header>
        {!todayPrios.length && clock.minutes < 12 * 60 && (
          <p className="mb-3 rounded-lg bg-amber-500/10 p-2.5 text-xs font-bold text-amber-300">حدد أهم مهمة قبل ما تفتح أي شي ثاني.</p>
        )}
        <div className="space-y-2.5">
          {Array.from({ length: slots }, (_, i) => i + 1).map((rank) => {
            const p = todayPrios.find((x) => x.rank === rank);
            const t = p ? d.tasksById.get(p.task_id) : undefined;
            return t ? (
              <TaskCard key={rank} task={t} pieces={piecesOf.get(t.id)} actions={{ ...actions, onDelete: undefined }}
                accent={rank === 1 ? "border-amber-500/30 bg-amber-500/[0.05]" : undefined}
                badge={<span className={cn("rounded-full px-1.5 text-[10px] font-extrabold", rank === 1 ? "bg-amber-500/25 text-amber-200" : "bg-white/[0.06] text-muted-foreground")}>{num(rank)} · {RANK_LABEL[rank]}</span>} />
            ) : (
              <EmptySlot key={rank} rank={rank} candidates={others}
                onCreate={(title) => d.addTask(title, { rank })} onPick={(id) => d.pickPriority(rank, id)} />
            );
          })}
        </div>
      </section>

      {/* ── باقي مهام اليوم ── */}
      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="mb-3 text-base font-bold text-foreground">مهام اليوم</h2>
        <AddTask onAdd={(title, isQuick) => d.addTask(title, { quick: isQuick })} />
        {others.length ? (
          <div className="mt-3 space-y-2">{others.map((t) => <TaskCard key={t.id} task={t} pieces={piecesOf.get(t.id)} actions={actions} />)}</div>
        ) : (
          <p className="mt-3 text-center text-xs text-muted-foreground">{d.loading ? "..." : "ما فيه مهام ثانية — ركّز على أهم ٣."}</p>
        )}
        {doneToday.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-muted-foreground">منجزة اليوم ({num(doneToday.length)})</summary>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {doneToday.map((t) => <li key={t.id} className="flex items-center gap-1.5"><span className="text-emerald-400">✓</span> {t.title}</li>)}
            </ul>
          </details>
        )}
      </section>

      {!d.loading && (
        <EveningReview key={`${today}-${d.reviews[today] ? "s" : "n"}`} date={today} saved={d.reviews[today]}
          doneToday={doneToday} postponedToday={postponedToday} tasksById={d.tasksById}
          highlight={clock.minutes >= 21 * 60} onSave={d.saveReview} />
      )}

      {postponing && (
        <PostponeDialog task={postponing} today={today} onClose={() => setPostponing(null)}
          onPostpone={(reason, to) => d.postpone(postponing, reason, to)}
          onSplit={(reason, pieces) => d.split(postponing, reason, pieces)} />
      )}
    </div>
  );
}

function AddTask({ onAdd }: { onAdd: (title: string, quick: boolean) => Promise<unknown> }) {
  const [title, setTitle] = useState("");
  const [quick, setQuick] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onAdd(title, quick);
    setTitle(""); setQuick(false);
  };
  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مهمة جديدة…" className={inputCls} aria-label="مهمة جديدة" />
        <button type="submit" aria-label="أضف" disabled={!title.trim()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/20 text-violet-200 disabled:opacity-40"><Plus className="h-4 w-4" /></button>
      </div>
      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
        <input type="checkbox" checked={quick} onChange={(e) => setQuick(e.target.checked)} className="accent-sky-500" />
        <Zap className="h-3 w-3 text-sky-400" /> سريعة (أقل من دقيقتين)
      </label>
    </form>
  );
}

function EmptySlot({ rank, candidates, onCreate, onPick }: {
  rank: number; candidates: PersonalTask[]; onCreate: (title: string) => Promise<unknown>; onPick: (id: string) => Promise<unknown>;
}) {
  const [title, setTitle] = useState("");
  return (
    <div className={cn("rounded-xl border border-dashed p-3", rank === 1 ? "border-amber-500/40" : "border-border")}>
      <p className={cn("mb-2 text-[11px] font-bold", rank === 1 ? "text-amber-300" : "text-muted-foreground")}>{num(rank)} · {RANK_LABEL[rank]}</p>
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (title.trim()) { await onCreate(title); setTitle(""); } }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={rank === 1 ? "أصعب مهمة اليوم" : "مهمة"} className={inputCls} aria-label={`أولوية ${rank}`} />
        <button type="submit" disabled={!title.trim()} aria-label="حدّد" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-200 disabled:opacity-40"><Plus className="h-4 w-4" /></button>
      </form>
      {candidates.length > 0 && (
        <select value="" onChange={(e) => e.target.value && onPick(e.target.value)} aria-label="اختر من مهامك"
          className="mt-2 h-9 w-full rounded-lg border border-input bg-transparent px-2 text-xs text-muted-foreground outline-none dark:bg-input/30">
          <option value="">أو اختر من مهامك…</option>
          {candidates.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      )}
    </div>
  );
}
