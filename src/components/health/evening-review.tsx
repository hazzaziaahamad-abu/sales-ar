"use client";

import { useState } from "react";
import { Moon, Save } from "lucide-react";
import { cn } from "@/lib/utils";
import { POSTPONE_REASONS } from "@/lib/health/discipline";
import type { DailyReview, PersonalTask, ProcrastinationEntry } from "@/lib/health/types";

const area = "mt-1 w-full rounded-lg border border-input bg-transparent p-2 text-sm outline-none focus-visible:border-ring dark:bg-input/30";

/** مراجعة الدقيقتين — تتعبّى تلقائياً من اليوم، وأنت تعدّل وتحفظ. */
export function EveningReview({ date, saved, doneToday, postponedToday, tasksById, highlight, onSave }: {
  date: string; saved?: DailyReview; doneToday: PersonalTask[]; postponedToday: ProcrastinationEntry[];
  tasksById: Map<string, PersonalTask>; highlight: boolean; onSave: (r: DailyReview) => Promise<unknown>;
}) {
  const auto: DailyReview = {
    date,
    done_text: doneToday.map((t) => `• ${t.title}`).join("\n"),
    postponed_text: postponedToday.map((l) => `• ${tasksById.get(l.task_id)?.title ?? "مهمة"} (${POSTPONE_REASONS[l.reason].label}${l.split_into ? " — انقطعت" : ""})`).join("\n"),
    why: "",
    tomorrow_top: "",
  };
  const [r, setR] = useState<DailyReview>(saved ?? auto);
  const [state, setState] = useState<"idle" | "saving" | "saved">(saved ? "saved" : "idle");
  const set = (k: keyof DailyReview) => (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => { setR((p) => ({ ...p, [k]: e.target.value })); setState("idle"); };

  return (
    <section id="review" className={cn("scroll-mt-20 rounded-2xl border bg-card p-4", highlight ? "border-indigo-500/40 ring-1 ring-indigo-500/30" : "border-border")}>
      <header className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><Moon className="h-4 w-4 text-indigo-400" /> المراجعة المسائية</h2>
        <span className="text-[11px] text-muted-foreground">دقيقتين</span>
      </header>
      <div className="space-y-3">
        <label className="block text-xs text-muted-foreground">وش أنجزت؟
          <textarea rows={Math.max(2, r.done_text.split("\n").length)} className={area} value={r.done_text} onChange={set("done_text")} />
        </label>
        <label className="block text-xs text-muted-foreground">وش أجّلت؟
          <textarea rows={Math.max(2, r.postponed_text.split("\n").length)} className={area} value={r.postponed_text} onChange={set("postponed_text")} />
        </label>
        <label className="block text-xs text-muted-foreground">وليش؟ (بصراحة)
          <textarea rows={2} className={area} value={r.why} onChange={set("why")} />
        </label>
        <label className="block text-xs text-muted-foreground">أهم مهمة لبكرة <span className="opacity-70">— تنحط تلقائياً في خانة «الأصعب أولاً»</span>
          <input className={cn(area, "h-10")} value={r.tomorrow_top} onChange={set("tomorrow_top")} placeholder="مهمة وحدة واضحة" />
        </label>
        <button disabled={state === "saving"} onClick={async () => { setState("saving"); const ok = await onSave(r); setState(ok === false ? "idle" : "saved"); }}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-500/25 py-2.5 text-sm font-extrabold text-indigo-100 hover:bg-indigo-500/35 disabled:opacity-50">
          <Save className="h-4 w-4" /> {state === "saved" ? "انحفظت ✓ — نام على الموعد" : state === "saving" ? "..." : "احفظ المراجعة"}
        </button>
      </div>
    </section>
  );
}
