"use client";

import { useCallback, useEffect, useState } from "react";
import { Bot, Check, ChevronDown, MessageCircle, RotateCcw } from "lucide-react";
import { ColorBadge } from "@/components/ui/color-badge";
import type { AgentRequest } from "@/lib/meeting-agent";

const n = (v: number) => v.toLocaleString("ar-SA");
const when = (d: string) => new Date(d).toLocaleString("ar-SA-u-ca-gregory", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });
const waHref = (phone: string) => {
  const d = phone.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/\D/g, "");
  return `https://wa.me/966${d.slice(-9)}`;
};

/** طلبات العملاء من حوارهم مع المساعد الذكي: مؤكدة أو تبغى موظف، بانتظار المراجعة. */
export default function AgentRequests() {
  const [rows, setRows] = useState<AgentRequest[]>([]);
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() =>
    fetch("/api/client-meetings/requests", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) setRows(j.requests ?? []); })
      .catch(() => { /* باقي الصفحة يشتغل */ }), []);
  useEffect(() => { load(); }, [load]);

  if (!rows.length) return null;
  const pending = rows.filter((r) => (r.order || r.human_requested_at) && !r.handled_at);
  const confirmed = rows.filter((r) => r.order).length;
  const list = all ? rows : pending;

  const setHandled = async (r: AgentRequest, handled: boolean) => {
    setError(null);
    const res = await fetch("/api/client-meetings/requests", {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ meeting_id: r.meeting_id, handled }),
    }).catch(() => null);
    if (!res?.ok) { setError("تعذّر حفظ المراجعة، جرّب مرة ثانية"); return; }
    load();
  };

  return (
    <section className="rounded-2xl border border-cc-purple/30 bg-card p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-black text-foreground"><Bot className="h-4 w-4 text-cc-purple" /> طلبات المساعد الذكي</h2>
          <p className="mt-1 text-[12px] text-muted-foreground">
            بانتظار المراجعة: {n(pending.length)} · أكّدوا {n(confirmed)} من {n(rows.length)} محادثة
          </p>
        </div>
        <button type="button" onClick={() => setAll((v) => !v)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
          {all ? "بانتظار المراجعة فقط" : "كل المحادثات"}
        </button>
      </div>
      {error && <p role="alert" className="mb-2 text-xs font-bold text-cc-red">{error}</p>}
      {list.length === 0 && <p className="py-3 text-center text-sm text-muted-foreground">ما فيه طلبات تنتظر المراجعة.</p>}
      <div className="space-y-2">
        {list.map((r) => {
          const open = openId === r.meeting_id;
          const facts = [
            ["النشاط", r.insights.activity],
            ["الفروع", r.insights.branches],
            ["باقته الحالية", r.current_plan],
            ["الاحتياج", r.insights.needs?.join("، ")],
            ["الاعتراضات", r.insights.objections?.join("، ")],
          ].filter(([, v]) => v);
          return (
            <div key={r.meeting_id} className="rounded-xl border border-border/60 bg-white/[0.02] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[14px] text-foreground">{r.client_name || "—"}</b>
                {r.order && <ColorBadge text={`${r.kind === "upgrade" ? "طلب ترقية" : "طلب اشتراك"}: ${r.order.tier} · ${n(r.order.price)} ${r.order.period}`} color="green" />}
                {r.human_requested_at && <ColorBadge text="يبغى موظف" color="amber" />}
                {!r.order && !r.human_requested_at && <ColorBadge text="ما أكّد" color="blue" />}
                {r.handled_at && <span className="text-[11px] font-bold text-cc-green">تمت المراجعة ✓</span>}
                <span className="mr-auto text-[11px] text-muted-foreground">
                  {r.rep_name ? `${r.rep_name} · ` : ""}{when(r.order?.confirmed_at ?? r.human_requested_at ?? r.messages.at(-1)?.at ?? new Date().toISOString())}
                </span>
              </div>
              {facts.length > 0 && (
                <dl className="mt-2 space-y-0.5 text-[12px]">
                  {facts.map(([k, v]) => <div key={k}><dt className="inline text-muted-foreground">{k}: </dt><dd className="inline text-foreground">{v}</dd></div>)}
                </dl>
              )}
              <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-bold">
                {r.client_phone && (
                  <a href={waHref(r.client_phone)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-emerald-300">
                    <MessageCircle className="h-3.5 w-3.5" /> واتساب
                  </a>
                )}
                <button type="button" onClick={() => setOpenId(open ? null : r.meeting_id)} aria-expanded={open} className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-muted-foreground hover:text-foreground">
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} /> المحادثة
                </button>
                {(r.order || r.human_requested_at) && (
                  <button type="button" onClick={() => setHandled(r, !r.handled_at)} className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-muted-foreground hover:text-foreground">
                    {r.handled_at ? <><RotateCcw className="h-3.5 w-3.5" /> رجّعه للمراجعة</> : <><Check className="h-3.5 w-3.5" /> تمت المراجعة</>}
                  </button>
                )}
              </div>
              {open && (
                <div className="mt-3 max-h-80 space-y-2 overflow-y-auto rounded-lg bg-muted/40 p-3 text-[13px] leading-relaxed">
                  {r.messages.map((m, i) => (
                    <p key={i} className="whitespace-pre-line text-foreground">
                      <b className={m.role === "client" ? "text-cc-green" : "text-cc-purple"}>{m.role === "client" ? "العميل" : "المساعد"}: </b>{m.text}
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
