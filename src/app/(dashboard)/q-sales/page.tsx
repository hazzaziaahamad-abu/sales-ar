"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, MessageCircle } from "lucide-react";
import { SalesSection } from "@/components/sales/SalesSection";
import { WhatsAppPanel } from "@/components/whatsapp/whatsapp-panel";
import { useAuth } from "@/lib/auth-context";
import { isSupportSalesMerged } from "@/lib/sales-merge";

export default function QSalesPage() {
  const { activeOrgId } = useAuth();
  const merged = isSupportSalesMerged(activeOrgId);
  const router = useRouter();
  const params = useSearchParams();
  // اللوحة تتصل بالبوابة عند فتحها فقط — البوابة لها حد للطلبات
  const [waOpen, setWaOpen] = useState(false);

  // «مبيعات Q» لقائمة الطلبات فقط — في نحجز نحوّل للمبيعات الموحدة
  useEffect(() => {
    if (!merged) return;
    const qs = params.toString();
    router.replace(`/sales${qs ? `?${qs}` : ""}`);
  }, [merged, router, params]);

  if (merged) return null;
  return (
    <div className="space-y-4">
      <div className="rounded-[14px] border border-emerald-500/25 bg-emerald-500/[0.06]">
        <button
          type="button"
          onClick={() => setWaOpen((o) => !o)}
          aria-expanded={waOpen}
          className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-bold text-emerald-500"
        >
          <MessageCircle className="h-4 w-4" />
          واتساب مبيعات Q
          <span className="text-xs font-normal text-muted-foreground">رقم خاص بالفريق</span>
          <ChevronDown className={`mr-auto h-4 w-4 transition-transform ${waOpen ? "rotate-180" : ""}`} />
        </button>
        {waOpen && <div className="border-t border-emerald-500/20 p-4"><WhatsAppPanel channel="q" /></div>}
      </div>
      <SalesSection salesType="q" />
    </div>
  );
}
