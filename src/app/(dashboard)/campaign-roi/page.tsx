"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeDollarSign, AlertTriangle, Check, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { fetchAdSpend, upsertAdSpend, fetchAdDeals, updateDeal, createFollowUpNote, type AdDeal } from "@/lib/supabase/db";
import { CAMPAIGN_CHANNELS, campaignMonthLabel, campaignMonthOptions } from "@/lib/utils/constants";
import { formatMoneyFull, formatDate } from "@/lib/utils/format";
import type { AdSpend } from "@/types";

/**
 * «عائد الحملات» — للمدير فقط.
 * المدير يُدخل المصروف لكل شهر حملة وقناة، والصفحة تحسب من صفقات «حملة اعلانية»:
 * العملاء المحتملين، المكتملة، الإيراد، العائد على الإعلان، تكلفة العميل.
 * القياس بـ«شهر الحملة» (الشهر الذي جاء منه العميل) وليس شهر الدفع.
 */

const DONE = "مكتملة";
const UNSET = "غير محدد";
type Row = { leads: number; closed: number; revenue: number; spend: number };
const emptyRow = (): Row => ({ leads: 0, closed: 0, revenue: 0, spend: 0 });

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const money = (v: number | null) => (v === null ? "—" : formatMoneyFull(Math.round(v)));
const roasLabel = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}×`);
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

export default function CampaignRoiPage() {
  const { user, isImpersonating, loading: authLoading } = useAuth();
  const router = useRouter();
  const isOwner = !!user?.isSuperAdmin && !isImpersonating;

  const months = useMemo(() => campaignMonthOptions(), []);
  const [month, setMonth] = useState(months[0]);
  const [deals, setDeals] = useState<AdDeal[]>([]);
  const [spend, setSpend] = useState<AdSpend[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!authLoading && !isOwner) router.replace("/my-day");
  }, [authLoading, isOwner, router]);

  useEffect(() => {
    if (!isOwner) return;
    Promise.all([fetchAdDeals(), fetchAdSpend()])
      .then(([d, s]) => { setDeals(d); setSpend(s); })
      .catch((e) => setError(e?.message || "تعذّر تحميل البيانات"))
      .finally(() => setLoading(false));
  }, [isOwner]);

  // month → channel → Row
  const grid = useMemo(() => {
    const g = new Map<string, Map<string, Row>>();
    const cell = (m: string, c: string) => {
      if (!g.has(m)) g.set(m, new Map());
      const mm = g.get(m)!;
      if (!mm.has(c)) mm.set(c, emptyRow());
      return mm.get(c)!;
    };
    for (const d of deals) {
      if (!d.campaign_month) continue;
      const r = cell(d.campaign_month, d.campaign_channel || UNSET);
      r.leads++;
      if (d.stage === DONE) { r.closed++; r.revenue += Number(d.deal_value) || 0; }
    }
    for (const s of spend) cell(s.month, s.channel).spend += Number(s.amount) || 0;
    return g;
  }, [deals, spend]);

  const monthTotal = (m: string): Row => {
    const t = emptyRow();
    for (const r of grid.get(m)?.values() ?? []) { t.leads += r.leads; t.closed += r.closed; t.revenue += r.revenue; t.spend += r.spend; }
    return t;
  };

  const missing = useMemo(
    () => deals.filter((d) => !d.campaign_month || !d.campaign_channel),
    [deals]
  );

  if (authLoading || !isOwner) return null;

  const sel = monthTotal(month);
  const channelRows = [...CAMPAIGN_CHANNELS, UNSET] as string[];
  const spendOf = (m: string, c: string) => spend.find((s) => s.month === m && s.channel === c);

  async function saveSpend(m: string, c: string, amount: number) {
    const saved = await upsertAdSpend(m, c, amount, spendOf(m, c)?.notes);
    setSpend((prev) => [...prev.filter((s) => !(s.month === m && s.channel === c)), saved]);
  }

  async function saveDealCampaign(d: AdDeal, cm: string, ch: string) {
    const updated = await updateDeal(d.id, { campaign_month: cm || null, campaign_channel: ch || null });
    const changes: string[] = [];
    if ((d.campaign_month || "") !== cm) changes.push(`شهر الحملة: ${campaignMonthLabel(d.campaign_month) || "—"} ← ${campaignMonthLabel(cm) || "—"}`);
    if ((d.campaign_channel || "") !== ch) changes.push(`قناة الحملة: ${d.campaign_channel || "—"} ← ${ch || "—"}`);
    if (changes.length) createFollowUpNote("deal", d.id, `📝 تحديث تلقائي:\n${changes.join("\n")}`, user?.name || "النظام").catch(console.error);
    setDeals((prev) => prev.map((x) => (x.id === d.id ? { ...x, campaign_month: updated.campaign_month, campaign_channel: updated.campaign_channel } : x)));
  }

  return (
    <div className="max-w-6xl mx-auto pb-16 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
            <BadgeDollarSign className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-foreground">عائد الحملات</h1>
            <p className="text-xs text-muted-foreground">كم صرفنا على كل قناة، وكم جابت — حسب شهر الحملة وليس شهر الدفع.</p>
          </div>
        </div>
        <select
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          {months.map((m) => <option key={m} value={m}>{campaignMonthLabel(m)}</option>)}
        </select>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> جاري التحميل...</div>
      ) : (
        <>
          {/* بطاقات الشهر المختار */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <Kpi label="المصروف" value={formatMoneyFull(sel.spend)} />
            <Kpi label="الإيراد" value={formatMoneyFull(sel.revenue)} tone="emerald" />
            <Kpi label="العائد على الإعلان" value={roasLabel(ratio(sel.revenue, sel.spend))} tone={sel.spend > 0 && sel.revenue >= sel.spend ? "emerald" : "amber"} />
            <Kpi label="عملاء محتملين" value={String(sel.leads)} />
            <Kpi label="مبيعات مكتملة" value={`${sel.closed} (${pct(ratio(sel.closed, sel.leads))})`} />
            <Kpi label="تكلفة العميل المدفوع" value={money(ratio(sel.spend, sel.closed))} />
          </div>

          {/* حسب القناة — مع إدخال المصروف */}
          <Section title={`حسب القناة — ${campaignMonthLabel(month)}`} hint="اكتب المصروف واضغط خارج الخانة للحفظ">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-muted-foreground border-b border-border">
                  <Th>القناة</Th><Th>المصروف</Th><Th>عملاء محتملين</Th><Th>مكتملة</Th><Th>نسبة الإغلاق</Th>
                  <Th>الإيراد</Th><Th>العائد</Th><Th>تكلفة العميل المحتمل</Th><Th>تكلفة العميل المدفوع</Th>
                </tr>
              </thead>
              <tbody>
                {channelRows.map((c) => {
                  const r = grid.get(month)?.get(c) ?? emptyRow();
                  if (c === UNSET && r.leads === 0) return null;
                  return (
                    <tr key={c} className="border-b border-border/50">
                      <Td className="font-semibold">{c === UNSET ? <span className="text-amber-400">{UNSET}</span> : c}</Td>
                      <Td>
                        {c === UNSET ? "—" : (
                          <SpendInput key={`${month}-${c}`} initial={spendOf(month, c)?.amount ?? 0} onSave={(v) => saveSpend(month, c, v)} />
                        )}
                      </Td>
                      <Td>{r.leads}</Td>
                      <Td>{r.closed}</Td>
                      <Td>{pct(ratio(r.closed, r.leads))}</Td>
                      <Td className="text-emerald-400">{formatMoneyFull(r.revenue)}</Td>
                      <Td>{roasLabel(ratio(r.revenue, r.spend))}</Td>
                      <Td>{money(ratio(r.spend, r.leads))}</Td>
                      <Td>{money(ratio(r.spend, r.closed))}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>

          {/* آخر 12 شهر */}
          <Section title="آخر 12 شهر" hint="اضغط على الشهر لعرض تفاصيله">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-muted-foreground border-b border-border">
                  <Th>الشهر</Th><Th>المصروف</Th><Th>عملاء محتملين</Th><Th>مكتملة</Th><Th>الإيراد</Th><Th>العائد</Th><Th>تكلفة العميل المدفوع</Th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => {
                  const t = monthTotal(m);
                  return (
                    <tr
                      key={m}
                      onClick={() => setMonth(m)}
                      className={`border-b border-border/50 cursor-pointer hover:bg-muted/30 ${m === month ? "bg-primary/10" : ""}`}
                    >
                      <Td className="font-semibold">{campaignMonthLabel(m)}</Td>
                      <Td>{formatMoneyFull(t.spend)}</Td>
                      <Td>{t.leads}</Td>
                      <Td>{t.closed}</Td>
                      <Td className="text-emerald-400">{formatMoneyFull(t.revenue)}</Td>
                      <Td>{roasLabel(ratio(t.revenue, t.spend))}</Td>
                      <Td>{money(ratio(t.spend, t.closed))}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>

          <MissingDeals deals={missing} months={months} onSave={saveDealCampaign} />
        </>
      )}
    </div>
  );
}

/* ─── المبيعات الإعلانية الناقصة شهر الحملة أو القناة ─── */
function MissingDeals({ deals, months, onSave }: {
  deals: AdDeal[];
  months: string[];
  onSave: (d: AdDeal, cm: string, ch: string) => Promise<void>;
}) {
  const [onlyDone, setOnlyDone] = useState(true);
  const list = deals.filter((d) => !onlyDone || d.stage === DONE);
  const doneCount = deals.filter((d) => d.stage === DONE).length;
  const doneRevenue = deals.filter((d) => d.stage === DONE).reduce((a, d) => a + (Number(d.deal_value) || 0), 0);

  return (
    <Section
      title="مبيعات إعلانية ناقصة البيانات"
      hint="لا تدخل في الحساب أعلاه حتى يتحدد شهر الحملة والقناة"
      right={
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
          <input type="checkbox" checked={onlyDone} onChange={(e) => setOnlyDone(e.target.checked)} />
          المكتملة فقط
        </label>
      }
    >
      {doneCount > 0 && (
        <div className="flex items-center gap-2 text-xs text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2 mb-3">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          {doneCount} مبيعة مكتملة بإيراد {formatMoneyFull(doneRevenue)} غير محسوبة على أي حملة.
        </div>
      )}
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">كل المبيعات مكتملة البيانات 👌</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] text-muted-foreground border-b border-border">
              <Th>العميل</Th><Th>الحالة</Th><Th>القيمة</Th><Th>التاريخ</Th><Th>الموظف</Th><Th>شهر الحملة</Th><Th>القناة</Th><Th />
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 300).map((d) => <MissingRow key={d.id} d={d} months={months} onSave={onSave} />)}
          </tbody>
        </table>
      )}
      {list.length > 300 && <p className="text-[11px] text-muted-foreground mt-2">يظهر أول 300 من {list.length} — أكمل هذه وتظهر البقية.</p>}
    </Section>
  );
}

function MissingRow({ d, months, onSave }: { d: AdDeal; months: string[]; onSave: (d: AdDeal, cm: string, ch: string) => Promise<void> }) {
  const [cm, setCm] = useState(d.campaign_month || "");
  const [ch, setCh] = useState(d.campaign_channel || "");
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const dirty = cm !== (d.campaign_month || "") || ch !== (d.campaign_channel || "");
  const opts = cm && !months.includes(cm) ? [...months, cm] : months;

  async function save() {
    setState("saving");
    try { await onSave(d, cm, ch); setState("idle"); } catch { setState("error"); }
  }

  return (
    <tr className="border-b border-border/50">
      <Td className="font-medium">{d.client_name}</Td>
      <Td className={d.stage === DONE ? "text-emerald-400" : "text-muted-foreground"}>{d.stage}</Td>
      <Td>{d.deal_value ? formatMoneyFull(Number(d.deal_value)) : "—"}</Td>
      <Td className="text-xs text-muted-foreground">{d.deal_date ? formatDate(d.deal_date) : "—"}</Td>
      <Td className="text-xs">{d.assigned_rep_name || "—"}</Td>
      <Td>
        <select value={cm} onChange={(e) => setCm(e.target.value)} className={`h-8 rounded-md border bg-background px-2 text-xs ${cm ? "border-input" : "border-amber-500/50"}`}>
          <option value="">—</option>
          {opts.map((m) => <option key={m} value={m}>{campaignMonthLabel(m)}</option>)}
        </select>
      </Td>
      <Td>
        <select value={ch} onChange={(e) => setCh(e.target.value)} className={`h-8 rounded-md border bg-background px-2 text-xs ${ch ? "border-input" : "border-amber-500/50"}`}>
          <option value="">—</option>
          {CAMPAIGN_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </Td>
      <Td>
        <button
          onClick={save}
          disabled={!dirty || state === "saving"}
          className="h-8 px-3 rounded-md text-xs font-semibold bg-primary/15 text-primary disabled:opacity-40 hover:bg-primary/25"
        >
          {state === "saving" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : state === "error" ? "خطأ — أعد" : "حفظ"}
        </button>
      </Td>
    </tr>
  );
}

function SpendInput({ initial, onSave }: { initial: number; onSave: (v: number) => Promise<void> }) {
  const [val, setVal] = useState(initial ? String(initial) : "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  async function commit() {
    const n = Number(val.replace(/[^\d.]/g, "")) || 0;
    if (n === (Number(initial) || 0)) return;
    setState("saving");
    try { await onSave(n); setState("saved"); setTimeout(() => setState("idle"), 1500); } catch { setState("error"); }
  }

  return (
    <div className="flex items-center gap-1.5">
      <input
        inputMode="decimal"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        placeholder="0"
        dir="ltr"
        className={`h-8 w-24 rounded-md border bg-background px-2 text-sm text-left ${state === "error" ? "border-red-500" : "border-input"}`}
      />
      {state === "saving" && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
      {state === "saved" && <Check className="w-3.5 h-3.5 text-emerald-400" />}
      {state === "error" && <span className="text-[10px] text-red-400">لم يُحفظ</span>}
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "emerald" | "amber" }) {
  const color = tone === "emerald" ? "text-emerald-400" : tone === "amber" ? "text-amber-400" : "text-foreground";
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={`text-lg font-bold mt-1 ${color}`} dir="auto">{value}</p>
    </div>
  );
}

function Section({ title, hint, right, children }: { title: string; hint?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-bold text-foreground">{title}</h2>
          {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
        </div>
        {right}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

const Th = ({ children }: { children?: React.ReactNode }) => <th className="text-right font-medium py-2 px-2 whitespace-nowrap">{children}</th>;
const Td = ({ children, className = "" }: { children?: React.ReactNode; className?: string }) => (
  <td className={`py-2 px-2 whitespace-nowrap ${className}`}>{children}</td>
);
