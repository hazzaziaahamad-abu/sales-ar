"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, ChevronDown, ChevronUp, Pencil, UserX } from "lucide-react";
import type { Renewal } from "@/types";
import { FollowUpLogButton } from "@/components/follow-up-log";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { notRenewedYet } from "@/lib/not-renewed";
import { hasQSales, SALES_TYPES, SALES_TYPE_LABEL, salesPagePath, type SalesType } from "@/lib/sales-types";
import { formatDate, formatMoneyFull, formatPhone, todayLocal } from "@/lib/utils/format";

const BATCH = 100; // حد السيرفر لكل طلب

interface Props {
  renewals: Renewal[];
  orgId: string | null | undefined;
  /** النقل للمبيعات: المدير فقط (والسيرفر يتحقق من الصلاحية) */
  canTransfer: boolean;
  onOpenProfile: (r: Renewal) => void;
  onEdit: (r: Renewal) => void;
  onNotesChanged: () => void;
  onTransferred: (moved: Record<string, string>) => void;
}

const statusText = (r: Renewal) => (r.status === "ملغي بسبب" ? `ملغي: ${r.cancel_reason || "بدون سبب"}` : r.status);

/** «لم يجدد إلى الآن»: آخر 12 شهراً، بدون من أغلق النشاط — لا تتأثر بفلتر الشهر. */
export function NotRenewedList({ renewals, orgId, canTransfer, onOpenProfile, onEdit, onNotesChanged, onTransferred }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [transferIds, setTransferIds] = useState<string[] | null>(null);

  const list = useMemo(() => notRenewedYet(renewals, todayLocal()), [renewals]);
  const statuses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of list) counts.set(statusText(r), (counts.get(statusText(r)) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [list]);

  const q = search.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const visible = list.filter((r) =>
    (!status || statusText(r) === status) &&
    (!q || r.customer_name.toLowerCase().includes(q) || (digits.length >= 4 && (r.customer_phone || "").replace(/\D/g, "").includes(digits))));
  // المحدد = الظاهر فقط، حتى ما يُنقل عميل مخفي بالفلتر
  const selected = visible.filter((r) => picked.has(r.id));
  const allSelected = visible.length > 0 && selected.length === visible.length;

  const toggle = (id: string) => setPicked((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <div className="cc-card rounded-xl overflow-hidden">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center justify-between gap-3 p-4 text-right hover:bg-white/[0.02] transition-colors">
        <span className="flex items-center gap-2 flex-wrap">
          <UserX className="w-4 h-4 text-amber" />
          <span className="text-sm font-bold text-foreground">لم يجدد إلى الآن</span>
          <span className="text-[12px] px-2 py-0.5 rounded-full bg-amber-dim text-amber font-semibold">{list.length}</span>
          <span className="text-[12px] text-muted-foreground">آخر 12 شهراً، بدون من أغلق النشاط</span>
        </span>
        {open ? <ChevronUp className="w-4 h-4 shrink-0 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />}
      </button>

      {open && (
        <div className="border-t border-border">
          <div className="p-3 flex items-center gap-2 flex-wrap">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم العميل أو الجوال" aria-label="بحث في القائمة" className="w-full sm:w-56" />
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="الحالة" className="h-8 rounded-lg border border-border bg-card px-2 text-sm text-foreground">
              <option value="">كل الحالات ({list.length})</option>
              {statuses.map(([s, n]) => <option key={s} value={s}>{s} ({n})</option>)}
            </select>
            {canTransfer && (
              <Button className="ms-auto" disabled={!selected.length} onClick={() => setTransferIds(selected.map((r) => r.id))}>
                <ArrowLeftRight className="w-4 h-4" />
                نقل للمبيعات{selected.length > 0 && ` (${selected.length})`}
              </Button>
            )}
          </div>
          {visible.length === 0 ? (
            <p className="px-4 pb-6 pt-2 text-center text-sm text-muted-foreground">{list.length ? "لا توجد نتائج" : "كل العملاء جدّدوا"}</p>
          ) : (
            <div className="max-h-[32rem] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {canTransfer && (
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
                      {canTransfer && (
                        <TableCell>
                          <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`تحديد ${r.customer_name}`} className="w-4 h-4 accent-cyan" />
                        </TableCell>
                      )}
                      <TableCell className="font-medium text-foreground">
                        <button onClick={() => onOpenProfile(r)} className="text-right hover:text-primary hover:underline">{r.customer_name}</button>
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
                          {canTransfer && (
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
