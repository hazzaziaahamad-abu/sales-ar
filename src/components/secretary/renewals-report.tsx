"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Copy, Loader2, MessageCircle, RefreshCw, Search, Sparkles, User } from "lucide-react";
import type { Deal, FollowUpNote, Renewal } from "@/types";
import { fetchFollowUpNotesFor } from "@/lib/supabase/db";
import { FollowUpLogButton } from "@/components/follow-up-log";
import { formatDate, formatDateTime, formatMoneyFull, formatPhone, todayLocal } from "@/lib/utils/format";
import {
  RENEWAL_OUTLOOK_LABEL, RENEWAL_SUMMARY_BATCH, daysUntil, isAutoNote, isSummaryStale, relatedRecords, renewalGroup, reportMonth,
  type RenewalGroup, type RenewalOutlook, type RenewalSummaryAi,
} from "@/lib/renewal-report";

const OUTLOOK_STYLE: Record<RenewalOutlook, string> = {
  high: "bg-green-dim text-cc-green",
  medium: "bg-amber-dim text-amber",
  low: "bg-red-dim text-cc-red",
  done: "bg-green-dim text-cc-green",
  lost: "bg-red-dim text-cc-red",
};
const GROUP_STYLE: Record<RenewalGroup, string> = {
  done: "bg-green-dim text-cc-green",
  cancelled: "bg-red-dim text-cc-red",
  overdue: "bg-red-dim text-cc-red",
  open: "bg-blue-dim text-cc-blue",
};
// المتأخر والأقرب موعداً أولاً، والمنتهي آخراً
const GROUP_ORDER: Record<RenewalGroup, number> = { overdue: 0, open: 1, cancelled: 2, done: 3 };
const PARALLEL_REQUESTS = 3;

type Filter = "all" | RenewalGroup | "untouched";
const BTN = "flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg border transition-colors disabled:opacity-50";

function dueLabel(days: number): string {
  if (days === 0) return "موعده اليوم";
  return days < 0 ? `متأخر ${-days} يوم` : `باقي ${days} يوم`;
}

function statusLabel(r: Renewal): string {
  return r.status === "ملغي بسبب" ? `ملغي${r.cancel_reason ? `: ${r.cancel_reason}` : ""}` : r.status;
}

function NoteList({ notes, source }: { notes: FollowUpNote[]; source?: Map<string, string> }) {
  return (
    <ul className="space-y-2">
      {notes.map((n) => (
        <li key={n.id} className="text-[13px] border-s-2 border-white/[0.1] ps-3">
          <p className="text-[12px] text-muted-foreground">
            <span className="font-bold text-foreground">{n.author_name}</span> · {formatDate(n.created_at)}
            {isAutoNote(n.note) && " · تحديث من النظام"}
            {source && ` · ${source.get(n.entity_id) ?? ""}`}
          </p>
          <p className={`whitespace-pre-wrap break-words ${isAutoNote(n.note) ? "text-muted-foreground" : "text-foreground"}`}>{n.note}</p>
        </li>
      ))}
    </ul>
  );
}

export function RenewalsReport({ renewals, deals, onReports, onOpenProfile }: {
  renewals: Renewal[];
  deals: Deal[];
  onReports: (reports: Record<string, RenewalSummaryAi>) => void;
  onOpenProfile: (query: string) => void;
}) {
  const today = todayLocal();
  const [offset, setOffset] = useState<0 | 1>(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [rep, setRep] = useState("");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [notes, setNotes] = useState<FollowUpNote[] | null>(null);
  const [notesError, setNotesError] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  const months = [reportMonth(today, 0), reportMonth(today, 1)];
  const thisKey = months[0].key, nextKey = months[1].key;

  const inScope = useMemo(
    () => renewals.filter((r) => [thisKey, nextKey].includes(r.renewal_date.slice(0, 7))),
    [renewals, thisKey, nextKey],
  );
  const related = useMemo(() => relatedRecords(inScope, renewals, deals), [inScope, renewals, deals]);
  // مفتاح نصي: تحديث التقرير الذكي على السجل ما يعيد جلب المتابعات
  const idsKey = useMemo(
    () => [...new Set([...inScope.map((r) => r.id), ...[...related.values()].flat().map((x) => x.id)])].sort().join(","),
    [inScope, related],
  );

  const loadNotes = useCallback(async () => {
    try {
      const data = await fetchFollowUpNotesFor(idsKey ? idsKey.split(",") : []);
      setNotes(data);
      setNotesError(false);
    } catch (e) {
      console.error(e);
      setNotesError(true);
    }
  }, [idsKey]);
  useEffect(() => { loadNotes(); }, [loadNotes]);

  const rows = useMemo(() => {
    const byEntity = new Map<string, FollowUpNote[]>();
    for (const n of notes ?? []) {
      const list = byEntity.get(n.entity_id);
      if (list) list.push(n); else byEntity.set(n.entity_id, [n]);
    }
    return inScope.map((r) => {
      const own = byEntity.get(r.id) ?? [];
      const records = related.get(r.id) ?? [];
      return {
        r,
        group: renewalGroup(r, today),
        days: daysUntil(r.renewal_date, today),
        own,
        lastContact: own.find((n) => !isAutoNote(n.note)),
        past: records.flatMap((x) => byEntity.get(x.id) ?? [])
          .filter((n) => !isAutoNote(n.note))
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        source: new Map(records.map((x) => [x.id, x.label])),
        ai: r.summary_ai ?? null,
        stale: !!r.summary_ai && isSummaryStale(r.summary_ai, r.status, own),
      };
    }).sort((a, b) => GROUP_ORDER[a.group] - GROUP_ORDER[b.group] || a.r.renewal_date.localeCompare(b.r.renewal_date));
  }, [inScope, related, notes, today]);
  type Row = (typeof rows)[number];

  const month = rows.filter((x) => x.r.renewal_date.startsWith(months[offset].key));
  const notesReady = notes !== null && !notesError;
  // «بدون متابعة» للعملاء الذين لسا ما انحسم تجديدهم
  const untouched = (x: Row) => notesReady && !x.lastContact && (x.group === "open" || x.group === "overdue");
  const matches = (x: Row, f: Filter) => f === "all" || (f === "untouched" ? untouched(x) : x.group === f);
  const sum = (list: Row[]) => list.reduce((s, x) => s + (Number(x.r.plan_price) || 0), 0);

  const q = search.trim();
  const digits = q.replace(/\D/g, "");
  const visible = month.filter((x) =>
    matches(x, filter) &&
    (!rep || (x.r.assigned_rep || "بلا مسؤول") === rep) &&
    (!q || x.r.customer_name.includes(q) || (digits.length >= 4 && (x.r.customer_phone || "").replace(/\D/g, "").includes(digits))));
  const reps = [...new Set(month.map((x) => x.r.assigned_rep || "بلا مسؤول"))].sort();
  const pending = visible.filter((x) => !x.ai || x.stale);

  const cards: { f: Filter; label: string; color: string; money: boolean }[] = [
    { f: "all", label: "كل التجديدات", color: "text-sky-400", money: true },
    { f: "done", label: "جدّد", color: "text-emerald-400", money: true },
    { f: "open", label: "موعده قادم", color: "text-amber-400", money: true },
    { f: "overdue", label: "متأخر", color: "text-red-400", money: true },
    { f: "cancelled", label: "ملغي", color: "text-rose-400", money: false },
    { f: "untouched", label: "بدون متابعة", color: "text-violet-400", money: true },
  ];

  async function buildReports(targets: Row[]) {
    const ids = targets.map((x) => x.r.id);
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += RENEWAL_SUMMARY_BATCH) batches.push(ids.slice(i, i + RENEWAL_SUMMARY_BATCH));
    setMessage("");
    setProgress({ done: 0, total: ids.length });
    let done = 0, missing = 0, unsaved = false, error = "";
    const worker = async () => {
      for (let batch = batches.shift(); batch && !error; batch = batches.shift()) {
        try {
          const res = await fetch("/api/renewals/summary", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: batch }),
          });
          const json = (await res.json().catch(() => ({}))) as { error?: string; saved?: boolean; reports?: Record<string, RenewalSummaryAi> };
          if (!res.ok || !json.reports) { error ||= json.error || "تعذّر إعداد التقرير"; return; }
          const reports = json.reports;
          missing += batch.filter((id) => !reports[id]).length;
          if (json.saved === false) unsaved = true;
          onReports(reports);
          done += batch.length;
          setProgress({ done, total: ids.length });
        } catch {
          error ||= "انقطع الاتصال — التقارير الجاهزة ظاهرة، أعد المحاولة للباقي";
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, worker));
    setMessage(error
      || (missing ? `${missing} من العملاء ما اكتمل تقريرهم — أعد المحاولة لهم` : "")
      || (unsaved ? "التقارير ظاهرة الآن لكنها ما انحفظت، وتختفي عند تحديث الصفحة" : ""));
    setProgress(null);
  }

  function buildText(): string {
    const lines = [`📋 ملخص التجديدات — ${months[offset].label}`];
    for (const c of cards) {
      const list = month.filter((x) => matches(x, c.f));
      if (c.f === "untouched" && !notesReady) continue;
      lines.push(`${c.label}: ${list.length}${c.money ? ` (${formatMoneyFull(sum(list))})` : ""}`);
    }
    for (const x of visible) {
      lines.push("", `• ${x.r.customer_name} — ${x.r.plan_name} · ${formatMoneyFull(x.r.plan_price)}`);
      lines.push(`  الموعد: ${formatDate(x.r.renewal_date)} · ${statusLabel(x.r)} · ${x.r.assigned_rep || "بلا مسؤول"}`);
      if (x.lastContact) lines.push(`  آخر متابعة (${formatDate(x.lastContact.created_at)}): ${x.lastContact.note.replace(/\s+/g, " ").slice(0, 200)}`);
      else if (notesReady) lines.push("  آخر متابعة: لا توجد");
      if (x.ai) {
        lines.push(`  التقرير: ${RENEWAL_OUTLOOK_LABEL[x.ai.outlook]} — ${x.ai.summary}`);
        if (x.ai.next_step) lines.push(`  الخطوة القادمة: ${x.ai.next_step}`);
      }
    }
    return lines.join("\n");
  }

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(buildText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setMessage("تعذّر النسخ من المتصفح");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          {months.map((m, i) => (
            <button
              key={m.key}
              aria-pressed={offset === i}
              onClick={() => { setOffset(i as 0 | 1); setFilter("all"); setRep(""); setOpenId(null); }}
              className={`text-[13px] px-3 py-1.5 rounded-lg transition-colors ${offset === i ? "bg-sky-500/20 text-sky-300 font-bold" : "text-muted-foreground hover:text-foreground"}`}
            >
              {i === 0 ? "هذا الشهر" : "الشهر القادم"} · {m.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={copyReport} disabled={!visible.length} className={`${BTN} border-white/[0.08] text-muted-foreground hover:text-foreground`}>
            <Copy className="w-3.5 h-3.5" /> {copied ? "تم النسخ" : "نسخ التقرير"}
          </button>
          <button
            onClick={() => buildReports(pending)}
            disabled={!!progress || !pending.length || !notesReady}
            title="يعدّ تقريراً لكل عميل ظاهر ليس له تقرير، أو تغيّر سجله بعد آخر تقرير"
            className={`${BTN} border-violet-500/25 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20`}
          >
            {progress ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {progress ? `جاري الإعداد ${progress.done}/${progress.total}` : pending.length ? `تقرير ذكي (${pending.length})` : "التقارير محدّثة"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
        {cards.map((c) => {
          const list = month.filter((x) => matches(x, c.f));
          const ready = c.f !== "untouched" || notesReady;
          return (
            <button
              key={c.f}
              aria-pressed={filter === c.f}
              onClick={() => setFilter(filter === c.f ? "all" : c.f)}
              className={`rounded-xl border p-2.5 text-center transition-colors ${filter === c.f ? "border-sky-500/50 bg-sky-500/10" : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.04]"}`}
            >
              <span className={`block text-xl font-bold ${c.color}`}>{ready ? list.length : "—"}</span>
              <span className="block text-[12px] text-muted-foreground">{c.label}</span>
              {c.money && ready && <span className="block text-[12px] text-muted-foreground mt-0.5">{formatMoneyFull(sum(list))}</span>}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو الجوال"
            aria-label="ابحث بالاسم أو الجوال"
            className="w-full h-9 ps-9 pe-3 rounded-lg bg-white/[0.03] border border-white/[0.08] text-[13px] text-foreground"
          />
        </div>
        <select value={rep} onChange={(e) => setRep(e.target.value)} aria-label="المسؤول" className="h-9 px-3 rounded-lg bg-card border border-white/[0.08] text-[13px] text-foreground">
          <option value="">كل المسؤولين</option>
          {reps.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </div>

      {message && <p role="alert" className="text-[13px] text-amber-400">{message}</p>}
      {notesError && (
        <p role="alert" className="text-[13px] text-red-400 flex items-center gap-2">
          تعذّر تحميل سجل المتابعة
          <button onClick={loadNotes} className="underline flex items-center gap-1"><RefreshCw className="w-3 h-3" /> إعادة المحاولة</button>
        </p>
      )}

      {visible.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-muted-foreground">{month.length ? "لا توجد نتائج" : `لا توجد تجديدات في ${months[offset].label}`}</p>
      ) : (
        <ul className="space-y-2 max-h-[44rem] overflow-y-auto">
          {visible.map((x) => {
            const { r, ai } = x;
            const open = openId === r.id;
            return (
              <li key={r.id} className="rounded-xl border border-white/[0.08] bg-white/[0.02]">
                <button onClick={() => setOpenId(open ? null : r.id)} aria-expanded={open} className="w-full flex items-start gap-3 p-3 text-right">
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-foreground">{r.customer_name}</span>
                      <span className={`text-[12px] px-2 py-0.5 rounded-full ${GROUP_STYLE[x.group]}`}>{statusLabel(r)}</span>
                      {ai && (
                        <span className={`inline-flex items-center gap-1 text-[12px] px-2 py-0.5 rounded-full ${OUTLOOK_STYLE[ai.outlook]}`}>
                          <Sparkles className="w-3 h-3" />{RENEWAL_OUTLOOK_LABEL[ai.outlook]}
                        </span>
                      )}
                    </span>
                    <span className="block text-[12px] text-muted-foreground">
                      {r.plan_name} · {formatMoneyFull(r.plan_price)} · {formatDate(r.renewal_date)}
                      {(x.group === "open" || x.group === "overdue") && <span className={x.group === "overdue" ? "text-red-400" : ""}> ({dueLabel(x.days)})</span>}
                      {" · "}{r.assigned_rep || "بلا مسؤول"}
                    </span>
                    {notesReady && (
                      <span className="flex items-start gap-1 text-[12px] text-muted-foreground">
                        <MessageCircle className="w-3 h-3 mt-1 shrink-0" />
                        <span className="line-clamp-1 break-words">
                          {x.lastContact ? `${formatDate(x.lastContact.created_at)} — ${x.lastContact.note}` : "لا توجد متابعة على هذا التجديد"}
                        </span>
                      </span>
                    )}
                  </span>
                  {open ? <ChevronUp className="w-4 h-4 mt-1 shrink-0 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 mt-1 shrink-0 text-muted-foreground" />}
                </button>

                {open && (
                  <div className="border-t border-white/[0.06] p-3 space-y-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      {r.customer_phone && <span className="text-[13px] font-mono text-muted-foreground" dir="ltr">{formatPhone(r.customer_phone)}</span>}
                      <button onClick={() => onOpenProfile(r.customer_phone || r.customer_name)} className={`${BTN} border-white/[0.08] text-foreground hover:bg-white/[0.04]`}>
                        <User className="w-3.5 h-3.5" /> ملف العميل
                      </button>
                      <FollowUpLogButton entityType="renewal" entityId={r.id} entityName={r.customer_name} onNotesChanged={loadNotes} />
                    </div>

                    <div className="rounded-xl bg-violet-500/[0.06] border border-violet-500/20 p-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                        <p className="text-[13px] font-bold text-violet-300 flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5" /> التقرير الذكي</p>
                        <button onClick={() => buildReports([x])} disabled={!!progress} className={`${BTN} border-violet-500/25 text-violet-300 hover:bg-violet-500/10`}>
                          {progress ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} {ai ? "تحديث" : "إعداد التقرير"}
                        </button>
                      </div>
                      {ai ? (
                        <div className="space-y-1.5 text-[13px] leading-relaxed text-foreground">
                          <p>{ai.summary}</p>
                          {ai.obstacle && <p><span className="text-muted-foreground">العائق:</span> {ai.obstacle}</p>}
                          {ai.next_step && <p><span className="text-muted-foreground">الخطوة القادمة:</span> {ai.next_step}</p>}
                          <p className="text-[12px] text-muted-foreground">
                            أُعدّ {formatDateTime(ai.analyzed_at)}
                            {x.stale && <span className="text-amber-400"> · تغيّر سجل العميل بعده، حدّث التقرير</span>}
                          </p>
                        </div>
                      ) : (
                        <p className="text-[13px] text-muted-foreground">لم يُعدّ تقرير لهذا العميل بعد.</p>
                      )}
                    </div>

                    <div>
                      <p className="text-[13px] font-bold text-foreground mb-2">سجل المتابعة{notesReady && ` (${x.own.length})`}</p>
                      {!notesReady ? (
                        <p className="text-[13px] text-muted-foreground">{notesError ? "تعذّر التحميل" : "جاري التحميل…"}</p>
                      ) : x.own.length ? <NoteList notes={x.own} /> : (
                        <p className="text-[13px] text-muted-foreground">لا توجد متابعات على هذا التجديد.</p>
                      )}
                    </div>

                    {x.past.length > 0 && (
                      <details>
                        <summary className="cursor-pointer text-[13px] font-bold text-foreground">متابعات سابقة بنفس الجوال ({x.past.length})</summary>
                        <div className="mt-2 max-h-80 overflow-y-auto"><NoteList notes={x.past} source={x.source} /></div>
                      </details>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
