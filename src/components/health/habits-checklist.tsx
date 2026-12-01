"use client";

import { useState } from "react";
import { Check, Droplets, Footprints, Minus, Moon, Plus, Users, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";
import { bedtimeTonight, habitScore, walkDone, walkTarget } from "@/lib/health/progression";
import { addDays, fmtClock, type RiyadhClock } from "@/lib/health/time";
import { emptyHabits } from "@/lib/health/defaults";
import type { DailyHabits, HealthGoals } from "@/lib/health/types";

const num = (n: number) => n.toLocaleString("ar-SA");

/** حقل رقمي يحفظ عند الخروج منه (مو مع كل ضغطة). يُعاد تهيئته بـ key={value} لما تتغير القيمة من برّا. */
function NumField({ value, onCommit, label, step = 1, className }: { value: number; onCommit: (n: number) => void; label: string; step?: number; className?: string }) {
  const [v, setV] = useState(String(value || ""));
  const commit = () => { const n = Math.max(0, Math.round(Number(v) || 0)); if (n !== value) onCommit(n); };
  return (
    <input
      inputMode="numeric" type="number" min={0} step={step} aria-label={label} placeholder="٠"
      value={v} onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className={cn("h-9 w-full rounded-lg border border-input bg-transparent px-2 text-center text-sm tabular-nums outline-none focus-visible:border-ring dark:bg-input/30", className)}
    />
  );
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={onClick}
      className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors",
        on ? "border-emerald-500/40 bg-emerald-500/20 text-emerald-400" : "border-border bg-white/[0.03] text-transparent hover:border-emerald-500/30")}
    >
      <Check className="h-4 w-4" />
    </button>
  );
}

function Row({ icon: Icon, color, title, sub, done, children, below }: {
  icon: typeof Check; color: string; title: string; sub?: React.ReactNode; done: boolean; children?: React.ReactNode; below?: React.ReactNode;
}) {
  return (
    <li className={cn("rounded-xl border p-3 transition-colors", done ? "border-emerald-500/25 bg-emerald-500/[0.06]" : "border-border bg-white/[0.02]")}>
      <div className="flex items-center gap-3">
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.05]", color)}><Icon className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <div className={cn("text-sm font-bold", done ? "text-emerald-300" : "text-foreground")}>{title}{done && " ✓"}</div>
          {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
        </div>
        {children}
      </div>
      {below && <div className="mt-2.5 ps-11">{below}</div>}
    </li>
  );
}

export function HabitsChecklist({ goals, habits, clock, onChange }: {
  goals: HealthGoals;
  habits: Record<string, DailyHabits>;
  clock: RiyadhClock;
  onChange: (date: string, patch: Partial<DailyHabits>) => void;
}) {
  const today = clock.ymd;
  const h = habits[today] ?? emptyHabits(today);
  const yesterday = addDays(today, -1);
  const y = habits[yesterday] ?? emptyHabits(yesterday);
  const walk = walkTarget(goals.start_date, today);
  const bed = bedtimeTonight(goals, today);
  const bedYesterday = bedtimeTonight(goals, yesterday);
  const score = habitScore(h, walk, goals.water_goal);
  const set = (patch: Partial<DailyHabits>) => onChange(today, patch);
  // صباحاً (قبل الظهر): نسأل عن نوم البارحة لو ما انسجّل
  const askLastNight = clock.minutes < 12 * 60 && !y.slept_on_time;

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <header className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-foreground">ممارسات اليوم</h2>
          <p className="text-xs text-muted-foreground">وقت الأسرة يُحسب إنجاز مثل المشي</p>
        </div>
        <div className="text-left">
          <div className="text-xl font-extrabold tabular-nums text-foreground">{num(score.pct)}٪</div>
          <div className="text-[10px] text-muted-foreground">{num(score.done)} من {num(score.total)}</div>
        </div>
      </header>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
        <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${score.pct}%` }} />
      </div>

      {askLastNight && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-sm">
          <span className="text-indigo-200">نمت البارحة على الموعد ({fmtClock(bedYesterday.minutes)})؟</span>
          <button onClick={() => onChange(yesterday, { slept_on_time: true })}
            className="rounded-lg bg-indigo-500/25 px-3 py-1.5 text-xs font-bold text-indigo-100 hover:bg-indigo-500/35">إيه ✓</button>
        </div>
      )}

      <ul className="space-y-2">
        <Row icon={Footprints} color="text-emerald-400" done={walkDone(h, walk)}
          title={`${goals.exercise} — الأسبوع ${num(walk.week)}`}
          sub={<>الهدف: {num(walk.minutes)} دقيقة أو {num(walk.steps)} خطوة</>}
          below={
            <div className="grid grid-cols-2 gap-2">
              <label className="text-center text-[10px] text-muted-foreground">
                <NumField key={`m${h.walk_minutes}`} label="دقائق المشي" value={h.walk_minutes} step={5} onCommit={(n) => set({ walk_minutes: n })} />دقيقة
              </label>
              <label className="text-center text-[10px] text-muted-foreground">
                <NumField key={`s${h.steps}`} label="الخطوات" value={h.steps} step={500} onCommit={(n) => set({ steps: n })} />خطوة
              </label>
            </div>
          } />

        <Row icon={Droplets} color="text-sky-400" done={h.water_cups >= goals.water_goal}
          title="شرب الماء" sub={<>{num(h.water_cups)} من {num(goals.water_goal)} أكواب</>}>
          <div className="flex shrink-0 items-center gap-1.5">
            <button aria-label="أنقص كوب" onClick={() => set({ water_cups: Math.max(0, h.water_cups - 1) })}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"><Minus className="h-4 w-4" /></button>
            <span className="w-6 text-center text-base font-bold tabular-nums">{num(h.water_cups)}</span>
            <button aria-label="أضف كوب" onClick={() => set({ water_cups: h.water_cups + 1 })}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"><Plus className="h-4 w-4" /></button>
          </div>
        </Row>

        <Row icon={UtensilsCrossed} color="text-amber-400" done={h.meals_ok}
          title="وجبات منتظمة" sub={<>بدون أكل بعد {fmtClock(goals.last_meal_time)}</>}>
          <Toggle label="وجبات منتظمة" on={h.meals_ok} onClick={() => set({ meals_ok: !h.meals_ok })} />
        </Row>

        <Row icon={Users} color="text-rose-400" done={h.family_done} title="وقت الأسرة" sub="محمي — بدون جوال وبدون شغل">
          <Toggle label="وقت الأسرة" on={h.family_done} onClick={() => set({ family_done: !h.family_done })} />
        </Row>

        <Row icon={Moon} color="text-indigo-400" done={h.slept_on_time}
          title="النوم في الموعد"
          sub={bed.atTarget
            ? <>موعد نوم الليلة: <b className="text-indigo-300">{fmtClock(bed.minutes)}</b> (الهدف)</>
            : <>موعد نوم الليلة: <b className="text-indigo-300">{fmtClock(bed.minutes)}</b> · يتقدّم ١٥ د بعد {num(bed.nextStepIn)} {bed.nextStepIn === 1 ? "يوم" : "أيام"} · الهدف {fmtClock(goals.sleep_target)}</>}>
          <Toggle label="النوم في الموعد" on={h.slept_on_time} onClick={() => set({ slept_on_time: !h.slept_on_time })} />
        </Row>
      </ul>
    </section>
  );
}
