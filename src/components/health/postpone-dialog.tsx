"use client";

import { useState } from "react";
import { Plus, Scissors, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { POSTPONE_REASONS, postponeTargets } from "@/lib/health/discipline";
import type { PersonalTask, PostponeReason } from "@/lib/health/types";

/** «ليش؟» — وإذا كبيرة/غامضة نقترح «قطع البيتزا» بدل التأجيل. */
export function PostponeDialog({ task, today, onClose, onPostpone, onSplit }: {
  task: PersonalTask; today: string; onClose: () => void;
  onPostpone: (reason: PostponeReason, to: string) => Promise<unknown>;
  onSplit: (reason: PostponeReason, pieces: string[]) => Promise<unknown>;
}) {
  const [reason, setReason] = useState<PostponeReason | null>(null);
  const [pieces, setPieces] = useState(["", "", ""]);
  const [busy, setBusy] = useState(false);
  const meta = reason ? POSTPONE_REASONS[reason] : null;
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); onClose(); } finally { setBusy(false); } };
  const filled = pieces.filter((p) => p.trim()).length;

  return (
    <div role="dialog" aria-modal="true" aria-label="تأجيل مهمة" className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div dir="rtl" className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-border bg-card p-4 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">تأجيل</p>
            <p className="break-words text-sm font-bold text-foreground">{task.title}</p>
          </div>
          <button aria-label="إغلاق" onClick={onClose} className="p-1 text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>

        <p className="mb-2 text-sm font-bold text-foreground">ليش؟</p>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {(Object.keys(POSTPONE_REASONS) as PostponeReason[]).map((r) => (
            <button key={r} onClick={() => setReason(r)}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-bold transition-colors",
                reason === r ? "border-amber-500/50 bg-amber-500/20 text-amber-200" : "border-border text-muted-foreground hover:text-foreground")}>
              {POSTPONE_REASONS[r].label}
            </button>
          ))}
        </div>

        {meta && <p className="mb-3 rounded-lg bg-white/[0.04] p-2.5 text-xs text-muted-foreground">{meta.hint}</p>}

        {meta?.split && (
          <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-amber-200"><Scissors className="h-4 w-4" /> قطّعها بدل ما تأجلها</p>
            <div className="space-y-1.5">
              {pieces.map((p, i) => (
                <input key={i} value={p} placeholder={i === 0 ? "القطعة ١ — أول خطوة واضحة" : `القطعة ${(i + 1).toLocaleString("ar-SA")}`}
                  onChange={(e) => setPieces((arr) => arr.map((x, j) => (j === i ? e.target.value : x)))}
                  className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring dark:bg-input/30" />
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between">
              {pieces.length < 8 && (
                <button onClick={() => setPieces((a) => [...a, ""])} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Plus className="h-3 w-3" /> قطعة</button>
              )}
              <button disabled={busy || !filled} onClick={() => run(() => onSplit(reason!, pieces))}
                className="rounded-lg bg-amber-500/25 px-4 py-2 text-xs font-extrabold text-amber-100 disabled:opacity-40">
                قطّعها ({filled.toLocaleString("ar-SA")})
              </button>
            </div>
          </div>
        )}

        {reason && (
          <div>
            <p className="mb-2 text-xs text-muted-foreground">{meta?.split ? "أو أجّلها كما هي إلى:" : "لمتى؟"}</p>
            <div className="grid grid-cols-3 gap-2">
              {postponeTargets(today).map((o) => (
                <button key={o.date} disabled={busy} onClick={() => run(() => onPostpone(reason, o.date))}
                  className="rounded-lg border border-border py-2 text-xs font-bold text-foreground hover:bg-white/[0.04] disabled:opacity-40">{o.label}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
