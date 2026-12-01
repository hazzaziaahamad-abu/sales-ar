"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Compass, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fmtClock, riyadhClock } from "@/lib/health/time";

export interface CoachMsg { id: string; kind: string; title: string; content: string; url: string | null; sent_at: string; read_at: string | null }

export const COACH_READ_EVENT = "cc-coach-read";

/** رسائل المدرب داخل التطبيق (المرسلة فعلاً). */
export async function fetchCoachInbox(opts: { unreadOnly?: boolean; sinceHours?: number; limit?: number } = {}): Promise<CoachMsg[]> {
  const sb = createClient();
  let q = sb.from("coach_messages").select("id, kind, title, content, url, sent_at, read_at")
    .eq("channel", "in_app").eq("status", "sent")
    .gte("sent_at", new Date(Date.now() - (opts.sinceHours ?? 72) * 3600_000).toISOString())
    .order("sent_at", { ascending: false }).limit(opts.limit ?? 10);
  if (opts.unreadOnly) q = q.is("read_at", null);
  const { data } = await q;
  return (data ?? []) as CoachMsg[];
}

export async function markCoachRead(ids: string[]) {
  if (!ids.length) return;
  await createClient().from("coach_messages").update({ read_at: new Date().toISOString() }).in("id", ids);
  window.dispatchEvent(new Event(COACH_READ_EVENT));
}

export function CoachMessageBody({ m }: { m: Pick<CoachMsg, "title" | "content" | "sent_at"> }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-extrabold text-foreground">{m.title}</span>
        <span className="shrink-0 text-[10px] text-muted-foreground">{fmtClock(riyadhClock(new Date(m.sent_at)).minutes)}</span>
      </div>
      <p className="mt-0.5 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">{m.content}</p>
    </div>
  );
}

/** بطاقة «المدرب» أعلى القسم — غير المقروء أولاً. */
export function CoachInbox() {
  const [items, setItems] = useState<CoachMsg[]>([]);
  const load = useCallback(() => { fetchCoachInbox({ unreadOnly: true, sinceHours: 48, limit: 5 }).then(setItems).catch(() => {}); }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    window.addEventListener(COACH_READ_EVENT, load);
    return () => { clearInterval(t); window.removeEventListener(COACH_READ_EVENT, load); };
  }, [load]);
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      {items.map((m) => (
        <div key={m.id} className="flex items-start gap-2.5 rounded-2xl border border-cyan-500/25 bg-cyan-500/[0.06] p-3">
          <Compass className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
          <CoachMessageBody m={m} />
          <button aria-label="تمام" onClick={() => markCoachRead([m.id])} className="p-1 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
      ))}
    </section>
  );
}

/** توست عام (في كل الصفحات) لرسالة المدرب الجديدة. */
export function CoachToast() {
  const [m, setM] = useState<CoachMsg | null>(null);
  useEffect(() => {
    const seen = new Set<string>();
    const check = () => fetchCoachInbox({ unreadOnly: true, sinceHours: 12, limit: 1 })
      .then(([x]) => { if (x && !seen.has(x.id)) { seen.add(x.id); setM(x); } }).catch(() => {});
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, []);
  if (!m) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-20 z-[70] mx-auto max-w-sm lg:bottom-6" dir="rtl">
      <div className="flex items-start gap-2.5 rounded-2xl border border-cyan-500/30 bg-card/95 p-3 shadow-2xl backdrop-blur">
        <Compass className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
        <Link href={m.url || "/health-discipline"} onClick={() => { markCoachRead([m.id]); setM(null); }} className="min-w-0 flex-1">
          <CoachMessageBody m={m} />
        </Link>
        <button aria-label="إغلاق" onClick={() => { markCoachRead([m.id]); setM(null); }} className="p-1 text-muted-foreground"><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
