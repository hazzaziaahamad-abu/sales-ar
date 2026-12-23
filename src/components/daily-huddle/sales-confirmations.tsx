"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BadgeCheck, Check, X, ChevronRight, ChevronLeft, Loader2, AlertTriangle, Undo2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  fetchDeals, fetchRenewals, getEditableContent, saveEditableContent, getEditableContentRange,
} from "@/lib/supabase/db";
import { saudiDateStr } from "@/lib/utils/format";
import type { Deal, Renewal } from "@/types";
import { Skeleton } from "@/components/ui/skeleton";
import { SALES_TYPE_LABEL, toSalesType } from "@/lib/sales-types";

// تأكيدات المبيعات: كل بيع مكتمل (صفقة أو تجديد) يحتاج تحقق المدير.
// التأكيد يُخزَّن هنا فقط ولا يغيّر شيئاً في أقسام المبيعات/التجديدات.
const KEY_PREFIX = "sales_confirm";
const DAY_MS = 86_400_000;

type Verdict = "confirmed" | "rejected";
interface Confirmation { status: Verdict; note?: string; by?: string; at: string }
type DayConfirmations = Record<string, Confirmation>;

interface SaleItem {
  key: string;            // deal:<id> | renewal:<id>
  day: string;
  client: string;
  rep: string;
  kind: string;
  plan?: string;
  amount: number;
  at?: string;
}

const dayKey = (day: string) => `${KEY_PREFIX}:${day}`;

function dayOf(s?: string | null): string {
  if (!s) return "";
  return s.length === 10 ? s : saudiDateStr(new Date(s));
}
function shiftDay(day: string, delta: number): string {
  return saudiDateStr(new Date(new Date(`${day}T12:00:00+03:00`).getTime() + delta * DAY_MS));
}
function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00+03:00`).toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", day: "numeric", month: "long" });
}
function timeOf(s?: string): string {
  if (!s || s.length === 10) return "";
  return new Date(s).toLocaleTimeString("ar-SA-u-ca-gregory-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });
}

function toSales(deals: Deal[], renewals: Renewal[]): SaleItem[] {
  const items: SaleItem[] = [];
  for (const d of deals) {
    if (d.stage !== "مكتملة") continue;
    const at = d.close_date || d.updated_at;
    items.push({
      key: `deal:${d.id}`,
      day: dayOf(at),
      client: d.client_name,
      rep: d.assigned_rep_name || "بلا مسؤول",
      kind: SALES_TYPE_LABEL[toSalesType(d.sales_type)],
      plan: d.plan,
      amount: d.deal_value || 0,
      at,
    });
  }
  for (const r of renewals) {
    if (r.status !== "مكتمل") continue;
    const at = r.payment_date || r.updated_at;
    items.push({
      key: `renewal:${r.id}`,
      day: dayOf(at),
      client: r.customer_name,
      rep: r.assigned_rep || "بلا مسؤول",
      kind: "تجديد",
      plan: r.plan_name,
      amount: r.plan_price || 0,
      at,
    });
  }
  return items;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
function lastDayOfMonth(month: number, year: number): string {
  return `${year}-${pad2(month)}-${pad2(new Date(year, month, 0).getDate())}`;
}
function shortDayLabel(day: string): string {
  return new Date(`${day}T12:00:00+03:00`).toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "short", day: "numeric", month: "short" });
}

export function SalesConfirmations({ canConfirm, month, year }: { canConfirm: boolean; month: number; year: number }) {
  const { user } = useAuth();
  const today = saudiDateStr();
  const monthPrefix = `${year}-${pad2(month)}`;
  const monthFirst = `${monthPrefix}-01`;
  const monthLast = lastDayOfMonth(month, year);
  const monthMax = monthLast < today ? monthLast : today;

  // null = كل الشهر المختار، أو يوم محدد داخله
  const [day, setDay] = useState<string | null>(null);
  const [sales, setSales] = useState<SaleItem[]>([]);
  const [confirmations, setConfirmations] = useState<Record<string, DayConfirmations>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<{ key: string; note: string } | null>(null);

  // تغيير الشهر يرجّع العرض لكامل الشهر
  useEffect(() => { setDay(null); }, [month, year]);

  const load = useCallback(async () => {
    try {
      const [deals, renewals, rows] = await Promise.all([
        fetchDeals(),
        fetchRenewals(),
        getEditableContentRange<DayConfirmations>(dayKey("0000-00-00"), dayKey("9999-99-99")),
      ]);
      setSales(toSales(deals, renewals));
      const map: Record<string, DayConfirmations> = {};
      for (const r of rows) map[r.key.slice(KEY_PREFIX.length + 1)] = r.value ?? {};
      setConfirmations(map);
    } catch (e) {
      console.error(e);
      setError("تعذّر تحميل المبيعات");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const monthSales = useMemo(
    () => sales.filter(s => s.day.startsWith(monthPrefix)),
    [sales, monthPrefix]
  );

  const daySales = useMemo(
    () => (day ? monthSales.filter(s => s.day === day) : monthSales)
      .slice()
      .sort((a, b) => (day ? b.amount - a.amount : b.day.localeCompare(a.day) || b.amount - a.amount)),
    [monthSales, day]
  );

  const confOf = useCallback((s: SaleItem) => confirmations[s.day]?.[s.key], [confirmations]);

  // أيام الشهر اللي فيها مبيعات (مع عدد غير المؤكد)
  const monthDays = useMemo(() => {
    const byDay = new Map<string, { total: number; pending: number }>();
    for (const s of monthSales) {
      const e = byDay.get(s.day) ?? { total: 0, pending: 0 };
      e.total++;
      if (!confOf(s)) e.pending++;
      byDay.set(s.day, e);
    }
    return Array.from(byDay.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [monthSales, confOf]);

  const summarize = useCallback((items: SaleItem[]) => {
    const r = { total: items.length, amount: 0, confirmed: 0, confirmedAmount: 0, rejected: 0, rejectedAmount: 0, pending: 0, pendingAmount: 0 };
    for (const s of items) {
      r.amount += s.amount;
      const c = confOf(s);
      if (c?.status === "confirmed") { r.confirmed++; r.confirmedAmount += s.amount; }
      else if (c?.status === "rejected") { r.rejected++; r.rejectedAmount += s.amount; }
      else { r.pending++; r.pendingAmount += s.amount; }
    }
    return r;
  }, [confOf]);

  const monthStats = useMemo(() => summarize(monthSales), [summarize, monthSales]);
  const stats = useMemo(() => summarize(daySales), [summarize, daySales]);
  const confirmedPct = monthStats.amount > 0 ? Math.round((monthStats.confirmedAmount / monthStats.amount) * 100) : 0;
  const pendingPct = monthStats.amount > 0 ? Math.round((monthStats.pendingAmount / monthStats.amount) * 100) : 0;

  async function setVerdict(item: SaleItem, verdict: Verdict | null, note?: string) {
    if (!canConfirm) return;
    setSavingKey(item.key);
    setError(null);
    try {
      // نقرأ آخر نسخة قبل الحفظ حتى لا نمسح تأكيداً سُجّل من جهاز آخر
      const latest = (await getEditableContent<DayConfirmations>(dayKey(item.day))) ?? {};
      const next: DayConfirmations = { ...latest };
      if (verdict) {
        next[item.key] = { status: verdict, note: note?.trim() || undefined, by: user?.name, at: new Date().toISOString() };
      } else {
        delete next[item.key];
      }
      await saveEditableContent(dayKey(item.day), next);
      setConfirmations(prev => ({ ...prev, [item.day]: next }));
      setRejecting(null);
    } catch (e) {
      console.error(e);
      setError("تعذّر حفظ التأكيد");
    } finally {
      setSavingKey(null);
    }
  }

  if (loading) return <Skeleton className="h-72 rounded-2xl" />;

  return (
    <div className="space-y-4">
      {/* Header + day navigation */}
      <div className="cc-card rounded-2xl p-4 border border-emerald-500/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BadgeCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold text-foreground">تأكيدات المبيعات</h2>
              <p className="text-[11px] text-muted-foreground">
                {canConfirm ? "راجع كل بيع وأكّده أو ارفضه" : "التأكيد من المدير فقط — تقدر تشوف الحالة"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setDay(null)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-bold border transition ${
                day === null ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" : "bg-white/[0.04] text-muted-foreground border-white/[0.08] hover:text-foreground"
              }`}
            >
              كل الشهر
            </button>
            <button onClick={() => setDay(d => (d && d > monthFirst ? shiftDay(d, -1) : d ?? monthMax))} disabled={day !== null && day <= monthFirst} title="اليوم السابق" className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.05] text-muted-foreground hover:text-foreground disabled:opacity-30">
              <ChevronRight className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={day ?? ""}
              min={monthFirst}
              max={monthMax}
              onChange={e => setDay(e.target.value || null)}
              className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-sm text-foreground"
            />
            <button onClick={() => setDay(d => (d && d < monthMax ? shiftDay(d, 1) : d ?? monthFirst))} disabled={day !== null && day >= monthMax} title="اليوم التالي" className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.05] text-muted-foreground hover:text-foreground disabled:opacity-30">
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
        <p className="text-[12px] text-muted-foreground mt-2">
          {day ? dayLabel(day) : `كل مبيعات ${new Date(`${monthFirst}T12:00:00+03:00`).toLocaleDateString("ar-SA-u-ca-gregory", { month: "long", year: "numeric" })}`}
        </p>

        {/* إجمالي الشهر — مبالغ بانتظار التأكيد والمؤكدة */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
          <BigStat label="إجمالي مبيعات الشهر" amount={monthStats.amount} count={monthStats.total} tone="text-foreground" border="border-white/[0.08]" />
          <BigStat label="بانتظار التأكيد" amount={monthStats.pendingAmount} count={monthStats.pending} tone={monthStats.pending ? "text-amber-400" : "text-muted-foreground"} border="border-amber-500/25" />
          <BigStat label="تم التأكيد" amount={monthStats.confirmedAmount} count={monthStats.confirmed} tone="text-emerald-400" border="border-emerald-500/25" />
          <BigStat label="مرفوضة" amount={monthStats.rejectedAmount} count={monthStats.rejected} tone={monthStats.rejected ? "text-red-400" : "text-muted-foreground"} border="border-red-500/20" />
        </div>
        {monthStats.amount > 0 && (
          <div className="mt-3">
            <div className="flex h-2.5 rounded-full overflow-hidden bg-white/[0.04]">
              <div className="bg-emerald-500" style={{ width: `${confirmedPct}%` }} />
              <div className="bg-amber-500" style={{ width: `${pendingPct}%` }} />
              <div className="bg-red-500/70" style={{ width: `${Math.max(0, 100 - confirmedPct - pendingPct)}%` }} />
            </div>
            <p className="text-[12px] text-muted-foreground mt-1.5">
              تم التأكيد <span className="text-emerald-400 font-bold font-mono">{exactMoney(monthStats.confirmedAmount)}</span>
              {" "}من أصل <span className="text-foreground font-bold font-mono">{exactMoney(monthStats.amount)}</span>
              {" "}· باقي بانتظار التأكيد <span className="text-amber-400 font-bold font-mono">{exactMoney(monthStats.pendingAmount)}</span>
            </p>
          </div>
        )}

        {/* إحصائيات اليوم المختار */}
        {day && (
          <div className="mt-3 pt-3 border-t border-white/[0.06]">
            <p className="text-[11px] font-bold text-muted-foreground mb-2">إحصائيات اليوم المختار</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Stat label="مبيعات اليوم" value={String(stats.total)} sub={exactMoney(stats.amount)} tone="text-foreground" />
              <Stat label="بانتظار التأكيد" value={String(stats.pending)} sub={exactMoney(stats.pendingAmount)} tone={stats.pending ? "text-amber-400" : "text-muted-foreground"} />
              <Stat label="مؤكدة" value={String(stats.confirmed)} sub={exactMoney(stats.confirmedAmount)} tone="text-emerald-400" />
              <Stat label="مرفوضة" value={String(stats.rejected)} sub={exactMoney(stats.rejectedAmount)} tone={stats.rejected ? "text-red-400" : "text-muted-foreground"} />
            </div>
          </div>
        )}
      </div>

      {error && <div className="rounded-[14px] p-3 text-sm bg-red-500/10 text-red-400 border border-red-500/20">{error}</div>}

      {/* أيام الشهر اللي فيها مبيعات */}
      {monthDays.length > 0 && (
        <div className="rounded-[14px] p-3 bg-white/[0.02] border border-white/[0.06]">
          <p className="text-[12px] font-bold text-muted-foreground flex items-center gap-1.5 mb-2">
            {monthDays.some(([, e]) => e.pending > 0) && <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />}
            أيام الشهر — الأصفر فيه مبيعات ما تأكدت
          </p>
          <div className="flex flex-wrap gap-1.5">
            {monthDays.map(([d, e]) => (
              <button
                key={d}
                onClick={() => setDay(day === d ? null : d)}
                className={`text-[11px] px-2.5 py-1 rounded-lg transition border ${
                  day === d
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                    : e.pending > 0
                    ? "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border-transparent"
                    : "bg-white/[0.04] text-muted-foreground hover:text-foreground border-transparent"
                }`}
              >
                {shortDayLabel(d)} · {e.pending > 0 ? `${e.pending}/${e.total}` : `${e.total} ✓`}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* قائمة المبيعات */}
      {daySales.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-10">{day ? "ما فيه مبيعات مكتملة في هذا اليوم" : "ما فيه مبيعات مكتملة في هذا الشهر"}</p>
      ) : (
        <div className="space-y-2">
          {daySales.map(s => {
            const c = confOf(s);
            const saving = savingKey === s.key;
            const border =
              c?.status === "confirmed" ? "border-emerald-500/30 bg-emerald-500/[0.04]" :
              c?.status === "rejected" ? "border-red-500/30 bg-red-500/[0.04]" :
              "border-amber-500/25 bg-white/[0.02]";
            return (
              <div key={s.key} className={`rounded-xl p-3 border ${border}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-foreground truncate">{s.client}</div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {!day ? `${shortDayLabel(s.day)} · ` : ""}{s.rep} · {s.kind}{s.plan ? ` · ${s.plan}` : ""}{timeOf(s.at) ? ` · ${timeOf(s.at)}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-mono text-foreground">{exactMoney(s.amount)}</span>
                    {c ? (
                      <span className={`text-[11px] font-bold px-2 py-1 rounded-full ${c.status === "confirmed" ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"}`}>
                        {c.status === "confirmed" ? "مؤكدة ✓" : "مرفوضة"}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2 py-1 rounded-full bg-amber-500/15 text-amber-400">بانتظار التأكيد</span>
                    )}
                  </div>
                </div>

                {c?.note && <p className="text-[11px] text-muted-foreground mt-2">ملاحظة: {c.note}</p>}

                {canConfirm && (
                  <div className="flex flex-wrap items-center gap-2 mt-2.5">
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                    ) : c ? (
                      <button onClick={() => setVerdict(s, null)} className="text-[11px] px-2.5 py-1 rounded-lg bg-white/[0.05] text-muted-foreground hover:text-foreground flex items-center gap-1">
                        <Undo2 className="w-3 h-3" /> تراجع
                      </button>
                    ) : rejecting?.key === s.key ? (
                      <>
                        <input
                          autoFocus
                          value={rejecting.note}
                          onChange={e => setRejecting({ key: s.key, note: e.target.value })}
                          onKeyDown={e => e.key === "Enter" && setVerdict(s, "rejected", rejecting.note)}
                          placeholder="سبب الرفض (اختياري)"
                          className="flex-1 min-w-[160px] bg-transparent border border-white/[0.12] rounded-lg px-2.5 py-1 text-[12px] text-foreground outline-none focus:border-red-500/40"
                        />
                        <button onClick={() => setVerdict(s, "rejected", rejecting.note)} className="text-[11px] px-2.5 py-1 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25">تأكيد الرفض</button>
                        <button onClick={() => setRejecting(null)} className="text-[11px] px-2.5 py-1 rounded-lg bg-white/[0.05] text-muted-foreground">إلغاء</button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => setVerdict(s, "confirmed")} className="text-[11px] px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/20 flex items-center gap-1">
                          <Check className="w-3 h-3" /> تأكيد
                        </button>
                        <button onClick={() => setRejecting({ key: s.key, note: "" })} className="text-[11px] px-3 py-1 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20 flex items-center gap-1">
                          <X className="w-3 h-3" /> رفض
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone: string }) {
  return (
    <div className="rounded-xl p-2.5 bg-white/[0.03] border border-white/[0.06]">
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className={`text-lg font-extrabold font-mono mt-0.5 ${tone}`}>{value}</p>
      {sub && <p className="text-[10px] text-muted-foreground/70">{sub}</p>}
    </div>
  );
}

// الرقم بالضبط بدون فواصل أو اختصار، مثل 21955 ر.س
function exactMoney(value: number): string {
  return `${value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 2 })} ر.س`;
}

function BigStat({ label, amount, count, tone, border }: { label: string; amount: number; count: number; tone: string; border: string }) {
  return (
    <div className={`rounded-xl p-3 bg-white/[0.03] border ${border}`}>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={`text-base sm:text-lg font-extrabold font-mono mt-0.5 ${tone}`}>{exactMoney(amount)}</p>
      <p className="text-[10px] text-muted-foreground/70">{count} عملية</p>
    </div>
  );
}
