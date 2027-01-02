"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HR_BATCH_DEFAULT, HR_BATCH_MAX, HR_GROUPS, HR_GROUP_LABEL, type HrGroup } from "@/lib/hr-copy";

interface Preview { counts: Record<HrGroup, number>; batch: number; reps: string[] }
interface Result { copied: number; category: string; remaining: number }

/** نسخ دفعة من عملاء قائمة الطلبات إلى مبيعات نحجز لاستهدافهم بنظام HR — للمدير فقط. */
export function CopyToNahjezDialog({ onClose, onCopied }: { onClose: () => void; onCopied: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [group, setGroup] = useState<HrGroup>("customers");
  const [size, setSize] = useState(String(HR_BATCH_DEFAULT));
  const [rep, setRep] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/deals/copy-to-nahjez");
        const json = await res.json().catch(() => ({}));
        if (!alive) return;
        if (res.ok) setPreview(json);
        else setError(json.error || "تعذّر تحميل العملاء");
      } catch {
        if (alive) setError("تعذّر الاتصال — حاول مرة ثانية");
      }
    })();
    return () => { alive = false; };
  }, []);

  const n = Number(size);
  const validSize = Number.isInteger(n) && n >= 1 && n <= HR_BATCH_MAX;
  const willCopy = preview && validSize ? Math.min(n, preview.counts[group]) : 0;

  async function copy() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/deals/copy-to-nahjez", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ group, size: n, rep: rep || null }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error || "تعذّر نسخ العملاء"); return; }
      setResult(json);
      onCopied();
    } catch {
      setError("انقطع الاتصال — تأكد من مبيعات نحجز قبل إعادة المحاولة");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="pr-8">
          <DialogTitle>{result ? "تم النسخ إلى نحجز" : "نسخ دفعة من قائمة الطلبات — نظام HR"}</DialogTitle>
          <DialogDescription>
            {result
              ? `انضاف ${result.copied} عميل جديد في مبيعات نحجز بتصنيف «${result.category}» — تلقاهم من فلتر «نظام HR». باقي ${result.remaining} في نفس الفئة.`
              : "تنفتح لهم مبيعات جديدة في نحجز بمرحلة «عميل جديد». قائمة الطلبات تبقى كما هي، ومن رقمه موجود في نحجز لا يتكرر."}
          </DialogDescription>
        </DialogHeader>

        {!result && preview && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="فئة العملاء">
              {HR_GROUPS.map((g) => (
                <Button key={g} variant={group === g ? "default" : "outline"} aria-pressed={group === g} disabled={saving}
                  onClick={() => setGroup(g)} className="h-auto flex-col gap-0.5 py-2">
                  <span>{HR_GROUP_LABEL[g]}</span>
                  <span className="text-xs opacity-80">{preview.counts[g]} متاح</span>
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span>حجم الدفعة</span>
                <Input type="number" min={1} max={HR_BATCH_MAX} value={size} disabled={saving} onChange={(e) => setSize(e.target.value)} />
              </label>
              <label className="space-y-1 text-sm">
                <span>الموظف في نحجز</span>
                <select value={rep} disabled={saving} onChange={(e) => setRep(e.target.value)}
                  className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm">
                  <option value="">بدون توكيل</option>
                  {preview.reps.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
            </div>
            {!validSize && <p className="text-sm text-destructive">حجم الدفعة من 1 إلى {HR_BATCH_MAX}</p>}
          </div>
        )}
        {!result && !preview && !error && <p className="text-sm text-muted-foreground">جاري حساب العملاء المتاحين...</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>{result ? "إغلاق" : "إلغاء"}</Button>
          {!result && (
            <Button onClick={copy} disabled={!willCopy || saving}>
              {saving ? "جاري النسخ..." : preview ? `نسخ ${willCopy} عميل (دفعة ${preview.batch})` : "نسخ"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
