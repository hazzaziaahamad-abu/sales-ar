"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, ChevronDown, ChevronUp, Pencil, Sparkles, Undo2, UserCheck, UserX } from "lucide-react";
import type { Renewal } from "@/types";
import { FollowUpLogButton } from "@/components/follow-up-log";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { notRenewedYet } from "@/lib/not-renewed";
import { RETARGET_ANALYZE_BATCH, RETARGET_VERDICTS, RETARGET_VERDICT_LABEL, type RetargetAnalysis, type RetargetVerdict } from "@/lib/retarget";
import { hasQSales, SALES_TYPES, SALES_TYPE_LABEL, salesPagePath, type SalesType } from "@/lib/sales-types";
import { setRetargetVerified } from "@/lib/supabase/db";
import { MONTHS_AR } from "@/lib/utils/constants";
import { formatDate, formatMoneyFull, formatPhone, todayLocal } from "@/lib/utils/format";

const BATCH = 100; // حد السيرفر لكل طلب

type Tab = "review" | "ready";

const VERDICT_STYLE: Record<RetargetVerdict, string> = {
  ready: "bg-green-dim text-cc-green",
  check: "bg-amber-dim text-amber",
  avoid: "bg-red-dim text-cc-red",
};

const SELECT_CLASS = "h-8 rounded-lg border border-border bg-card px-2 text-sm text-foreground";

/** "2026-12" ← "ديسمبر 2026" */
const monthLabel = (ym: string) => `${MONTHS_AR[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

function countBy(list: Renewal[], key: (r: Renewal) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of list) counts.set(key(r), (counts.get(key(r)) || 0) + 1);
  return counts;
}

interface Props {
  renewals: Renewal[];
  orgId: string | null | undefined;
  /** النقل للمبيعات: المدير فقط (والسيرفر يتحقق من الصلاحية) */
  canTransfer: boolean;
  onOpenProfile: (r: Renewal) => void;
  onEdit: (r: Renewal) => void;
  onNotesChanged: () => void;
  /** المراجعة والتحليل متاحة لكل الفريق، عدا وضع المشاهدة كموظف */
  canReview: boolean;
  userName: string;
  /** تحديث سجلات محلياً بعد الحفظ */
  onPatched: (patches: Record<string, Partial<Renewal>>) => void;
  onTransferred: (moved: Record<string, string>) => void;
}

const statusText = (r: Renewal) => (r.status === "ملغي بسبب" ? `ملغي: ${r.cancel_reason || "بدون سبب"}` : r.status);

/**
 * «لم يجدد إلى الآن»: آخر 12 شهراً، بدون من أغلق النشاط — لا تتأثر بفلتر شهر الصفحة.
 * المسار: قيد المراجعة ← (تم التحقق) ← جاهز لإعادة الاستهداف ← نقل للمبيعات.
 */
export function NotRenewedList({ renewals, orgId, canTransfer, onOpenProfile, onEdit, onNotesChanged, canReview, userName, onPatched, onTransferred }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [transferIds, setTransferIds] = useState<string[] | null>(null);

  const [tab, setTab] = useState<Tab>("review");
  const [month, setMonth] = useState("");
  const [verdict, setVerdict] = useState("");
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");

  const all = useMemo(() => notRenewedYet(renewals, todayLocal()), [renewals]);
  const ready = useMemo(() => all.filter((r) => r.retarget_verified_at), [all]);
  const review = useMemo(() => all.filter((r) => !r.retarget_verified_at), [all]);
  const list = tab === "ready" ? ready : review;

  const months = useMemo(() => [...countBy(list, (r) => r.renewal_date.slice(0, 7))].sort((a, b) => b[0].localeCompare(a[0])), [list]);
  // فلتر اختفت خياراته (انتقل كل عملائه) يرجع «الكل» بدل قائمة فاضية
  const activeMonth = months.some(([m]) => m === month) ? month : "";
  const inMonth = useMemo(() => list.filter((r) => !activeMonth || r.renewal_date.startsWith(activeMonth)), [list, activeMonth]);
  const statuses = useMemo(() => [...countBy(inMonth, statusText)].sort((a, b) => b[1] - a[1]), [inMonth]);
  const activeStatus = statuses.some(([s]) => s === status) ? status : "";
  const verdicts = useMemo(() => countBy(inMonth, (r) => r.retarget_ai?.verdict ?? "none"), [inMonth]);
  const activeVerdict = verdicts.has(verdict) ? verdict : "";

  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const visible = inMonth.filter((r) =>
    (!activeStatus || statusText(r) === activeStatus) &&
    (!activeVerdict || (r.retarget_ai?.verdict ?? "none") === activeVerdict) &&
    (!q || r.customer_name.toLowerCase().includes(q) || (digits.length >= 4 && (r.customer_phone || "").replace(/\D/g, "").includes(digits))));
  // المحدد = الظاهر فقط، حتى ما يُنقل عميل مخفي بالفلتر
  const selected = visible.filter((r) => picked.has(r.id));
  const allSelected = visible.length > 0 && selected.length === visible.length;

  const toggle = (id: string) => setPicked((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const switchTab = (t: Tab) => { setTab(t); setPicked(new Set()); setError(""); };

  async function moveTo(target: Tab, ids: string[]) {
    setSaving(true);
    setError("");
    let count = 0;
    try {
      for (let i = 0; i < ids.length; i += BATCH) {
        const rows = await setRetargetVerified(ids.slice(i, i + BATCH), target === "ready" ? userName : null);
        count += rows.length;
        onPatched(Object.fromEntries(rows.map((r) => [r.id, { retarget_verified_at: r.retarget_verified_at, retarget_verified_by: r.retarget_verified_by }])));
        setPicked((prev) => new Set([...prev].filter((id) => !rows.some((r) => r.id === id))));
      }
      if (count < ids.length) setError("بعض العملاء ما انتقلوا — حدّث الصفحة وتأكد من صلاحيتك");
    } catch {
      setError("تعذّر حفظ المراجعة — حاول مرة ثانية");
    }
    setSaving(false);
  }

  // المحددون، أو كل الظاهرين الذين لم يُحللوا بعد
  const toAnalyze = selected.length ? selected : visible.filter((r) => !r.retarget_ai);

  async function analyze() {
    const ids = toAnalyze.map((r) => r.id);
    setError("");
    setProgress({ done: 0, total: ids.length });
    let missing = 0;
    try {
      for (let i = 0; i < ids.length; i += RETARGET_ANALYZE_BATCH) {
        const batch = ids.slice(i, i + RETARGET_ANALYZE_BATCH);
        const res = await fetch("/api/renewals/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: batch }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string; analyses?: Record<string, RetargetAnalysis> };
        if (!res.ok || !json.analyses) { setError(json.error || "تعذّر التحليل"); missing = 0; break; }
        const analyses = json.analyses;
        missing += batch.filter((id) => !analyses[id]).length;
        onPatched(Object.fromEntries(Object.entries(analyses).map(([id, retarget_ai]) => [id, { retarget_ai }])));
        setProgress({ done: i + batch.length, total: ids.length });
      }
      if (missing) setError(`${missing} من العملاء ما اكتمل تحليلهم — أعد التحليل لهم`);
    } catch {
      setError("انقطع الاتصال أثناء التحليل — ما تم تحليله محفوظ");
    }
    setProgress(null);
  }

  return (
    <div className="cc-card rounded-xl overflow-hidden">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center justify-between gap-3 p-4 text-right hover:bg-white/[0.02] transition-colors">
        <span className="flex items-center gap-2 flex-wrap">
          <UserX className="w-4 h-4 text-amber" />
          <span className="text-sm font-bold text-foreground">لم يجدد إلى الآن</span>
          <span className="text-[12px] px-2 py-0.5 rounded-full bg-amber-dim text-amber font-semibold">{all.length}</span>
          <span className="text-[12px] text-muted-foreground">آخر 12 شهراً، بدون من أغلق النشاط</span>
        </span>
        {open ? <ChevronUp className="w-4 h-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />}
      </button>

      {open && (
        <div className="border-t border-border">
          <div className="px-3 pt-3 grid grid-cols-2 gap-2 sm:flex" role="group" aria-label="مرحلة المراجعة">
            {([["review", "قيد المراجعة", review.length], ["ready", "تم التحقق — جاهز للاستهداف", ready.length]] as const).map(([t, label, n]) => (
              <Button key={t} variant={tab === t ? "default" : "outline"} aria-pressed={tab === t} disabled={saving} onClick={() => switchTab(t)} className="h-auto min-h-8 whitespace-normal py-1.5">
                {label} ({n})
              </Button>
            ))}
          </div>
          <div className="p-3 flex items-center gap-2 flex-wrap">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم العميل أو الجوال" aria-label="بحث في القائمة" className="w-full sm:w-56" />
            <select value={activeMonth} onChange={(e) => setMonth(e.target.value)} aria-label="شهر التجديد" className={SELECT_CLASS}>
              <option value="">كل الأشهر ({list.length})</option>
              {months.map(([m, n]) => <option key={m} value={m}>{monthLabel(m)} ({n})</option>)}
            </select>
            <select value={activeStatus} onChange={(e) => setStatus(e.target.value)} aria-label="الحالة" className={SELECT_CLASS}>
              <option value="">كل الحالات ({inMonth.length})</option>
              {statuses.map(([s, n]) => <option key={s} value={s}>{s} ({n})</option>)}
            </select>
            <select value={activeVerdict} onChange={(e) => setVerdict(e.target.value)} aria-label="التحليل الذكي" className={SELECT_CLASS}>
              <option value="">كل التحليلات ({inMonth.length})</option>
              {RETARGET_VERDICTS.filter((v) => verdicts.has(v)).map((v) => <option key={v} value={v}>{RETARGET_VERDICT_LABEL[v]} ({verdicts.get(v)})</option>)}
              {verdicts.has("none") && <option value="none">بدون تحليل ({verdicts.get("none")})</option>}
            </select>
            {canReview && (
              <div className="ms-auto flex items-center gap-2 flex-wrap">
                <Button variant="outline" disabled={!!progress || !toAnalyze.length} onClick={analyze} title="يحلل المحددين، أو كل الظاهرين الذين لم يُحللوا">
                  <Sparkles className="w-4 h-4" />
                  {progress ? `جاري التحليل ${progress.done}/${progress.total}` : `تحليل ذكي${toAnalyze.length ? ` (${toAnalyze.length})` : ""}`}
                </Button>
                {tab === "review" ? (
                  <Button disabled={saving || !selected.length} onClick={() => moveTo("ready", selected.map((r) => r.id))}>
                    <UserCheck className="w-4 h-4" />
                    تم التحقق{selected.length > 0 && ` (${selected.length})`}
                  </Button>
                ) : (
                  <Button variant="outline" disabled={saving || !selected.length} onClick={() => moveTo("review", selected.map((r) => r.id))}>
                    <Undo2 className="w-4 h-4" />
                    إرجاع للمراجعة
                  </Button>
                )}
                {tab === "ready" && canTransfer && (
                  <Button disabled={saving || !selected.length} onClick={() => setTransferIds(selected.map((r) => r.id))}>
                    <ArrowLeftRight className="w-4 h-4" />
                    نقل للمبيعات{selected.length > 0 && ` (${selected.length})`}
                  </Button>
                )}
              </div>
            )}
          </div>
          {error && <p role="alert" className="px-4 pb-3 text-sm text-destructive">{error}</p>}
          {visible.length === 0 ? (
            <p className="px-4 pb-6 pt-2 text-center text-sm text-muted-foreground">{list.length ? "لا توجد نتائج" : tab === "ready" ? "ما فيه عملاء جاهزون بعد — راجع العملاء ثم اضغط «تم التحقق»" : all.length ? "تمت مراجعة كل العملاء" : "كل العملاء جدّدوا"}</p>
          ) : (
            <div className="max-h-[32rem] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {canReview && (
                      <TableHead className="w-10">
                        <input type="checkbox" checked={allSelected} aria-label="تحديد الكل" className="w-4 h-4 accent-cyan"
                          onChange={() => setPicked(allSelected ? new Set() : new Set(visible.map((r) => r.id)))} />
                      </TableHead>
                    )}
                    <TableHead>العميل</TableHead>
                    <TableHead>الجوال</TableHead>
                    <TableHead>الخطة</TableHead>
                    <TableHead>السعر</TableHead>
                    <TableHead>موعد التجديد</TableHead>
                    <TableHead>الحالة</TableHead>
                    <TableHead>المسؤول</TableHead>
                    <TableHead className="text-center">إجراءات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((r) => (
                    <TableRow key={r.id}>
                      {canReview && (
                        <TableCell>
                          <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`تحديد ${r.customer_name}`} className="w-4 h-4 accent-cyan" />
                        </TableCell>
                      )}
                      <TableCell className="font-medium text-foreground">
                        <button onClick={() => onOpenProfile(r)} className="text-right hover:text-primary hover:underline">{r.customer_name}</button>
                        {r.retarget_ai && (
                          <div className="mt-1 w-60 whitespace-normal text-xs font-normal leading-relaxed text-muted-foreground" title={`تحليل ${formatDate(r.retarget_ai.analyzed_at)}`}>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${VERDICT_STYLE[r.retarget_ai.verdict]}`}>
                              <Sparkles className="w-3 h-3" />{RETARGET_VERDICT_LABEL[r.retarget_ai.verdict]}
                            </span>
                            <p className="mt-1">{r.retarget_ai.reason}</p>
                            {r.retarget_ai.next_step && <p className="text-foreground">الخطوة: {r.retarget_ai.next_step}</p>}
                          </div>
                        )}
                        {r.retarget_verified_at && (
                          <p className="mt-1 text-xs font-normal text-muted-foreground">تحقق: {r.retarget_verified_by} · {formatDate(r.retarget_verified_at)}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs font-mono" dir="ltr">{r.customer_phone ? formatPhone(r.customer_phone) : "—"}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">{r.plan_name}</TableCell>
                      <TableCell className="text-xs font-bold">{formatMoneyFull(r.plan_price)}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">{formatDate(r.renewal_date)}</TableCell>
                      <TableCell>
                        <span className={`inline-block px-2.5 py-1 rounded-full text-[12px] font-medium ${r.status === "ملغي بسبب" ? "bg-red-dim text-cc-red" : "bg-amber-dim text-amber"}`}>{statusText(r)}</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">{r.assigned_rep || "—"}</TableCell>
                      <TableCell>
                        <div className="flex items-center justify-center gap-1">
                          <FollowUpLogButton entityType="renewal" entityId={r.id} entityName={r.customer_name} onNotesChanged={onNotesChanged} />
                          <Button variant="ghost" size="icon-xs" onClick={() => onEdit(r)} title="تعديل" aria-label="تعديل"><Pencil className="w-3.5 h-3.5" /></Button>
                          {canReview && tab === "review" && (
                            <Button variant="ghost" size="icon-xs" disabled={saving} onClick={() => moveTo("ready", [r.id])} title="تم التحقق — جاهز للاستهداف" aria-label="تم التحقق — جاهز للاستهداف" className="text-cc-green">
                              <UserCheck className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          {tab === "ready" && canTransfer && (
                            <Button variant="ghost" size="icon-xs" onClick={() => setTransferIds([r.id])} title="نقل للمبيعات" aria-label="نقل للمبيعات" className="text-violet-400 hover:text-violet-300 hover:bg-violet-500/10">
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {transferIds && (
        <TransferDialog
          ids={transferIds}
          name={transferIds.length === 1 ? list.find((r) => r.id === transferIds[0])?.customer_name : undefined}
          orgId={orgId}
          onClose={() => setTransferIds(null)}
          onTransferred={(moved) => {
            setPicked((prev) => new Set([...prev].filter((id) => !moved[id])));
            onTransferred(moved);
          }}
        />
      )}
    </div>
  );
}

function TransferDialog({ ids, name, orgId, onClose, onTransferred }: {
  ids: string[]; name?: string; orgId: string | null | undefined; onClose: () => void; onTransferred: (moved: Record<string, string>) => void;
}) {
  const merged = !hasQSales(orgId); // نحجز: قسم واحد باسم «المبيعات»
  const label = (t: SalesType) => (merged ? "المبيعات" : SALES_TYPE_LABEL[t]);
  const [who] = useState(name ? `«${name}»` : `العملاء المحددون (${ids.length})`);
  const [to, setTo] = useState<SalesType | null>(merged ? "office" : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [movedCount, setMovedCount] = useState(0);
  const [done, setDone] = useState(false);

  async function transfer() {
    if (!to) return;
    setSaving(true);
    setError("");
    let count = 0;
    let failure = "";
    try {
      for (let i = 0; i < ids.length; i += BATCH) {
        const res = await fetch("/api/renewals/transfer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: ids.slice(i, i + BATCH), to }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) { failure = json.error || "تعذّر نقل العملاء"; break; }
        count += Object.keys(json.moved).length;
        onTransferred(json.moved);
      }
    } catch {
      failure = "انقطع الاتصال — حدّث الصفحة وتأكد قبل إعادة النقل";
    }
    setMovedCount(count);
    setDone(count > 0);
    setError(failure || (count < ids.length ? "بعض العملاء ما انتقلوا لأن بياناتهم تغيّرت — حدّث الصفحة" : ""));
    setSaving(false);
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="pr-8">
          <DialogTitle>{done ? "تم النقل" : "نقل للمبيعات"}</DialogTitle>
          <DialogDescription>
            {done
              ? `انتقل ${movedCount} من ${ids.length} إلى ${label(to!)} بمرحلة «عميل جديد».`
              : `${who}: تنفتح مبيعة جديدة بمرحلة «عميل جديد» ومصدر «تجديد» مع نفس الموظف المسؤول، ويخرج من هذه القائمة. سجل التجديد يبقى محفوظاً في الإحصائيات.`}
          </DialogDescription>
        </DialogHeader>
        {!done && !merged && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label="القسم">
            {SALES_TYPES.map((t) => (
              <Button key={t} variant={to === t ? "default" : "outline"} aria-pressed={to === t} disabled={saving} onClick={() => setTo(t)}>{label(t)}</Button>
            ))}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>{done ? "إغلاق" : "إلغاء"}</Button>
          {done ? (
            <Link href={salesPagePath(to, orgId)} className="inline-flex items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">فتح {label(to!)}</Link>
          ) : (
            <Button onClick={transfer} disabled={!to || saving}>{saving ? "جاري النقل..." : "نقل"}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
