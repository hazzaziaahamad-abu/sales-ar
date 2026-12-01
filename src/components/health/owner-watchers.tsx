"use client";

import { useEffect, useState } from "react";
import { Moon, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { CoachToast } from "./coach-inbox";

/**
 * يُركّب في تخطيط اللوحة (داخل FocusGate) — للمالك فقط:
 *  - توست رسائل المدرب
 *  - «نشاط بعد موعد النوم»: تذكير واحد بالليلة، داخل التطبيق فقط
 */
export function OwnerWatchers() {
  const { user, isImpersonating } = useAuth();
  if (!user?.isSuperAdmin || isImpersonating) return null;
  return (<><CoachToast /><LateNightNudge /></>);
}

function LateNightNudge() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    // الخادم يقرر (موعد نوم الليلة المتدرّج) ويسجّل مرة وحدة بالليلة
    const ping = () => fetch("/api/coach/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "late_night" }) })
      .then((r) => (r.ok ? r.json() : { show: false })).then((j) => { if (j.show) setShow(true); }).catch(() => {});
    const due = () => { const h = new Date(Date.now() + 3 * 3600_000).getUTCHours(); return h >= 21 || h < 6; };
    if (due()) ping();
    const t = setInterval(() => { if (due()) ping(); }, 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  if (!show) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm" dir="rtl" role="dialog" aria-modal="true">
      <div className="w-full max-w-xs rounded-2xl border border-indigo-500/30 bg-card p-5 text-center">
        <Moon className="mx-auto mb-2 h-8 w-8 text-indigo-400" />
        <p className="text-base font-extrabold text-foreground">موعد نومك فات</p>
        <p className="mt-1 text-sm text-muted-foreground">سكّر التطبيق. اللي باقي يستنى لبكرة.</p>
        <button onClick={() => setShow(false)} className="mt-4 inline-flex items-center gap-1 rounded-xl bg-indigo-500/20 px-4 py-2 text-sm font-bold text-indigo-200"><X className="h-4 w-4" /> تمام</button>
      </div>
    </div>
  );
}

/** للفريق: «حمد غير متاح» أثناء وقت الأسرة (من /api/owner-status — بدون تفاصيل الجدول). */
export function OwnerStatusPill() {
  const { user } = useAuth();
  const [items, setItems] = useState<{ name: string; until: string | null }[]>([]);
  const isOwner = !!user?.isSuperAdmin;
  useEffect(() => {
    if (!user || isOwner) return;
    const load = () => fetch("/api/owner-status").then((r) => (r.ok ? r.json() : { unavailable: [] })).then((j) => setItems(j.unavailable ?? [])).catch(() => {});
    load();
    const t = setInterval(load, 3 * 60_000);
    return () => clearInterval(t);
  }, [user, isOwner]);
  if (!items.length) return null;
  const fmt = (iso: string) => new Date(iso).toLocaleTimeString("ar-SA", { timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" });
  return (
    <>
      {items.map((o) => (
        <span key={o.name} title="وقت الأسرة" className="inline-flex max-w-[11rem] items-center gap-1.5 truncate rounded-[14px] border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
          {o.name.split(" ")[0]} غير متاح{o.until ? ` حتى ${fmt(o.until)}` : ""}
        </span>
      ))}
    </>
  );
}
