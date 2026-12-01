"use client";

import { useState } from "react";
import { Lock, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BLOCK_TYPE_LABEL } from "@/lib/health/defaults";
import { WEEKDAY_NAMES, toMin } from "@/lib/health/time";
import type { BlockType, HealthGoals, ScheduleBlock } from "@/lib/health/types";
import type { HealthData } from "./use-health";
import { BLOCK_STYLE } from "./block-style";

const inputCls = "mt-1 h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring dark:bg-input/30";

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block text-[11px] text-muted-foreground">
      {label}{children}{hint && <span className="mt-0.5 block text-[10px] opacity-70">{hint}</span>}
    </label>
  );
}

function GoalsForm({ goals, onSave }: { goals: HealthGoals; onSave: HealthData["updateGoals"] }) {
  const [f, setF] = useState({
    start_weight: String(goals.start_weight), target_weight: String(goals.target_weight),
    milestones: goals.milestones.join("، "), start_date: goals.start_date, exercise: goals.exercise,
    sleep_current: goals.sleep_current, sleep_target: goals.sleep_target, wake_time: goals.wake_time,
    water_goal: String(goals.water_goal), last_meal_time: goals.last_meal_time,
    focus_minutes: String(goals.focus_minutes), whatsapp_phone: goals.whatsapp_phone ?? "",
  });
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const milestones = f.milestones.split(/[،,\s]+/).map(Number).filter((n) => n > 0).sort((a, b) => b - a);
    const target = Number(f.target_weight);
    if (!milestones.includes(target)) milestones.push(target);
    const g = await onSave({
      start_weight: Number(f.start_weight), target_weight: target, milestones, start_date: f.start_date,
      exercise: f.exercise.trim() || "مشي", sleep_current: f.sleep_current, sleep_target: f.sleep_target,
      wake_time: f.wake_time, water_goal: Number(f.water_goal) || 8, last_meal_time: f.last_meal_time,
      focus_minutes: Number(f.focus_minutes) || 25, whatsapp_phone: f.whatsapp_phone.trim() || null,
    });
    setMsg(g ? "انحفظ ✓" : "تعذّر الحفظ");
    setTimeout(() => setMsg(null), 2500);
  };

  return (
    <form onSubmit={save} className="rounded-2xl border border-border bg-card p-4">
      <h2 className="mb-3 text-base font-bold text-foreground">الأهداف</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="الوزن الابتدائي (كجم)"><input className={inputCls} type="number" step="0.1" inputMode="decimal" value={f.start_weight} onChange={set("start_weight")} required /></Field>
        <Field label="الوزن المستهدف (كجم)"><input className={inputCls} type="number" step="0.1" inputMode="decimal" value={f.target_weight} onChange={set("target_weight")} required /></Field>
        <Field label="المراحل" hint="مفصولة بفاصلة"><input className={inputCls} value={f.milestones} onChange={set("milestones")} /></Field>
        <Field label="تاريخ البدء" hint="منه يتدرّج المشي والنوم"><input className={inputCls} type="date" value={f.start_date} onChange={set("start_date")} required /></Field>
        <Field label="الرياضة"><input className={inputCls} value={f.exercise} onChange={set("exercise")} /></Field>
        <Field label="أكواب الماء/يوم"><input className={inputCls} type="number" min={1} max={30} inputMode="numeric" value={f.water_goal} onChange={set("water_goal")} /></Field>
        <Field label="النوم الحالي"><input className={inputCls} type="time" value={f.sleep_current} onChange={set("sleep_current")} /></Field>
        <Field label="النوم المستهدف"><input className={inputCls} type="time" value={f.sleep_target} onChange={set("sleep_target")} /></Field>
        <Field label="الاستيقاظ"><input className={inputCls} type="time" value={f.wake_time} onChange={set("wake_time")} /></Field>
        <Field label="بدون أكل بعد"><input className={inputCls} type="time" value={f.last_meal_time} onChange={set("last_meal_time")} /></Field>
        <Field label="مدة التركيز (دقيقة)"><input className={inputCls} type="number" min={5} max={180} inputMode="numeric" value={f.focus_minutes} onChange={set("focus_minutes")} /></Field>
        <Field label="رقم واتساب للمدرب" hint="رسائل المدرب توصل عليه"><input className={inputCls} dir="ltr" inputMode="tel" placeholder="05XXXXXXXX" value={f.whatsapp_phone} onChange={set("whatsapp_phone")} /></Field>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-4 py-2 text-sm font-bold text-emerald-300 hover:bg-emerald-500/30">
          <Save className="h-4 w-4" /> حفظ الأهداف
        </button>
        {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      </div>
    </form>
  );
}

type Draft = Omit<ScheduleBlock, "id"> & { id?: string };
const TYPES = Object.keys(BLOCK_TYPE_LABEL) as BlockType[];

function BlockRow({ b, onSave, onDelete }: { b: Draft; onSave: (d: Draft) => Promise<unknown>; onDelete?: () => void }) {
  const [d, setD] = useState<Draft>(b);
  const dirty = JSON.stringify(d) !== JSON.stringify(b);
  const invalid = !d.title.trim() || (!!d.end_time && toMin(d.end_time) <= toMin(d.start_time) && d.end_time !== "00:00");
  const st = BLOCK_STYLE[d.type];
  return (
    <li className={cn("rounded-xl border p-2.5", d.protected ? "border-rose-500/30" : "border-border")}>
      <div className="grid grid-cols-[1fr_1fr] gap-2 sm:grid-cols-[5.5rem_5.5rem_1fr_7rem_auto]">
        <input aria-label="البداية" type="time" value={d.start_time} onChange={(e) => setD({ ...d, start_time: e.target.value })} className={inputCls + " mt-0"} />
        <input aria-label="النهاية" type="time" value={d.end_time ?? ""} onChange={(e) => setD({ ...d, end_time: e.target.value || null })} className={inputCls + " mt-0"} title="اتركه فاضي لحدث نقطي" />
        <input aria-label="العنوان" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} className={cn(inputCls, "col-span-2 mt-0 sm:col-span-1")} />
        <select aria-label="النوع" value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as BlockType })} className={cn(inputCls, "mt-0", st.text)}>
          {TYPES.map((t) => <option key={t} value={t}>{BLOCK_TYPE_LABEL[t]}</option>)}
        </select>
        <div className="flex items-center justify-end gap-1">
          <button type="button" aria-pressed={d.protected} title="محمي (صمت الإشعارات)" onClick={() => setD({ ...d, protected: !d.protected })}
            className={cn("flex h-9 w-9 items-center justify-center rounded-lg border", d.protected ? "border-rose-500/40 bg-rose-500/15 text-rose-400" : "border-border text-muted-foreground")}>
            <Lock className="h-4 w-4" />
          </button>
          {dirty && (
            <button type="button" disabled={invalid} onClick={async () => { await onSave(d); if (!b.id) setD(b); }}
              className="flex h-9 items-center gap-1 rounded-lg bg-emerald-500/20 px-3 text-xs font-bold text-emerald-300 disabled:opacity-40">
              <Save className="h-3.5 w-3.5" /> {b.id ? "حفظ" : "أضف"}
            </button>
          )}
          {onDelete && (
            <button type="button" aria-label="حذف" onClick={() => { if (confirm(`حذف «${b.title}»؟`)) onDelete(); }}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
          )}
        </div>
      </div>
    </li>
  );
}

function ScheduleEditor({ data, initialDay }: { data: HealthData; initialDay: number }) {
  const [day, setDay] = useState(initialDay);
  const [copyOpen, setCopyOpen] = useState(false);
  const blocks = data.blocks.filter((b) => b.weekday === day).sort((a, b) => toMin(a.start_time) - toMin(b.start_time));
  const blank: Draft = { weekday: day, start_time: "", end_time: null, type: "work", title: "", protected: false };

  const copyTo = async (targets: number[]) => {
    for (const t of targets) {
      for (const old of data.blocks.filter((b) => b.weekday === t)) await data.removeBlock(old.id);
      for (const b of blocks) {
        const { id: _id, ...rest } = b;
        void _id;
        await data.upsertBlock({ ...rest, weekday: t });
      }
    }
    setCopyOpen(false);
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-foreground">الجدول اليومي</h2>
        <button onClick={() => { if (confirm("يمسح الجدول كله ويرجّع النسختين الافتراضيتين. متأكد؟")) data.resetBlocks(); }}
          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          <RotateCcw className="h-3.5 w-3.5" /> الافتراضي
        </button>
      </header>
      <div className="mb-3 flex gap-1 overflow-x-auto pb-1">
        {WEEKDAY_NAMES.map((n, i) => (
          <button key={i} onClick={() => setDay(i)}
            className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-bold", day === i ? "bg-violet-500/20 text-violet-300" : "bg-white/[0.04] text-muted-foreground")}>
            {n}
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        {blocks.map((b) => (
          <BlockRow key={`${b.id}-${b.start_time}-${b.end_time}-${b.title}-${b.type}-${b.protected}`} b={b}
            onSave={(d) => data.upsertBlock(d)} onDelete={() => data.removeBlock(b.id)} />
        ))}
        <BlockRow key={`new-${day}-${blocks.length}`} b={blank} onSave={(d) => data.upsertBlock({ ...d, weekday: day })} />
      </ul>
      <p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground"><Plus className="h-3 w-3" /> الصف الأخير لإضافة بلوك. اترك «النهاية» فاضية للأحداث النقطية (خطة اليوم، النوم).</p>

      <div className="mt-3 border-t border-border pt-3">
        {!copyOpen ? (
          <button onClick={() => setCopyOpen(true)} className="text-xs text-violet-300 underline">انسخ جدول {WEEKDAY_NAMES[day]} لأيام ثانية…</button>
        ) : (
          <CopyPicker from={day} onCancel={() => setCopyOpen(false)} onCopy={copyTo} />
        )}
      </div>
    </section>
  );
}

function CopyPicker({ from, onCopy, onCancel }: { from: number; onCopy: (days: number[]) => void; onCancel: () => void }) {
  const [sel, setSel] = useState<number[]>([]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {WEEKDAY_NAMES.map((n, i) => i === from ? null : (
          <button key={i} onClick={() => setSel((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]))}
            className={cn("rounded-full px-3 py-1 text-xs", sel.includes(i) ? "bg-violet-500/25 text-violet-200" : "bg-white/[0.04] text-muted-foreground")}>{n}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <button disabled={!sel.length} onClick={() => { if (confirm("يستبدل جدول الأيام المختارة. متأكد؟")) onCopy(sel); }}
          className="rounded-lg bg-violet-500/20 px-3 py-1.5 text-xs font-bold text-violet-200 disabled:opacity-40">انسخ</button>
        <button onClick={onCancel} className="text-xs text-muted-foreground">إلغاء</button>
      </div>
    </div>
  );
}

function CoachTest({ hasPhone }: { hasPhone: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | string>("idle");
  const label: Record<string, string> = { sent: "وصلت ✓", skipped: "ما انرسلت", failed: "فشلت" };
  const reason: Record<string, string> = { no_phone: "احفظ رقم الواتساب أول", wa_not_configured: "بوابة الواتساب غير مضبوطة" };
  const run = async () => {
    setState("busy");
    try {
      const r = await fetch("/api/coach/test", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "تعذّر");
      const w = j.results.whatsapp, a = j.results.in_app;
      setState(`داخل التطبيق: ${label[a.status] ?? a.status} · واتساب: ${label[w.status] ?? w.status}${w.error ? ` (${reason[w.error] ?? w.error})` : ""}`);
    } catch (e) { setState((e as Error).message); }
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="text-base font-bold text-foreground">المدرب</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        يرسل داخل التطبيق وعلى الواتساب: ٥:٤٥ خطة اليوم · قبل المشي بربع ساعة · ٩:١٥ م تهدئة · الجمعة الوزن والمراجعة الأسبوعية (تتأجل لصباح السبت).
        ما يرسل شي وقت الأسرة ولا بعد ٩:٣٠ م — يتأجل.
      </p>
      <button onClick={run} disabled={state === "busy"}
        className="mt-3 rounded-lg bg-cyan-500/20 px-4 py-2 text-sm font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50">
        {state === "busy" ? "..." : "أرسل رسالة تجربة"}
      </button>
      {!hasPhone && <p className="mt-2 text-[11px] text-amber-300">رقم الواتساب فاضي — احفظه فوق عشان توصل رسائل الواتساب.</p>}
      {state !== "idle" && state !== "busy" && <p className="mt-2 text-xs text-muted-foreground">{state}</p>}
    </section>
  );
}

export function HealthSettings({ data }: { data: HealthData }) {
  if (!data.goals) return null;
  return (
    <div className="space-y-4">
      <GoalsForm key={data.goals.start_date + data.goals.target_weight} goals={data.goals} onSave={data.updateGoals} />
      <CoachTest hasPhone={!!data.goals.whatsapp_phone} />
      <ScheduleEditor data={data} initialDay={data.clock.weekday} />
    </div>
  );
}
