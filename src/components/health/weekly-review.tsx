"use client";

import { useMemo, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronLeft, ChevronRight, Download, Flame, Scale, Target, Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { heatStep, weekDays, weekEndOf, weekStats, type WeekStats } from "@/lib/health/weekly";
import { addDays, fmtDateAr, WEEKDAY_NAMES } from "@/lib/health/time";
import { sortLogs } from "@/lib/health/progression";
import type { HealthData } from "./use-health";
import { useDisciplineData, type DisciplineData } from "./use-discipline";

const num = (n: number, d = 0) => n.toLocaleString("ar-SA", { maximumFractionDigits: d });
/** تسلسلي بلون واحد (أخضر) فاتح ← غامق — يشتغل بالوضعين لأنه شفافية فوق السطح. */
const HEAT = ["bg-white/[0.05]", "bg-emerald-500/20", "bg-emerald-500/40", "bg-emerald-500/65", "bg-emerald-500/90"];
const WEEKS_BACK = 7;
const fmtHours = (min: number) => (min >= 60 ? `${num(min / 60, 1)} ساعة` : `${num(min)} دقيقة`);

export function WeeklyTab({ health }: { health: HealthData }) {
  const d = useDisciplineData(health.clock.ymd);
  return <WeeklyView health={health} d={d} />;
}

function Tile({ icon: Icon, label, value, sub, tone }: { icon: typeof Flame; label: string; value: string; sub?: string; tone: string }) {
  return (
    <div className="rounded-xl border border-border bg-white/[0.02] p-3">
      <Icon className={cn("mb-1 h-4 w-4", tone)} />
      <div className="text-lg font-extrabold leading-tight tabular-nums text-foreground">{value}</div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      {sub && <div className="text-[10px] text-muted-foreground/80">{sub}</div>}
    </div>
  );
}

export function WeeklyView({ health, d }: { health: HealthData; d: DisciplineData }) {
  const { goals, clock, habits, logs: bodyLogs } = health;
  const today = clock.ymd;
  const current = weekEndOf(today);
  const [end, setEnd] = useState(current);
  const [exporting, setExporting] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const oldest = addDays(current, -7 * WEEKS_BACK);

  const input = useMemo(() => goals && ({ goals, habits, priorities: d.priorities, tasks: d.tasks, logs: d.logs, focus: d.focus, bodyLogs }),
    [goals, habits, d.priorities, d.tasks, d.logs, d.focus, bodyLogs]);
  const w = useMemo(() => (input ? weekStats(input, end, today) : null), [input, end, today]);
  const history = useMemo(() => (input
    ? Array.from({ length: WEEKS_BACK + 1 }, (_, i) => weekStats(input, addDays(current, -7 * (WEEKS_BACK - i)), today))
    : []), [input, current, today]);

  if (!goals || !w) return null;

  const exportPng = async () => {
    if (!ref.current) return;
    setExporting(true);
    try {
      const { toPng } = await import("html-to-image");
      const bg = getComputedStyle(document.body).backgroundColor || "#0c0e14";
      const url = await toPng(ref.current, { backgroundColor: bg, pixelRatio: 2 });
      const name = `weekly-review-${w.end}.png`;
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) await navigator.share({ title: "المراجعة الأسبوعية", files: [file] });
      else { const a = document.createElement("a"); a.href = url; a.download = name; a.click(); }
    } catch { /* المستخدم ألغى المشاركة */ } finally { setExporting(false); }
  };

  const days = weekDays(end);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button aria-label="الأسبوع السابق" disabled={end <= oldest} onClick={() => setEnd(addDays(end, -7))}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
          <button aria-label="الأسبوع التالي" disabled={end >= current} onClick={() => setEnd(addDays(end, 7))}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
          {end !== current && <button onClick={() => setEnd(current)} className="px-2 text-xs text-violet-300 underline">هذا الأسبوع</button>}
        </div>
        <button onClick={exportPng} disabled={exporting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-2 text-xs font-bold text-foreground hover:bg-white/[0.1] disabled:opacity-50">
          <Download className="h-3.5 w-3.5" /> {exporting ? "..." : "صورة"}
        </button>
      </div>

      <div ref={ref} className="space-y-4" dir="rtl">
        <header>
          <h2 className="text-lg font-extrabold text-foreground">المراجعة الأسبوعية</h2>
          <p className="text-xs text-muted-foreground">
            {fmtDateAr(days[0], { day: "numeric", month: "long" })} – {fmtDateAr(end, { day: "numeric", month: "long", year: "numeric" })}
            {w.elapsedDays < 7 && ` · مرّ ${num(w.elapsedDays)} من ٧ أيام`}
          </p>
        </header>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Tile icon={Target} tone="text-emerald-400" label="نسبة الالتزام" value={w.compliancePct == null ? "—" : `${num(w.compliancePct)}٪`} sub={`أهم مهمة انجزت ${num(w.topDone)} من ${num(w.elapsedDays)}`} />
          <Tile icon={Flame} tone="text-amber-400" label="أيام منضبطة" value={`${num(w.disciplinedDays)} / ${num(w.elapsedDays)}`} sub="مهمة + مشي + نوم" />
          <Tile icon={Timer} tone="text-violet-400" label="ساعات التركيز" value={fmtHours(w.focusMin)} sub={`${num(w.sessions)} جلسة`} />
          <Tile icon={Scale} tone="text-sky-400" label="تغيّر الوزن"
            value={w.weightChange == null ? "—" : `${w.weightChange > 0 ? "+" : ""}${num(w.weightChange, 1)} كجم`}
            sub={w.weightEnd != null ? `الحالي ${num(w.weightEnd, 1)}` : "ما فيه قياس هالأسبوع"} />
        </div>

        <ComplianceGrid w={w} />
        <HistoryHeatmap weeks={history} selected={end} onSelect={setEnd} />
        <div className="grid gap-4 lg:grid-cols-2">
          <FocusBars w={w} />
          <ReasonsBars w={w} />
        </div>
        <WeightTrend logs={bodyLogs} target={goals.target_weight} milestones={goals.milestones} from={days[0]} to={end} />
      </div>
    </div>
  );
}

/** الأيام × البنود الستة للأسبوع المختار. */
function ComplianceGrid({ w }: { w: WeekStats }) {
  const items = w.days[0].compliance.items.map((i) => ({ key: i.key, label: i.label }));
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h3 className="mb-3 text-sm font-bold text-foreground">الالتزام اليومي</h3>
      <div>
        <table className="w-full table-fixed border-separate border-spacing-[3px] text-[11px]">
          <thead>
            <tr>
              <th className="w-[4.5rem]" />
              {w.days.map((d) => <th key={d.date} className="font-normal text-muted-foreground">{WEEKDAY_NAMES[new Date(`${d.date}T00:00:00Z`).getUTCDay()].replace("ال", "").slice(0, 3)}</th>)}
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.key}>
                <th scope="row" className="truncate text-start font-normal text-muted-foreground">{it.label}</th>
                {w.days.map((d) => {
                  const ok = d.compliance.items.find((x) => x.key === it.key)?.ok;
                  return (
                    <td key={d.date} title={`${fmtDateAr(d.date, { weekday: "long", day: "numeric", month: "short" })} — ${it.label}: ${d.future ? "لم يأتِ" : ok ? "تم" : "لا"}`}
                      className={cn("h-6 rounded-md", d.future ? "border border-dashed border-border" : ok ? "bg-emerald-500/70" : "bg-white/[0.05]")} />
                  );
                })}
              </tr>
            ))}
            <tr>
              <th scope="row" className="pt-1 text-start font-bold text-foreground">اليوم</th>
              {w.days.map((d) => (
                <td key={d.date} className="pt-1 text-center font-bold tabular-nums text-foreground">
                  {d.future ? "" : <>{num(d.compliance.pct)}٪{d.disciplined && <span className="block text-amber-400" aria-label="يوم منضبط">●</span>}</>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground"><span className="text-amber-400">●</span> يوم منضبط · المربع المنقّط = يوم ما جا</p>
    </section>
  );
}

/** ٨ أسابيع × ٧ أيام — نسبة الالتزام اليومية (تسلسلي أخضر). */
function HistoryHeatmap({ weeks, selected, onSelect }: { weeks: WeekStats[]; selected: string; onSelect: (end: string) => void }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h3 className="mb-3 text-sm font-bold text-foreground">خريطة الالتزام — آخر ٨ أسابيع</h3>
      <div className="space-y-1">
        {weeks.map((wk) => (
          <button key={wk.end} onClick={() => onSelect(wk.end)} aria-label={`أسبوع ينتهي ${fmtDateAr(wk.end)}`}
            className={cn("flex w-full items-center gap-1 rounded-lg p-0.5", wk.end === selected && "ring-1 ring-violet-400/60")}>
            <span className="w-14 shrink-0 text-start text-[10px] text-muted-foreground">{fmtDateAr(wk.end)}</span>
            {wk.days.map((d) => (
              <span key={d.date} title={d.future ? fmtDateAr(d.date) : `${fmtDateAr(d.date, { weekday: "long", day: "numeric", month: "short" })}: ${num(d.compliance.pct)}٪`}
                className={cn("h-5 flex-1 rounded", d.future ? "border border-dashed border-border" : HEAT[heatStep(d.compliance.pct)])} />
            ))}
            <span className="w-9 shrink-0 text-end text-[10px] tabular-nums text-muted-foreground">{wk.compliancePct == null ? "" : `${num(wk.compliancePct)}٪`}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
        أقل {HEAT.map((c, i) => <span key={i} className={cn("h-3 w-3 rounded-sm", c)} />)} أكثر
      </div>
    </section>
  );
}

function FocusBars({ w }: { w: WeekStats }) {
  const max = Math.max(60, ...w.days.map((d) => d.focusMin));
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h3 className="mb-1 text-sm font-bold text-foreground">ساعات التركيز</h3>
      <p className="mb-3 text-[11px] text-muted-foreground">جلسات «ابدأ الحين» — المجموع {fmtHours(w.focusMin)}</p>
      <div className="flex h-36 items-end gap-1.5">
        {w.days.map((d) => (
          <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            title={`${fmtDateAr(d.date, { weekday: "long", day: "numeric", month: "short" })}: ${num(d.focusMin)} دقيقة في ${num(d.sessions)} جلسة`}>
            {d.focusMin > 0 && <span className="text-[10px] tabular-nums text-muted-foreground">{num(d.focusMin)}</span>}
            <div className={cn("w-full max-w-8 rounded-t", d.future ? "border border-dashed border-border" : "bg-violet-500/70")}
              style={{ height: d.future ? 4 : `${Math.max(d.focusMin ? 4 : 2, (d.focusMin / max) * 100)}%` }} />
            <span className="text-[10px] text-muted-foreground">{WEEKDAY_NAMES[new Date(`${d.date}T00:00:00Z`).getUTCDay()].replace("ال", "").slice(0, 3)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function ReasonsBars({ w }: { w: WeekStats }) {
  const total = w.reasons.reduce((a, r) => a + r.count, 0);
  const max = Math.max(1, ...w.reasons.map((r) => r.count));
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h3 className="mb-1 text-sm font-bold text-foreground">أسباب التأجيل</h3>
      <p className="mb-3 text-[11px] text-muted-foreground">
        {total ? `${num(w.postponed)} تأجيل · ${num(w.split)} انقطعت بدل ما تتأجل` : "ما سجلت تأجيل هالأسبوع."}
      </p>
      <ul className="space-y-2">
        {w.reasons.map((r) => (
          <li key={r.reason} className="flex items-center gap-2 text-xs">
            <span className="w-20 shrink-0 text-muted-foreground">{r.label}</span>
            <div className="h-4 flex-1 overflow-hidden rounded bg-white/[0.04]">
              <div className="h-full rounded bg-amber-500/70" style={{ width: `${(r.count / max) * 100}%` }} />
            </div>
            <span className="w-6 shrink-0 text-end tabular-nums text-foreground">{num(r.count)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WeightTrend({ logs, target, milestones, from, to }: { logs: HealthData["logs"]; target: number; milestones: number[]; from: string; to: string }) {
  const data = sortLogs(logs).filter((l) => l.date >= addDays(to, -7 * 12)).map((l) => ({ t: Date.parse(`${l.date}T12:00:00Z`), weight: l.weight, date: l.date }));
  if (data.length < 2) return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h3 className="text-sm font-bold text-foreground">اتجاه الوزن</h3>
      <p className="mt-2 text-xs text-muted-foreground">يظهر بعد قياسين.</p>
    </section>
  );
  const ws = data.map((d) => d.weight);
  const yMin = Math.floor(Math.min(target, ...ws) - 1), yMax = Math.ceil(Math.max(...ws) + 1);
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h3 className="mb-2 text-sm font-bold text-foreground">اتجاه الوزن — آخر ١٢ أسبوع</h3>
      <div className="h-56 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} reversed
              tickFormatter={(t) => fmtDateAr(new Date(t).toISOString().slice(0, 10))} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} tickLine={false} axisLine={false} />
            <YAxis domain={[yMin, yMax]} orientation="right" width={36} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)", fontSize: 12 }}
              labelFormatter={(t) => fmtDateAr(new Date(Number(t)).toISOString().slice(0, 10), { weekday: "short", day: "numeric", month: "short" })}
              formatter={(v) => [`${num(Number(v), 1)} كجم`, "الوزن"]} />
            <ReferenceArea x1={Date.parse(`${from}T00:00:00Z`)} x2={Date.parse(`${to}T23:59:00Z`)} fill="#8b5cf6" fillOpacity={0.12} ifOverflow="hidden" />
            {milestones.filter((m) => m !== target && m >= yMin && m <= yMax).map((m) => (
              <ReferenceLine key={m} y={m} stroke="#F59E0B" strokeDasharray="2 4" strokeOpacity={0.6} />
            ))}
            {target >= yMin && <ReferenceLine y={target} stroke="#10B981" strokeDasharray="6 4" label={{ value: `الهدف ${target}`, fill: "#10B981", fontSize: 10, position: "insideBottomLeft" }} />}
            <Line type="monotone" dataKey="weight" stroke="#34d399" strokeWidth={2} dot={{ r: 4, fill: "#34d399" }} activeDot={{ r: 6 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-[10px] text-muted-foreground">المظلّل = الأسبوع المختار</p>
    </section>
  );
}
