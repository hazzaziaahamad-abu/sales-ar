"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, GripVertical, Loader2, Play, Plus, Target, Trash2, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SLICE_KINDS, type SliceKind } from "@/lib/focus-slices";
import { MANAGER_TASKS_CHANGED_EVENT, startFocus, useFocusSession } from "@/lib/focus-session";

/**
 * «مكتب الإنجاز» 🎯 — قائمة مهام المدير في شريط جانبي، تُسحب المهمة لمنطقة التركيز في المنتصف
 * (أو زر ▶ على الجوال) ← اختيار المدة ← «وضع التركيز» بالشاشة الكاملة والمؤقت (FocusOverlay).
 * الإنهاء يضيف دقائق التركيز للمهمة ويعلّمها منجزة.
 */

export interface ManagerTask {
  id: string;
  title: string;
  notes: string;
  kind: SliceKind;
  planned_minutes: number;
  minutes_spent: number;
  done_at: string | null;
  sort_order: number;
  created_at: string;
}

const num = (n: number) => n.toLocaleString("ar-SA");
/** مدد الإضافة السريعة — ٤٥ د فأكثر = عميقة 🔥. */
const ADD_PRESETS = [5, 15, 25, 45, 90];
const SESSION_PRESETS = [5, 15, 25, 45, 60, 90, 120];
const kindOf = (m: number): SliceKind => (m >= 45 ? "deep" : "shallow");
const dayKey = (iso: string | number) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
const fmtMin = (m: number) => (m >= 60 ? `${num(Math.floor(m / 60))} س${m % 60 ? ` ${num(m % 60)} د` : ""}` : `${num(m)} د`);

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "تعذّر الاتصال");
  return json as T;
}

export function FocusDesk() {
  const session = useFocusSession();
  const [tasks, setTasks] = useState<ManagerTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stagedId, setStagedId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCenter, setOverCenter] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const orderBefore = useRef<string>("");
  const centerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const { tasks } = await api<{ tasks: ManagerTask[] }>("/api/manager-tasks");
      setTasks(tasks);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener(MANAGER_TASKS_CHANGED_EVENT, load);
    return () => window.removeEventListener(MANAGER_TASKS_CHANGED_EVENT, load);
  }, [load]);

  const open = useMemo(() => tasks.filter((t) => !t.done_at), [tasks]);
  const today = dayKey(Date.now());
  const doneToday = useMemo(
    () => tasks.filter((t) => t.done_at && dayKey(t.done_at) === today).sort((a, b) => b.done_at!.localeCompare(a.done_at!)),
    [tasks, today],
  );
  const doneEarlier = useMemo(
    () => tasks.filter((t) => t.done_at && dayKey(t.done_at) !== today).sort((a, b) => b.done_at!.localeCompare(a.done_at!)),
    [tasks, today],
  );
  const staged = stagedId ? open.find((t) => t.id === stagedId) ?? null : null;
  const focusMinutesToday = doneToday.reduce((s, t) => s + (t.minutes_spent ?? 0), 0);

  // ─── العمليات ──────────────────────────────────────────────────────────────
  const patch = async (id: string, body: Record<string, unknown>) => {
    try {
      const { task } = await api<{ task: ManagerTask }>(`/api/manager-tasks/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      setTasks((p) => p.map((t) => (t.id === id ? task : t)));
    } catch (e) {
      alert((e as Error).message);
    }
  };
  const add = async (title: string, minutes: number) => {
    try {
      const { task } = await api<{ task: ManagerTask }>("/api/manager-tasks", { method: "POST", body: JSON.stringify({ title, minutes }) });
      setTasks((p) => [...p, task]);
      return true;
    } catch (e) {
      alert((e as Error).message);
      return false;
    }
  };
  const remove = async (t: ManagerTask) => {
    if (!confirm(`حذف «${t.title}»؟`)) return;
    try {
      await api(`/api/manager-tasks/${t.id}`, { method: "DELETE" });
      setTasks((p) => p.filter((x) => x.id !== t.id));
      if (stagedId === t.id) setStagedId(null);
    } catch (e) {
      alert((e as Error).message);
    }
  };
  const complete = async (t: ManagerTask, done: boolean) => {
    await patch(t.id, { done });
    if (done && stagedId === t.id) setStagedId(null);
  };

  // ─── السحب والإفلات ───────────────────────────────────────────────────────
  const onDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
    setDragId(id);
    orderBefore.current = open.map((t) => t.id).join(",");
  };
  // إعادة الترتيب داخل الشريط: نحرّك المسحوبة مكان المهمة اللي فوقها
  const onDragOverTask = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    setTasks((p) => {
      const from = p.findIndex((t) => t.id === dragId), to = p.findIndex((t) => t.id === targetId);
      if (from < 0 || to < 0) return p;
      const next = [...p];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };
  const onDragEnd = () => {
    setDragId(null);
    setOverCenter(false);
    const ids = tasks.filter((t) => !t.done_at).map((t) => t.id);
    if (ids.join(",") !== orderBefore.current) {
      api("/api/manager-tasks", { method: "PUT", body: JSON.stringify({ order: ids }) }).catch((e) => alert((e as Error).message));
    }
  };
  const stage = (id: string) => {
    setStagedId(id);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setTimeout(() => centerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  };
  const onDropCenter = (e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || dragId;
    setOverCenter(false);
    if (id && open.some((t) => t.id === id)) stage(id);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr] items-start" dir="rtl">
      {/* ── الشريط الجانبي: قائمة المهام ── */}
      <aside className="rounded-3xl glass-surface border border-border p-4 space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-extrabold text-foreground">قائمة المهام</h2>
          <span className="text-xs text-muted-foreground">{num(open.length)} مفتوحة</span>
        </div>
        <QuickAdd onAdd={add} />

        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
        ) : error ? (
          <p className="text-sm text-red-300 py-4 text-center">{error}</p>
        ) : open.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center leading-relaxed">ما فيه مهام مفتوحة.<br />اكتب أول مهمة فوق 👆</p>
        ) : (
          <ul className="space-y-2">
            {open.map((t) => (
              <TaskCard key={t.id} t={t}
                staged={t.id === stagedId} dragging={t.id === dragId}
                onDragStart={(e) => onDragStart(e, t.id)} onDragOver={() => onDragOverTask(t.id)} onDragEnd={onDragEnd}
                onStage={() => stage(t.id)} onDone={() => complete(t, true)} onDelete={() => remove(t)}
                onRename={(title) => patch(t.id, { title })} onMinutes={(minutes) => patch(t.id, { minutes })} />
            ))}
          </ul>
        )}

        {(doneToday.length > 0 || doneEarlier.length > 0) && (
          <div className="pt-2 border-t border-border">
            <button onClick={() => setShowDone((v) => !v)} className="w-full flex items-center justify-between text-xs font-bold text-muted-foreground hover:text-foreground py-1">
              <span>المنجزة ({num(doneToday.length + doneEarlier.length)})</span>
              <ChevronDown className={cn("w-4 h-4 transition", showDone && "rotate-180")} />
            </button>
            {showDone && (
              <ul className="mt-2 space-y-1.5">
                {[...doneToday, ...doneEarlier].map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-sm rounded-xl px-2.5 py-1.5 bg-white/[0.02]">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="flex-1 min-w-0 truncate text-muted-foreground line-through">{t.title}</span>
                    {t.minutes_spent > 0 && <span className="text-[10px] text-muted-foreground shrink-0">{fmtMin(t.minutes_spent)}</span>}
                    <button title="رجّعها للقائمة" onClick={() => complete(t, false)} className="p-1 text-muted-foreground hover:text-foreground"><Undo2 className="w-3.5 h-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </aside>

      {/* ── المنتصف: منطقة التركيز ── */}
      <section ref={centerRef} className="space-y-4 scroll-mt-4">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="منجزة اليوم" value={num(doneToday.length)} tone="emerald" />
          <Stat label="دقائق تركيز اليوم" value={fmtMin(focusMinutesToday)} tone="orange" />
          <Stat label="باقية" value={num(open.length)} tone="sky" />
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (!overCenter) setOverCenter(true); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCenter(false); }}
          onDrop={onDropCenter}
          className={cn(
            "relative min-h-[420px] rounded-3xl border-2 border-dashed flex items-center justify-center p-6 transition-all",
            overCenter ? "border-orange-400 bg-orange-500/10 scale-[1.01]" : dragId ? "border-orange-400/50 bg-orange-500/[0.04]" : "border-border bg-white/[0.015]",
          )}>
          <div className="pointer-events-none absolute inset-0 rounded-3xl opacity-60"
            style={{ background: "radial-gradient(500px 280px at 50% 40%, rgba(249,115,22,.10), transparent 70%)" }} />
          {session ? (
            <p className="relative text-muted-foreground text-center">جلسة تركيز شغّالة الحين — كمّلها أول 🎯</p>
          ) : staged && !overCenter ? (
            <StagedTask key={staged.id} t={staged} onBack={() => setStagedId(null)} onDone={() => complete(staged, true)} />
          ) : (
            <div className="relative text-center space-y-3 pointer-events-none">
              <div className={cn("mx-auto w-20 h-20 rounded-full flex items-center justify-center border-2 transition",
                overCenter ? "border-orange-400 bg-orange-500/20" : "border-border bg-white/[0.03]")}>
                <Target className={cn("w-9 h-9", overCenter ? "text-orange-300" : "text-muted-foreground")} />
              </div>
              <p className="text-xl font-extrabold text-foreground">{overCenter ? "أفلتها هنا 👇" : "اسحب مهمة هنا"}</p>
              <p className="text-sm text-muted-foreground">تبدأ جلسة تركيز بمؤقت. لا شي غيرها على الشاشة لين تخلص.</p>
              <p className="text-xs text-muted-foreground lg:hidden">على الجوال: اضغط ▶ جنب المهمة</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// ─── المكوّنات ────────────────────────────────────────────────────────────────

function QuickAdd({ onAdd }: { onAdd: (title: string, minutes: number) => Promise<boolean> }) {
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState(15);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const t = title.trim();
    if (!t || busy) return;
    setBusy(true);
    if (await onAdd(t, minutes)) setTitle("");
    setBusy(false);
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
          placeholder="مهمة جديدة…" maxLength={200}
          className="flex-1 min-w-0 rounded-xl border border-border bg-white/[0.03] px-3 py-2 text-sm focus:outline-none focus:border-orange-400/60" />
        <button onClick={submit} disabled={!title.trim() || busy}
          className="shrink-0 w-10 rounded-xl bg-orange-500 text-white flex items-center justify-center hover:bg-orange-400 disabled:opacity-40">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
        </button>
      </div>
      <MinutesPicker value={minutes} onChange={setMinutes} />
    </div>
  );
}

/** اختيار المدة: ⚡ سطحية (أقل من ٤٥ د) و🔥 عميقة (٤٥ د فأكثر). */
function MinutesPicker({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {ADD_PRESETS.map((m) => {
        const deep = kindOf(m) === "deep";
        return (
          <button key={m} onClick={() => onChange(m)}
            className={cn("flex items-center justify-center gap-1 text-xs font-bold py-1.5 rounded-full border transition whitespace-nowrap",
              value === m
                ? deep ? "bg-orange-500/15 text-orange-300 border-orange-400/40" : "bg-sky-500/15 text-sky-300 border-sky-400/40"
                : "border-border text-muted-foreground hover:text-foreground")}>
            <span>{SLICE_KINDS[kindOf(m)].icon}</span><span>{num(m)} د</span>
          </button>
        );
      })}
    </div>
  );
}

function TaskCard({ t, staged, dragging, onDragStart, onDragOver, onDragEnd, onStage, onDone, onDelete, onRename, onMinutes }: {
  t: ManagerTask; staged: boolean; dragging: boolean;
  onDragStart: (e: React.DragEvent) => void; onDragOver: () => void; onDragEnd: () => void;
  onStage: () => void; onDone: () => void; onDelete: () => void;
  onRename: (title: string) => void; onMinutes: (m: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(t.title);
  const save = () => {
    setEditing(false);
    const v = draft.trim();
    if (v && v !== t.title) onRename(v);
    else setDraft(t.title);
  };
  const deep = t.kind === "deep";
  return (
    <li draggable={!editing}
      onDragStart={onDragStart} onDragOver={(e) => { e.preventDefault(); onDragOver(); }} onDragEnd={onDragEnd}
      className={cn(
        "group flex items-start gap-2 rounded-2xl border px-2.5 py-2.5 bg-white/[0.03] transition select-none",
        !editing && "cursor-grab active:cursor-grabbing",
        deep ? "border-orange-400/25" : "border-border",
        staged && "ring-2 ring-orange-400/60",
        dragging && "opacity-40",
      )}>
      <GripVertical className="w-4 h-4 mt-0.5 text-muted-foreground/60 shrink-0 hidden lg:block" />
      <div className="flex-1 min-w-0">
        {editing ? (
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={save}
            onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") { setDraft(t.title); setEditing(false); } }}
            className="w-full bg-transparent border-b border-orange-400/60 text-sm focus:outline-none" />
        ) : (
          <p className="text-sm font-semibold text-foreground leading-snug break-words" onDoubleClick={() => { setDraft(t.title); setEditing(true); }} title="ضغطتين للتعديل">
            {t.title}
          </p>
        )}
        <div className="flex items-center gap-2 mt-1">
          <button title="تغيير المدة"
            onClick={() => onMinutes(ADD_PRESETS[(ADD_PRESETS.indexOf(t.planned_minutes) + 1) % ADD_PRESETS.length])}
            className={cn("flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap",
              deep ? "bg-orange-500/10 text-orange-300 border-orange-400/30" : "bg-sky-500/10 text-sky-300 border-sky-400/25")}>
            <span>{SLICE_KINDS[t.kind].icon}</span><span>{num(t.planned_minutes)} د</span>
          </button>
          {t.minutes_spent > 0 && <span className="text-[10px] text-muted-foreground">⏱ {fmtMin(t.minutes_spent)}</span>}
        </div>
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        <button title="للتركيز" onClick={onStage} className="p-1.5 rounded-full text-orange-300 hover:bg-orange-500/15"><Play className="w-3.5 h-3.5" /></button>
        <button title="أنجزت" onClick={onDone} className="p-1.5 rounded-full text-emerald-300 hover:bg-emerald-500/15"><Check className="w-3.5 h-3.5" /></button>
        <button title="حذف" onClick={onDelete} className="p-1.5 rounded-full text-muted-foreground hover:text-red-300 lg:opacity-0 lg:group-hover:opacity-100"><Trash2 className="w-3.5 h-3.5" /></button>
      </div>
    </li>
  );
}

function StagedTask({ t, onBack, onDone }: { t: ManagerTask; onBack: () => void; onDone: () => void }) {
  const [minutes, setMinutes] = useState(t.planned_minutes || 15);
  const k = SLICE_KINDS[t.kind];
  const start = () => {
    startFocus({ sliceId: t.id, title: t.title, parent: "", kind: kindOf(minutes), space: "ideas", manager: true, minutes: Math.min(240, Math.max(5, minutes)) });
  };
  return (
    <div className="relative w-full max-w-lg text-center space-y-5 animate-in zoom-in-95 fade-in duration-300">
      <button onClick={onBack} title="رجّعها للقائمة" className="absolute -top-2 left-0 p-1.5 rounded-full text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
      <span className={cn("inline-block text-xs font-bold px-3 py-1 rounded-full border",
        t.kind === "deep" ? "bg-orange-500/15 text-orange-300 border-orange-400/30" : "bg-sky-500/10 text-sky-300 border-sky-400/25")}>
        {k.icon} مهمة {k.label}{t.minutes_spent > 0 ? ` · سبق ركّزت عليها ${fmtMin(t.minutes_spent)}` : ""}
      </span>
      <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground leading-snug break-words">{t.title}</h2>
      <div>
        <p className="text-xs font-semibold text-muted-foreground mb-2">مدة الجلسة</p>
        <div className="flex flex-wrap justify-center gap-2">
          {SESSION_PRESETS.map((m) => (
            <button key={m} onClick={() => setMinutes(m)}
              className={cn("px-3.5 py-1.5 rounded-full text-sm font-bold border transition",
                minutes === m ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:text-foreground")}>
              {num(m)} د
            </button>
          ))}
          <label className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-border text-sm text-muted-foreground">
            <input type="number" min={5} max={240} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 0)}
              className="w-14 bg-transparent text-foreground font-bold text-center focus:outline-none" style={{ fontFamily: "system-ui, sans-serif" }} />
            د
          </label>
        </div>
      </div>
      <button onClick={start} disabled={minutes < 5}
        className="w-full flex items-center justify-center gap-2 py-4 rounded-full text-lg font-extrabold bg-orange-500 text-white shadow-lg shadow-orange-500/20 hover:bg-orange-400 disabled:opacity-50">
        <Play className="w-5 h-5" /> ابدأ التركيز
      </button>
      <button onClick={onDone} className="text-sm font-bold text-muted-foreground hover:text-emerald-300">
        <Check className="w-4 h-4 inline -mt-0.5" /> خلصتها بدون جلسة
      </button>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: "emerald" | "orange" | "sky" }) {
  const c = { emerald: "text-emerald-300", orange: "text-orange-300", sky: "text-sky-300" }[tone];
  return (
    <div className="rounded-2xl glass-surface border border-border px-3 py-3 text-center">
      <p className={cn("text-xl sm:text-2xl font-extrabold", c)}>{value}</p>
      <p className="text-[11px] text-muted-foreground mt-0.5">{label}</p>
    </div>
  );
}
