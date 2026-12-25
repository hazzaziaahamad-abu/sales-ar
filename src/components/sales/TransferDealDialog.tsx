"use client";

import { useState } from "react";
import Link from "next/link";
import type { Deal } from "@/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SALES_TYPES, SALES_TYPE_LABEL, salesPagePath, toSalesType, type SalesType } from "@/lib/sales-types";

interface Props {
  deal: Deal;
  onClose: () => void;
  onTransferred: (deal: Deal) => void;
}

/** نقل المبيعة بالكامل لقسم مبيعات آخر — يظهر للمدير فقط (والسيرفر يتحقق من الصلاحية). */
export function TransferDealDialog({ deal, onClose, onTransferred }: Props) {
  const from = toSalesType(deal.sales_type);
  const [to, setTo] = useState<SalesType | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [moved, setMoved] = useState<Deal | null>(null);

  async function transfer() {
    if (!to) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/deals/${deal.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error || "تعذّر نقل المبيعة"); return; }
      setMoved(json.deal);
      onTransferred(json.deal);
    } catch {
      setError("تعذّر الاتصال — حاول مرة ثانية");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="pr-8">
          <DialogTitle>{moved ? "تم نقل المبيعة" : "نقل المبيعة لقسم آخر"}</DialogTitle>
          <DialogDescription>
            {moved
              ? `«${moved.client_name}» صارت في ${SALES_TYPE_LABEL[toSalesType(moved.sales_type)]} بالكود ${moved.client_code}.`
              : `«${deal.client_name}» في ${SALES_TYPE_LABEL[from]} الآن. تنتقل بكل بياناتها وملاحظاتها وتأخذ كود القسم الجديد، ويبقى الموظف الموكل له كما هو.`}
          </DialogDescription>
        </DialogHeader>
        {!moved && (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="القسم الجديد">
            {SALES_TYPES.filter((t) => t !== from).map((t) => (
              <Button key={t} variant={to === t ? "default" : "outline"} aria-pressed={to === t} disabled={saving} onClick={() => setTo(t)}>
                {SALES_TYPE_LABEL[t]}
              </Button>
            ))}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>{moved ? "إغلاق" : "إلغاء"}</Button>
          {moved ? (
            <Link
              href={`${salesPagePath(moved.sales_type, moved.org_id)}?deal=${moved.id}`}
              className="inline-flex items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
            >
              فتح المبيعة في قسمها
            </Link>
          ) : (
            <Button onClick={transfer} disabled={!to || saving}>{saving ? "جاري النقل..." : "نقل المبيعة"}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
