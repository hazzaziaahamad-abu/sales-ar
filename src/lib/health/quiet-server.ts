// أوقات الصمت على الخادم — للمالك فقط (اللي عنده health_goals). خادم فقط.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { BLOCK_COLS, rowToBlock } from "./mappers";
import { quietAt, type QuietState } from "./quiet";
import type { ScheduleBlock } from "./types";

interface Cfg { blocks: ScheduleBlock[]; wake: string }
const cache = new Map<string, { at: number; cfg: Cfg | null }>();
const TTL = 60_000;

export async function quietConfig(userId: string): Promise<Cfg | null> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL) return hit.cfg;
  const { data: g } = await supabaseAdmin.from("health_goals").select("wake_time").eq("user_id", userId).maybeSingle();
  let cfg: Cfg | null = null;
  if (g) {
    const { data: rows } = await supabaseAdmin.from("schedule_blocks").select(BLOCK_COLS).eq("user_id", userId);
    cfg = { blocks: (rows ?? []).map(rowToBlock), wake: String(g.wake_time).slice(0, 5) };
  }
  cache.set(userId, { at: Date.now(), cfg });
  return cfg;
}

/** حالة الصمت للمستخدم — null لو مو المالك (ما عنده قسم «صحتي وانضباطي»). */
export async function quietFor(userId: string, now = new Date()): Promise<QuietState | null> {
  const cfg = await quietConfig(userId);
  return cfg ? quietAt(cfg.blocks, cfg.wake, now) : null;
}
