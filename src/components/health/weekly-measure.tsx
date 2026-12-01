"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Info, Scale, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FAST_LOSS_WEEKS, fastLossStreak, sortLogs, weightForecast } from "@/lib/health/progression";
import { fmtDateAr, lastFriday, weekdayOf } from "@/lib/health/time";
import type { BodyLog, HealthGoals } from "@/lib/health/types";

const num = (n: number, d = 1) => n.toLocaleString("ar-SA", { maximumFractionDigits: d });
const C = { line: "#34d399", target: "#10B981", milestone: "#F59E0B", start: "#64748b", grid: "var(--border)", mid: "var(--muted-foreground)" };

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-border bg-white/[0.02] p-3">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 text-base font-extrabold leading-snug tabular-nums sm:text-lg", tone ?? "text-foreground")}>{value}</div>
      {sub && <div className="text-[10px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function WeeklyMeasure({ goals, logs, today, onSave, onDelete }: {
  goals: HealthGoals; logs: BodyLog[]; today: string;
  onSave: (l: Omit<BodyLog, "id">) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
}) {
  const isFriday = weekdayOf(today) === 5;
  const friday = lastFriday(today);
  const [date, setDate] = useState(friday);
  const [weight, setWeight] = useState("");
  const [waist, setWaist] = useState("");
  const [saving, setSaving] = useState(false);
  const loggedThisWeek = logs.some((l) => l.date >= friday);

  const f = weightForecast(logs, goals.start_weight, goals.target_weight);
  const fast = fastLossStreak(logs);
  const sorted = sortLogs(logs);
  const data = [
    ...(sorted.length && sorted[0].date > goals.start_date ? [{ date: goals.start_date, weight: goals.start_weight, label: fmtDateAr(goals.start_date) }] : []),
    ...sorted.map((l) => ({ date: l.date, weight: l.weight, label: fmtDateAr(l.date) })),
  ];
  const ws = data.map((d) => d.weight);
  const yMin = Math.floor(Math.min(goals.target_weight, ...ws) - 1);
  const yMax = Math.ceil(Math.max(goals.start_weight, ...ws) + 1);
  const lost = +(goals.start_weight - f.current).toFixed(1);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = Number(weight);
    if (!w || w < 30 || w > 300) return;
    setSaving(true);
    await onSave({ date, weight: Math.round(w * 10) / 10, waist: waist ? Math.round(Number(waist) * 10) / 10 : null });
    setSaving(false);
    setWeight(""); setWaist("");
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <header className="mb-3 flex items-center gap-2">
        <Scale className="h-4 w-4 text-emerald-400" />
        <h2 className="text-base font-bold text-foreground">القياس الأسبوعي</h2>
        <span className="text-xs text-muted-foreground">— كل جمعة</span>
      </header>

      {isFriday && !loggedThisWeek && (
        <div className="mb-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm font-bold text-emerald-300">
          اليوم جمعة — سجّل وزنك الصباحي.
        </div>
      )}

      <form onSubmit={submit} className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <label className="text-[11px] text-muted-foreground">التاريخ
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} required
            className="mt-1 h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring dark:bg-input/30" />
        </label>
        <label className="text-[11px] text-muted-foreground">الوزن (كجم)
          <input inputMode="decimal" type="number" step="0.1" min={30} max={300} value={weight} onChange={(e) => setWeight(e.target.value)} required placeholder={num(f.current)}
            className="mt-1 h-9 w-full rounded-lg border border-input bg-transparent px-2 text-center text-sm tabular-nums outline-none focus-visible:border-ring dark:bg-input/30" />
        </label>
        <label className="text-[11px] text-muted-foreground">الخصر (سم) — اختياري
          <input inputMode="decimal" type="number" step="0.5" min={30} max={250} value={waist} onChange={(e) => setWaist(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-input bg-transparent px-2 text-center text-sm tabular-nums outline-none focus-visible:border-ring dark:bg-input/30" />
        </label>
        <button type="submit" disabled={saving || !weight}
          className="h-9 self-end rounded-lg bg-emerald-500/20 px-4 text-sm font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40">
          {saving ? "..." : "سجّل"}
        </button>
      </form>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="الحالي" value={`${num(f.current)} كجم`} sub={lost > 0 ? `نزلت ${num(lost)} كجم` : lost < 0 ? `زدت ${num(-lost)} كجم` : "من البداية"} />
        <Stat label="المتبقي للهدف" value={f.remaining ? `${num(f.remaining)} كجم` : "وصلت 🎯"} sub={`الهدف ${num(goals.target_weight)} كجم`} tone="text-emerald-300" />
        <Stat label="متوسط النزول" value={f.ratePerWeek == null ? "—" : `${num(f.ratePerWeek, 2)} كجم`}
          sub={f.ratePerWeek == null ? "يحتاج قياسين بفارق أسبوع" : `أسبوعياً · آخر ${num(Math.min(28, f.basisDays), 0)} يوم`} />
        <Stat label="التاريخ المتوقع" value={f.eta ? fmtDateAr(f.eta, { day: "numeric", month: "long" }) : "—"}
          sub={f.eta ? fmtDateAr(f.eta, { year: "numeric" }) : f.ratePerWeek != null && f.ratePerWeek <= 0.05 ? "ما فيه نزول حالياً" : undefined} />
      </div>

      {fast >= FAST_LOSS_WEEKS && (
        <div className="mb-4 flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>للإشارة فقط: النزول كان أسرع من ١ كجم/أسبوع لـ {num(fast, 0)} أسابيع متتالية.</span>
        </div>
      )}

      {data.length >= 2 ? (
        <div className="h-64 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 8 }}>
              <CartesianGrid stroke={C.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: C.mid, fontSize: 11 }} tickLine={false} axisLine={false} reversed />
              <YAxis domain={[yMin, yMax]} tick={{ fill: C.mid, fontSize: 11 }} tickLine={false} axisLine={false} orientation="right" width={40} />
              <Tooltip
                contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)", fontSize: 12 }}
                formatter={(v) => [`${num(Number(v))} كجم`, "الوزن"]}
              />
              {goals.milestones.filter((m) => m !== goals.target_weight).map((m) => (
                <ReferenceLine key={m} y={m} stroke={C.milestone} strokeDasharray="2 4" strokeOpacity={0.7}
                  label={{ value: `مرحلة ${m}`, fill: C.milestone, fontSize: 10, position: "insideTopLeft" }} />
              ))}
              <ReferenceLine y={goals.target_weight} stroke={C.target} strokeDasharray="6 4" strokeWidth={1.5}
                label={{ value: `الهدف ${goals.target_weight}`, fill: C.target, fontSize: 10, position: "insideBottomLeft" }} />
              <Line type="monotone" dataKey="weight" stroke={C.line} strokeWidth={2.5} dot={{ r: 3, fill: C.line }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
          الرسم يظهر بعد قياسين.
        </p>
      )}

      {sorted.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs text-muted-foreground">السجل ({num(sorted.length, 0)})</summary>
          <ul className="mt-2 divide-y divide-border">
            {[...sorted].reverse().map((l) => (
              <li key={l.id} className="flex items-center justify-between py-1.5">
                <span className="text-muted-foreground">{fmtDateAr(l.date, { weekday: "short", day: "numeric", month: "short" })}</span>
                <span className="tabular-nums">{num(l.weight)} كجم{l.waist != null && <span className="text-muted-foreground"> · خصر {num(l.waist)}</span>}</span>
                <button aria-label="حذف القياس" onClick={() => { if (confirm("حذف هذا القياس؟")) onDelete(l.id); }}
                  className="p-1 text-muted-foreground hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
