import { Briefcase, ClipboardCheck, Footprints, Laptop, Moon, Sunrise, Users, CircleDot, type LucideIcon } from "lucide-react";
import type { BlockType } from "@/lib/health/types";

/** نفس عائلات الألوان المستخدمة في القائمة الجانبية (Tailwind 500/400). */
export const BLOCK_STYLE: Record<BlockType, { icon: LucideIcon; text: string; bg: string; border: string; bar: string }> = {
  planning: { icon: Sunrise, text: "text-amber-400", bg: "bg-amber-500/15", border: "border-amber-500/30", bar: "bg-amber-400" },
  job: { icon: Briefcase, text: "text-slate-400", bg: "bg-slate-500/15", border: "border-slate-500/30", bar: "bg-slate-400" },
  health: { icon: Footprints, text: "text-emerald-400", bg: "bg-emerald-500/15", border: "border-emerald-500/30", bar: "bg-emerald-400" },
  work: { icon: Laptop, text: "text-violet-400", bg: "bg-violet-500/15", border: "border-violet-500/30", bar: "bg-violet-400" },
  family: { icon: Users, text: "text-rose-400", bg: "bg-rose-500/15", border: "border-rose-500/30", bar: "bg-rose-400" },
  review: { icon: ClipboardCheck, text: "text-cyan-400", bg: "bg-cyan-500/15", border: "border-cyan-500/30", bar: "bg-cyan-400" },
  sleep: { icon: Moon, text: "text-indigo-400", bg: "bg-indigo-500/15", border: "border-indigo-500/30", bar: "bg-indigo-400" },
  other: { icon: CircleDot, text: "text-muted-foreground", bg: "bg-white/[0.06]", border: "border-border", bar: "bg-muted-foreground" },
};
