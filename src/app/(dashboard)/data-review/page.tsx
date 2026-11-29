"use client";

// «مراجعة البيانات» — قائمة فقط (بدون أي تعديل تلقائي) للسجلات القديمة اللي اسمها رقم بدل اسم المحل.
// كل صف فيه رابط يفتح السجل عشان المسؤول يصحّح الاسم بنفسه.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileSearch } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { fetchDeals, fetchRenewals } from "@/lib/supabase/db";
import { isSupportSalesMerged } from "@/lib/sales-merge";
import { isUrgentAdmin } from "@/lib/urgent-followup";
import { dealHrefFor, hasNameLetters, nameRequired } from "@/lib/deal-rules";
import { formatDate, formatPhone } from "@/lib/utils/format";
import { Skeleton } from "@/components/ui/skeleton";
import type { Deal, Renewal } from "@/types";

interface Row {
  key: string;
  section: string;
  name: string;
  phone?: string;
  state: string;
  open: boolean;
  owner: string;
  created: string;
  href: string;
}

export default function DataReviewPage() {
  const { user, activeOrgId } = useAuth();
  const admin = isUrgentAdmin(user);
  const [deals, setDeals] = useState<Deal[] | null>(null);
  const [renewals, setRenewals] = useState<Renewal[] | null>(null);
  const [openOnly, setOpenOnly] = useState(true);
  const [owner, setOwner] = useState<string>("");

  useEffect(() => {
    let alive = true;
    Promise.all([fetchDeals(), fetchRenewals()])
      .then(([d, r]) => { if (alive) { setDeals(d); setRenewals(r); } })
      .catch(console.error);
    return () => { alive = false; };
  }, [activeOrgId]);

  const rows = useMemo<Row[]>(() => {
    if (!deals || !renewals) return [];
    const merged = isSupportSalesMerged(activeOrgId);
    const out: Row[] = [];
    for (const d of deals) {
      if (hasNameLetters(d.client_name)) continue;
      out.push({
        key: `d-${d.id}`, section: d.sales_type === "support" ? "مبيعات الدعم" : "مبيعات المكتب",
        name: d.client_name, phone: d.client_phone, state: d.stage, open: nameRequired(d.stage),
        owner: d.assigned_rep_name?.trim() || "بدون موظف", created: d.created_at, href: dealHrefFor(d, merged),
      });
    }
    for (const r of renewals) {
      if (hasNameLetters(r.customer_name)) continue;
      out.push({
        key: `r-${r.id}`, section: "التجديدات", name: r.customer_name, phone: r.customer_phone, state: r.status,
        open: r.status !== "مكتمل" && r.status !== "ملغي بسبب",
        owner: r.assigned_rep?.trim() || "بدون موظف", created: r.created_at,
        href: `/renewals?profile=${encodeURIComponent(r.customer_phone || r.customer_name)}`,
      });
    }
    return out.sort((a, b) => b.created.localeCompare(a.created));
  }, [deals, renewals, activeOrgId]);

  const owners = useMemo(() => [...new Set(rows.map((r) => r.owner))].sort((a, b) => a.localeCompare(b, "ar")), [rows]);
  const visible = rows.filter((r) => (!openOnly || r.open) && (!owner || r.owner === owner));

  if (user && !admin) {
    return <div className="rounded-[14px] border border-border p-8 text-center text-sm text-muted-foreground">هذه الصفحة للمدير فقط</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-amber-500/15 text-amber-400">
          <FileSearch className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-foreground">مراجعة البيانات — أسماء أرقام</h1>
          <p className="text-xs text-muted-foreground">سجلات اسم العميل فيها رقم بدل اسم المحل. الرقم مقبول قبل «تفاوض» وللاستهداف الخاطئ، فالافتراضي يعرض اللي تحتاج تصحيح. قائمة للمراجعة فقط — ما يتعدّل شيء تلقائياً.</p>
        </div>
      </div>

      {!deals || !renewals ? (
        <Skeleton className="h-60 w-full rounded-2xl" />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
              اللي تحتاج تصحيح فقط (صفقات من «تفاوض» وما بعدها + تجديدات مفتوحة)
            </label>
            <select value={owner} onChange={(e) => setOwner(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2">
              <option value="">كل الموظفين</option>
              {owners.map((o) => <option key={o} value={o}>{o} ({rows.filter((r) => r.owner === o && (!openOnly || r.open)).length})</option>)}
            </select>
            <span className="text-muted-foreground">العدد: <b className="text-foreground">{visible.length}</b> من {rows.length}</span>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-[14px] border border-border p-8 text-center text-sm text-muted-foreground">ما فيه سجلات اسمها رقم 👌</div>
          ) : (
            <div className="overflow-x-auto rounded-[14px] border border-border">
              <table className="w-full text-xs">
                <thead className="bg-muted/30 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-right font-medium">الاسم الحالي</th>
                    <th className="px-3 py-2 text-right font-medium">الجوال</th>
                    <th className="px-3 py-2 text-right font-medium">القسم</th>
                    <th className="px-3 py-2 text-right font-medium">الحالة</th>
                    <th className="px-3 py-2 text-right font-medium">المسؤول</th>
                    <th className="px-3 py-2 text-right font-medium">تاريخ الإضافة</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {visible.slice(0, 500).map((r) => (
                    <tr key={r.key} className="border-t border-border">
                      <td className="px-3 py-2 font-mono" dir="ltr">{r.name}</td>
                      <td className="px-3 py-2 font-mono" dir="ltr">{r.phone ? formatPhone(r.phone) : "—"}</td>
                      <td className="px-3 py-2">{r.section}</td>
                      <td className="px-3 py-2">{r.state}</td>
                      <td className="px-3 py-2">{r.owner}</td>
                      <td className="px-3 py-2">{formatDate(r.created)}</td>
                      <td className="px-3 py-2"><Link href={r.href} className="font-bold text-cyan hover:underline">فتح</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
