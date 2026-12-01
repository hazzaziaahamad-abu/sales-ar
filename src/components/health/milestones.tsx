"use client";

import { Flag, Trophy } from "lucide-react";
import { WaxSeal } from "@/components/ui/wax-seal";
import { reachedMilestones } from "@/lib/health/progression";
import type { BodyLog, HealthGoals } from "@/lib/health/types";

const num = (n: number) => n.toLocaleString("ar-SA", { maximumFractionDigits: 1 });

/** مسار المراحل: ١٠٠ ← ٩٥ ← ٩٠ ← ٨٥ — كل مرحلة تُفتح بختم. */
export function MilestonePath({ goals, logs }: { goals: HealthGoals; logs: BodyLog[] }) {
  const reached = new Set(reachedMilestones(logs, goals.milestones));
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-foreground"><Flag className="h-4 w-4 text-amber-400" /> المراحل</h2>
      <ol className="flex items-center justify-between gap-1 overflow-x-auto pb-1">
        <li className="flex shrink-0 flex-col items-center gap-1">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-border text-xs font-bold text-muted-foreground">{num(goals.start_weight)}</div>
          <span className="text-[10px] text-muted-foreground">البداية</span>
        </li>
        {goals.milestones.map((m) => {
          const on = reached.has(m);
          const isTarget = m === goals.target_weight;
          return (
            <li key={m} className="flex min-w-0 flex-1 items-center gap-1">
              <div className={`h-0.5 flex-1 rounded ${on ? "bg-amber-400/70" : "bg-white/[0.08]"}`} />
              <div className="flex shrink-0 flex-col items-center gap-1">
                <WaxSeal size={48} muted={!on} rotate={on ? -8 : 0} className="text-sm">
                  {isTarget && on ? <Trophy className="h-5 w-5" /> : num(m)}
                </WaxSeal>
                <span className={`text-[10px] ${on ? "font-bold text-amber-300" : "text-muted-foreground"}`}>{isTarget ? "الهدف" : on ? "مختومة" : "مقفلة"}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** احتفال بسيط عند فتح مرحلة جديدة — يظهر مرة وحدة لكل مرحلة (celebrated_milestones). */
export function MilestoneCelebration({ milestone, isTarget, onClose }: { milestone: number; isTarget: boolean; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <style>{`@keyframes hd-stamp{0%{transform:scale(2.4) rotate(-30deg);opacity:0}60%{transform:scale(.92) rotate(-6deg);opacity:1}100%{transform:scale(1) rotate(-8deg)}}`}</style>
      <div className="w-full max-w-xs rounded-2xl border border-amber-500/30 bg-card p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex justify-center" style={{ animation: "hd-stamp .7s cubic-bezier(.2,.9,.3,1.2) both" }}>
          <WaxSeal size={104} rotate={0} className="text-3xl">{isTarget ? <Trophy className="h-10 w-10" /> : num(milestone)}</WaxSeal>
        </div>
        <h3 className="text-lg font-extrabold text-amber-300">{isTarget ? "وصلت الهدف" : `فتحت مرحلة ${num(milestone)} كجم`}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{isTarget ? "ثبّت العادات — هي اللي توصلك وتخليك هنا." : "مرحلة مختومة. كمّل على نفس الإيقاع."}</p>
        <button onClick={onClose} className="mt-5 w-full rounded-xl bg-amber-500/20 py-2.5 text-sm font-bold text-amber-200 hover:bg-amber-500/30">تمام</button>
      </div>
    </div>
  );
}
