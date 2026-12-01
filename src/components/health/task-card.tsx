"use client";

import { useState } from "react";
import { Check, Clock, Play, Scissors, Trash2, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PersonalTask } from "@/lib/health/types";

const num = (n: number) => n.toLocaleString("ar-SA");

export interface TaskActions {
  onDone: (t: PersonalTask, done: boolean) => void;
  onStart: (t: PersonalTask) => void;
  onPostpone: (t: PersonalTask) => void;
  onDelete?: (t: PersonalTask) => void;
}

export function DoneBox({ done, onClick, label }: { done: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={label} onClick={onClick}
      className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors",
        done ? "border-emerald-500/40 bg-emerald-500/20 text-emerald-400" : "border-border bg-white/[0.03] text-transparent hover:border-emerald-500/40")}>
      <Check className="h-4 w-4" />
    </button>
  );
}

/** مهمة + «ابدأ الحين» + «أجّل»، والقطع (المهام الفرعية) تحتها. */
export function TaskCard({ task, pieces = [], actions, accent, badge, compact }: {
  task: PersonalTask; pieces?: PersonalTask[]; actions: TaskActions; accent?: string; badge?: React.ReactNode; compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const done = !!task.done_at;
  const donePieces = pieces.filter((p) => p.done_at).length;
  const run = async (fn: () => unknown) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  return (
    <div className={cn("rounded-xl border p-3", done ? "border-emerald-500/20 bg-emerald-500/[0.05]" : accent ?? "border-border bg-white/[0.02]")}>
      <div className="flex items-start gap-2.5">
        <DoneBox done={done} label={`إنجاز: ${task.title}`} onClick={() => run(() => actions.onDone(task, !done))} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {badge}
            <span className={cn("break-words text-sm font-bold", done ? "text-muted-foreground line-through" : "text-foreground")}>{task.title}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-muted-foreground">
            {pieces.length > 0 && <span className="inline-flex items-center gap-0.5"><Scissors className="h-3 w-3" /> {num(donePieces)}/{num(pieces.length)} قطع</span>}
            {task.postpone_count > 0 && (
              <span className={task.postpone_count >= 2 ? "font-bold text-amber-400" : ""}>
                <Clock className="me-0.5 inline h-3 w-3" />أُجّلت ×{num(task.postpone_count)}{task.postpone_count >= 2 && " — قطّعها؟"}
              </span>
            )}
          </div>
        </div>
        {actions.onDelete && !compact && (
          <button aria-label="حذف" onClick={() => { if (confirm(`حذف «${task.title}»؟`)) run(() => actions.onDelete!(task)); }}
            className="p-1 text-muted-foreground/60 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
        )}
      </div>

      {!done && (
        <div className="mt-2.5 flex gap-2 ps-9">
          <button disabled={busy} onClick={() => actions.onStart(task)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 py-2 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50">
            <Play className="h-3.5 w-3.5" /> ابدأ الحين
          </button>
          <button disabled={busy} onClick={() => actions.onPostpone(task)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50">
            <Clock className="h-3.5 w-3.5" /> أجّل
          </button>
        </div>
      )}

      {pieces.length > 0 && (
        <ul className="mt-2.5 space-y-1.5 border-s-2 border-amber-500/30 ps-3 ms-3.5">
          {pieces.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <DoneBox done={!!p.done_at} label={`إنجاز قطعة: ${p.title}`} onClick={() => run(() => actions.onDone(p, !p.done_at))} />
              <span className={cn("min-w-0 flex-1 break-words text-xs", p.done_at ? "text-muted-foreground line-through" : "text-foreground")}>{p.title}</span>
              {!p.done_at && (
                <button aria-label={`ابدأ: ${p.title}`} onClick={() => actions.onStart(p)}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300"><Play className="h-3.5 w-3.5" /></button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** قاعدة الدقيقتين — أعلى القائمة. */
export function QuickTask({ task, onDone }: { task: PersonalTask; onDone: (t: PersonalTask) => void }) {
  return (
    <li className="flex items-center gap-2 rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-2.5">
      <Zap className="h-4 w-4 shrink-0 text-sky-400" />
      <span className="min-w-0 flex-1 break-words text-sm text-foreground">{task.title}</span>
      <button onClick={() => onDone(task)} className="shrink-0 rounded-lg bg-sky-500/25 px-3 py-1.5 text-xs font-extrabold text-sky-100 hover:bg-sky-500/35">
        نفّذ فورًا ✓
      </button>
    </li>
  );
}
