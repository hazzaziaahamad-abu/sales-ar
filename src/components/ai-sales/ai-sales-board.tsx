"use client";

import { useCallback, useEffect, useState } from "react";
import { Bot, Check, ChevronDown, Copy, ExternalLink, Loader2, MessageCircle, RotateCcw } from "lucide-react";
import { ColorBadge } from "@/components/ui/color-badge";
import type { AgentRequest } from "@/lib/meeting-agent";

const n = (v: number) => v.toLocaleString("ar-SA");
const when = (d: string) => new Date(d).toLocaleString("ar-SA-u-ca-gregory", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });
const waHref = (phone: string) => {
  const d = phone.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/\D/g, "");
  return `https://wa.me/966${d.slice(-9)}`;
};

type Filter = "pending" | "confirmed" | "human" | "talking" | "all";
const FILTERS: [Filter, string, (r: AgentRequest) => boolean][] = [
  ["pending", "بانتظار المراجعة", (r) => !!(r.order || r.human_requested_at) && !r.handled_at],
  ["confirmed", "أكّدوا الطلب", (r) => !!r.order],
  ["human", "يبغون موظف", (r) => !!r.human_requested_at],
  ["talking", "ما أكّدوا", (r) => !r.order],
  ["all", "الكل", () => true],
];

/** لوحة «مبيعات AI»: كل عميل بدأ مع المساعد الذكي، احتياجه وطلبه ومحادثته. */
export default function AiSalesBoard() {
  const [rows, setRows] = useState<AgentRequest[] | null>(null);
  const [filter, setFilter] = useState<Filter>("pending");
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/client-meetings/requests", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error();
      setRows(j.requests ?? []);
      setError(null);
    } catch {
      setError("تعذّر تحميل العملاء، حدّث الصفحة");
      setRows((old) => old ?? []);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const all = rows ?? [];
  const list = all.filter(FILTERS.find(([k]) => k === filter)![2]);
  const talked = all.filter((r) => r.messages.some((m) => m.role === "client")).length;
  const offered = all.filter((r) => r.order || r.messages.some((m) => m.tier)).length;
  const confirmed = all.filter((r) => r.order).length;
  const funnel: [string, number][] = [["سجّلوا", all.length], ["تحاوروا", talked], ["ترشّحت لهم باقة", offered], ["أكّدوا الطلب", confirmed]];

  const copyStart = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/offer/start`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  };

  const setHandled = async (r: AgentRequest, handled: boolean) => {
    const res = await fetch("/api/client-meetings/requests", {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ meeting_id: r.meeting_id, handled }),
    }).catch(() => null);
    if (!res?.ok) { setError("تعذّر حفظ المراجعة، جرّب مرة ثانية"); return; }
    load();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-black text-foreground sm:text-2xl"><Bot className="h-6 w-6 text-cc-purple" /> مبيعات AI</h1>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            العميل يكتب اسم المحل وجواله، تنفتح له صفحة وتذكرة، ويتحاور مع المساعد الذكي لين يأكد طلبه. التأكيد طلب للمراجعة وليس بيعاً مكتملاً.
          </p>
        </div>
        <div className="flex gap-2 text-[13px] font-bold">
          <a href="/offer/start" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-foreground hover:bg-muted">
            <ExternalLink className="h-4 w-4" /> فتح
          </a>
          <button type="button" onClick={copyStart} className="flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-primary-foreground">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "تم النسخ" : "انسخ رابط العملاء"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {funnel.map(([label, v], i) => (
          <div key={label} className="rounded-2xl border border-border bg-card p-3">
            <span className="text-[12px] font-bold text-muted-foreground">{label}</span>
            <p className="mt-1 text-xl font-black tabular-nums text-foreground">{rows ? n(v) : "—"}</p>
            {i > 0 && all.length > 0 && <p className="mt-1 text-[11px] text-muted-foreground">{n(Math.round((v / all.length) * 100))}٪ من المسجلين</p>}
          </div>
        ))}
      </div>

      <div className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-border bg-card p-0.5 text-xs font-bold scrollbar-hide">
        {FILTERS.map(([k, label, test]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-2 transition-colors ${filter === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            {label} ({n(all.filter(test).length)})
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-xl border border-cc-red/30 bg-red-dim p-3 text-sm text-cc-red">{error}</p>}
      {!rows && <div className="flex justify-center py-8 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>}
      {rows && !error && list.length === 0 && (
        <p className="rounded-2xl border border-border bg-card py-8 text-center text-sm text-muted-foreground">
          {all.length ? "ما فيه عملاء في هذا التصنيف." : "ما بدأ أي عميل بعد. انسخ رابط العملاء وأرسله واتساب."}
        </p>
      )}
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
            <div key={r.meeting_id} className="rounded-xl border border-border/60 bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[14px] text-foreground">{r.client_name || "—"}</b>
                {r.ticket_number && <a href="/work-tickets" className="text-[11px] font-bold text-cc-blue hover:underline">تذكرة #{r.ticket_number}</a>}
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
    </div>
  );
}
