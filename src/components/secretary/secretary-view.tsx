"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import {
  BrainCircuit, Sun, Flame, Snowflake, ShieldAlert, CalendarCheck,
  Target, CheckSquare, Sparkles, TrendingUp, TrendingDown, Clock,
  AlertTriangle, ChevronDown, ChevronUp, RefreshCw, Loader2,
  Users, Banknote, BarChart3, Phone, ArrowLeft, ArrowRight,
  MessageCircle, Bell, ExternalLink, Zap, CloudSun, Thermometer,
  Headphones, UserX, Timer, Share2, LogIn, Smartphone, Monitor, Activity,
  Copy, Image, Eye, MessagesSquare, X as XIcon,
} from "lucide-react";
import { fetchDeals, fetchRenewals, fetchEmployees, fetchRecentFollowUpNotes, upsertSalesGuideSetting, fetchSalesGuideSettings, fetchTickets, fetchUserLoginLogs, fetchActivityLogs, type UserLoginLog } from "@/lib/supabase/db";
import { OfferVisitsPanel } from "@/components/OfferVisitsPanel";
import { ManagementChat } from "@/components/ManagementChat";
import { ClientProfilePanel } from "@/components/client-profile-panel";
import { YesterdaySummary } from "@/components/secretary/yesterday-summary";
import { RenewalsReport } from "@/components/secretary/renewals-report";
import type { ActivityLog } from "@/types";
import { useAuth } from "@/lib/auth-context";
import { isSupportSalesMerged } from "@/lib/sales-merge";
import { formatMoneyFull, todayLocal, dateToLocal, saudiDateStr } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Deal, Renewal, Employee, Ticket } from "@/types";
import { SALES_TYPE_LABEL, toSalesType, type SalesType } from "@/lib/sales-types";

/* ─── Constants ─── */
const GOAL_90DAY = 70000;
const WEEKLY_TARGET = 17500;

const URGENCY_STYLE = { high: "border-red-500/30 bg-red-500/[0.06]", medium: "border-amber-500/30 bg-amber-500/[0.06]", low: "border-blue-500/30 bg-blue-500/[0.06]" } as const;
const URGENCY_TEXT = { high: "text-red-400", medium: "text-amber-400", low: "text-blue-400" } as const;
const URGENCY_LABEL = { high: "عاجل", medium: "متوسط", low: "عادي" } as const;

/* ─── Section Component (outside main to avoid re-mount on state change) ─── */
function Section({ id, title, icon, children, badge, isOpen, onToggle }: {
  id: string; title: string; icon: React.ReactNode; children: React.ReactNode;
  badge?: React.ReactNode; isOpen: boolean; onToggle: (id: string) => void;
}) {
  return (
    <div className="cc-card rounded-xl overflow-hidden">
      <button onClick={() => onToggle(id)} className="w-full flex items-center justify-between p-4 hover:bg-white/[0.02] transition-colors">
        <div className="flex items-center gap-2.5">
          {icon}
          <span className="text-sm font-bold text-foreground">{title}</span>
          {badge}
        </div>
        {isOpen ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>
      {isOpen && <div className="px-4 pb-4 border-t border-border pt-4">{children}</div>}
    </div>
  );
}

/* ─── Helpers ─── */
function daysAgo(dateStr: string) {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24));
}
function getDayName() {
  return new Date().toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "صباح الخير";
  if (h < 17) return "مساء الخير";
  return "مساء النور";
}

function toLocalDateStr(dateStr: string): string {
  return saudiDateStr(new Date(dateStr));
}

function isToday(dateStr: string): boolean {
  return toLocalDateStr(dateStr) === toLocalDateStr(new Date().toISOString());
}

function formatTimeAgo(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  if (diffMins < 1) return "الآن";
  if (diffMins < 60) return `منذ ${diffMins} دقيقة`;
  if (diffHours < 24) return `منذ ${diffHours} ساعة`;
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffDays === 1) return "أمس";
  if (diffDays < 7) return `منذ ${diffDays} أيام`;
  return d.toLocaleDateString("ar-SA-u-ca-gregory", { month: "short", day: "numeric" });
}

function isYesterday(dateStr: string): boolean {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  return toLocalDateStr(dateStr) === toLocalDateStr(yesterday.toISOString());
}

function isThisWeek(dateStr: string): boolean {
  const now = new Date();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay());
  startOfWeek.setHours(0, 0, 0, 0);
  return new Date(dateStr) >= startOfWeek;
}

function isThisMonth(dateStr: string): boolean {
  const now = new Date();
  const d = new Date(dateStr);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

function matchPeriod(dateStr: string, period: "today" | "yesterday" | "week" | "month"): boolean {
  if (period === "today") return isToday(dateStr);
  if (period === "yesterday") return isYesterday(dateStr);
  if (period === "week") return isThisWeek(dateStr);
  return isThisMonth(dateStr);
}

function formatDateGroupSec(dateStr: string): string {
  if (isToday(dateStr)) return "اليوم";
  if (isYesterday(dateStr)) return "أمس";
  const d = new Date(dateStr);
  return d.toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", month: "short", day: "numeric" });
}

/* ─── Deal Temperature Scoring ─── */
const STAGE_WEIGHTS: Record<string, number> = {
  "انتظار الدفع": 90,
  "تجهيز": 78,
  "تفاوض": 72,
  "تم إرسال العرض": 62,
  "تجريبي": 58,
  "عميل جديد": 52,
  "قيد التواصل": 42,
  "اعادة الاتصال في وقت اخر": 25,
  "تاجيل": 20,
  "كنسل التجربة": 10,
  "غير متجاوب": 8,
  "غير مهتم": 5,
  "استهداف خاطئ": 5,
};

const NEXT_STEP_HINT: Record<string, string> = {
  "قيد التواصل": "متابعة المحادثة وتحديد الاحتياج",
  "عميل جديد": "تأهيل الحاجة وتحديد الخطة المناسبة",
  "تم إرسال العرض": "متابعة رد العميل على العرض",
  "تفاوض": "إغلاق السعر أو تعديل العرض",
  "انتظار الدفع": "متابعة التحويل وإرسال التذكير",
  "تجهيز": "تسليم الخدمة وتأكيد التشغيل",
  "تجريبي": "متابعة تجربة العميل خلال 48 ساعة",
  "تاجيل": "إعادة جدولة الاتصال حسب الموعد",
  "اعادة الاتصال في وقت اخر": "تحديد موعد محدد للاتصال",
};

// أصغر خطوة تالية لكل مرحلة — مبدأ «تقليل طاقة التنشيط»: خطوة صغيرة تبدأ فوراً.
const MICRO_STEP: Record<string, string> = {
  "انتظار الدفع": "أرسل رابط الدفع + رسالة تأكيد الآن",
  "تفاوض": "ابعث رسالة واحدة تحسم السعر",
  "تم إرسال العرض": "اسأله: وش رأيك بالعرض؟",
  "تجهيز": "أكّد موعد التسليم برسالة",
  "تجريبي": "اتصال دقيقتين تتابع التجربة",
  "قيد التواصل": "حدّد احتياجه بسؤال واحد",
  "عميل جديد": "اقترح له الخطة الأنسب برسالة",
  "اعادة الاتصال في وقت اخر": "حدّد موعد اتصال دقيق الآن",
  "تاجيل": "أعد الجدولة بتاريخ محدد",
};
function microStep(stage: string): string {
  return MICRO_STEP[stage] || "ابعث رسالة متابعة قصيرة";
}

type DealTier = "hot" | "warm" | "cold" | "stale";

interface DealIntel {
  score: number;
  tier: DealTier;
  lastActivityDate: string;
  daysSinceActivity: number;
  nextStep: string;
  hasNoNextStep: boolean;
  needsAttention: boolean;
  attentionReason?: string;
}

function computeDealIntel(d: Deal, lastNoteDate?: string): DealIntel {
  const stageWeight = STAGE_WEIGHTS[d.stage] ?? 20;
  let score = stageWeight;

  // Value weight (max +20)
  if (d.deal_value >= 30000) score += 20;
  else if (d.deal_value >= 10000) score += 15;
  else if (d.deal_value >= 5000) score += 10;
  else if (d.deal_value >= 1000) score += 5;

  // Recency
  const lastActivity = lastNoteDate || d.last_contact || d.updated_at || d.created_at;
  const daysSinceActivity = daysAgo(lastActivity);
  if (daysSinceActivity <= 2) score += 15;
  else if (daysSinceActivity <= 5) score += 8;
  else if (daysSinceActivity <= 10) score += 0;
  else if (daysSinceActivity <= 20) score -= 15;
  else score -= 30;

  // Staleness penalty (cycle days)
  if (d.cycle_days > 30) score -= 20;
  else if (d.cycle_days > 14) score -= 10;

  // Determine tier
  let tier: DealTier;
  if (d.stage === "انتظار الدفع" || score >= 90) tier = "hot";
  else if (score >= 60) tier = "warm";
  else if (daysSinceActivity > 14 || d.cycle_days > 21) tier = "stale";
  else tier = "cold";

  const nextStep = NEXT_STEP_HINT[d.stage] || "تحديد الخطوة القادمة";
  const hasNoNextStep = !d.notes || d.notes.trim().length < 5;

  // Needs owner attention?
  let needsAttention = false;
  let attentionReason: string | undefined;
  if (d.stage === "انتظار الدفع" && daysSinceActivity >= 3) {
    needsAttention = true;
    attentionReason = `بانتظار الدفع منذ ${daysSinceActivity} أيام`;
  } else if (d.deal_value >= 10000 && daysSinceActivity >= 5 && tier !== "hot") {
    needsAttention = true;
    attentionReason = `قيمة عالية بلا تفاعل ${daysSinceActivity} يوم`;
  } else if (tier === "warm" && daysSinceActivity >= 7) {
    needsAttention = true;
    attentionReason = `صفقة دافئة تُنسى — ${daysSinceActivity} يوم بلا تواصل`;
  }

  return { score, tier, lastActivityDate: lastActivity, daysSinceActivity, nextStep, hasNoNextStep, needsAttention, attentionReason };
}

function sanitizePhone(phone?: string): string {
  if (!phone) return "";
  let p = phone.replace(/[^\d+]/g, "");
  if (p.startsWith("00")) p = "+" + p.slice(2);
  if (p.startsWith("05") || p.startsWith("5")) p = "+966" + p.replace(/^0/, "");
  return p;
}

function whatsappLink(phone: string, msg: string): string {
  const p = sanitizePhone(phone).replace(/^\+/, "");
  return `https://wa.me/${p}?text=${encodeURIComponent(msg)}`;
}

function whatsappMessageForStage(stage: string, clientName: string): string {
  switch (stage) {
    case "انتظار الدفع":
      return `مرحبًا ${clientName}، نود التأكد من استلامكم لتفاصيل الدفع. هل هناك ما يمكننا مساعدتكم به لإتمام العملية؟`;
    case "تفاوض":
      return `مرحبًا ${clientName}، نتابع معكم بخصوص عرضنا. هل لديكم أي استفسارات حتى نصل لاتفاق يناسبكم؟`;
    case "تم إرسال العرض":
      return `مرحبًا ${clientName}، تأكيد وصول العرض — هل اطلعتم عليه ولديكم ملاحظات؟`;
    default:
      return `مرحبًا ${clientName}، نتابع معكم بخصوص طلبكم مع RESTAVO. كيف يمكننا خدمتكم؟`;
  }
}

/* ─── Share helpers ─── */
const VARIANT_LABEL: Record<"hot" | "warm" | "cold" | "attention", string> = {
  hot: "🔥 ساخنة",
  warm: "🌤 دافئة",
  cold: "❄️ باردة",
  attention: "⚡ تحتاج تدخل",
};

function buildDealShareText(d: Deal, intel: DealIntel, variant: "hot" | "warm" | "cold" | "attention"): string {
  const lines: string[] = [];
  lines.push(`📌 صفقة ${VARIANT_LABEL[variant]}`);
  lines.push(`العميل: ${d.client_name}`);
  if (d.client_phone) lines.push(`الجوال: ${d.client_phone}`);
  lines.push(`المرحلة: ${d.stage}`);
  lines.push(`القيمة: ${formatMoneyFull(d.deal_value)}`);
  if (d.assigned_rep_name) lines.push(`المسؤول: ${d.assigned_rep_name}`);
  lines.push(`الدرجة: ${intel.score}`);
  const lastActivityLabel = intel.daysSinceActivity === 0
    ? "اليوم"
    : intel.daysSinceActivity === 1
    ? "أمس"
    : `قبل ${intel.daysSinceActivity} يوم`;
  lines.push(`آخر تفاعل: ${lastActivityLabel}`);
  lines.push(`عمر الصفقة: ${d.cycle_days} يوم`);
  lines.push(`الخطوة القادمة: ${intel.nextStep}`);
  if (variant === "attention" && intel.attentionReason) lines.push(`⚠ ${intel.attentionReason}`);
  return lines.join("\n");
}

function buildDealsCategoryShareText(
  items: { deal: Deal; intel: DealIntel }[],
  variant: "hot" | "warm" | "cold",
  categoryTitle: string,
): string {
  const today = new Date().toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const totalValue = items.reduce((s, { deal }) => s + deal.deal_value, 0);
  const header = [
    `📊 ${categoryTitle} — ${VARIANT_LABEL[variant]}`,
    today,
    `العدد: ${items.length} صفقة — إجمالي القيمة: ${formatMoneyFull(totalValue)}`,
    "",
  ].join("\n");
  const body = items
    .map(({ deal: d, intel }, i) => {
      const last = intel.daysSinceActivity === 0 ? "اليوم" : intel.daysSinceActivity === 1 ? "أمس" : `قبل ${intel.daysSinceActivity}ي`;
      const rep = d.assigned_rep_name ? ` — ${d.assigned_rep_name}` : "";
      return `${i + 1}. ${d.client_name}${rep}\n   ${d.stage} • ${formatMoneyFull(d.deal_value)} • درجة ${intel.score} • آخر تفاعل ${last}\n   ↪ ${intel.nextStep}`;
    })
    .join("\n\n");
  return header + body;
}

async function shareText(title: string, text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title, text });
      return;
    } catch {
      // fall through to clipboard
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    alert("تم نسخ التفاصيل! يمكنك لصقها في واتساب أو أي تطبيق.");
  } catch {
    alert("تعذرت المشاركة — يرجى المحاولة يدويًا.");
  }
}

function copyText(text: string) {
  navigator.clipboard.writeText(text);
}

function shareWhatsApp(text: string) {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
}

async function shareAsImage(ref: React.RefObject<HTMLElement | null>) {
  if (!ref.current) return;
  try {
    const { toPng } = await import("html-to-image");
    const dataUrl = await toPng(ref.current, {
      backgroundColor: "#0c0e14",
      pixelRatio: 2,
      style: { padding: "16px", borderRadius: "16px" },
    });
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const file = new File([blob], "deals-report.png", { type: "image/png" });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title: "تقرير الصفقات", files: [file] });
    } else {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      alert("تم نسخ الصورة!");
    }
  } catch { /* ignore */ }
}

function ShareActions({ text, color, sectionRef }: { text: string; color: string; sectionRef: React.RefObject<HTMLElement | null> }) {
  const [copied, setCopied] = useState(false);
  const colors: Record<string, string> = {
    orange: "bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border-orange-500/20",
    amber: "bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-400/20",
    blue: "bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border-blue-500/20",
  };
  const cls = colors[color] || colors.orange;
  return (
    <div className="flex items-center gap-1">
      <button onClick={() => shareWhatsApp(text)} className={`flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md border transition-colors ${cls}`} title="واتساب">
        <Share2 className="w-3 h-3" />
      </button>
      <button
        onClick={() => { copyText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
        className={`flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md border transition-colors ${cls}`}
        title="نسخ"
      >
        <Copy className="w-3 h-3" />
        {copied && <span className="text-[10px]">✓</span>}
      </button>
      <button onClick={() => shareAsImage(sectionRef)} className={`flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md border transition-colors ${cls}`} title="صورة">
        <Image className="w-3 h-3" />
      </button>
    </div>
  );
}

/* ─── DealRow: compact deal card with quick actions ─── */
const VARIANT_STYLES: Record<"hot" | "warm" | "cold" | "attention", { border: string; bg: string; text: string; valueText: string }> = {
  hot: { border: "border-orange-500/25", bg: "bg-orange-500/[0.06]", text: "text-orange-300", valueText: "text-orange-400" },
  warm: { border: "border-amber-400/25", bg: "bg-amber-500/[0.05]", text: "text-amber-200", valueText: "text-amber-300" },
  cold: { border: "border-blue-500/20", bg: "bg-blue-500/[0.05]", text: "text-blue-300", valueText: "text-blue-400" },
  attention: { border: "border-red-500/30", bg: "bg-red-500/[0.06]", text: "text-red-300", valueText: "text-red-400" },
};

function DealRow({
  deal: d,
  intel,
  variant,
  onRemind,
}: {
  deal: Deal;
  intel: DealIntel;
  variant: "hot" | "warm" | "cold" | "attention";
  onRemind: (d: Deal) => void;
}) {
  const s = VARIANT_STYLES[variant];
  const phone = sanitizePhone(d.client_phone);
  const lastActivityLabel = intel.daysSinceActivity === 0
    ? "اليوم"
    : intel.daysSinceActivity === 1
    ? "أمس"
    : `قبل ${intel.daysSinceActivity} يوم`;

  const staleColor = intel.daysSinceActivity > 14 ? "text-red-400" : intel.daysSinceActivity > 7 ? "text-amber-400" : "text-muted-foreground";

  return (
    <div className={`rounded-lg ${s.bg} border ${s.border} px-3 py-2.5`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs font-bold text-foreground truncate">{d.client_name}</p>
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-white/[0.05] text-muted-foreground">{d.stage}</span>
            {variant === "attention" && intel.attentionReason && (
              <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-300">{intel.attentionReason}</span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className="text-[12px] text-muted-foreground">{d.assigned_rep_name || "بلا مسؤول"}</span>
            <span className="text-[12px] text-muted-foreground">•</span>
            <span className={`text-[12px] ${staleColor} flex items-center gap-0.5`}>
              <Clock className="w-2.5 h-2.5" /> آخر تفاعل {lastActivityLabel}
            </span>
            <span className="text-[12px] text-muted-foreground">•</span>
            <span className="text-[12px] text-muted-foreground">{d.cycle_days} يوم بالأنبوب</span>
          </div>
          <p className="text-[12px] text-muted-foreground mt-1">
            <span className="text-cyan-400/80">الخطوة القادمة:</span> {intel.nextStep}
            {intel.hasNoNextStep && <span className="ml-1 text-red-400/90">⚠ بدون ملاحظة</span>}
          </p>
        </div>
        <div className="text-left shrink-0">
          <p className={`text-sm font-bold ${s.valueText}`}>{formatMoneyFull(d.deal_value)}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">درجة {intel.score}</p>
        </div>
      </div>

      {/* Quick action buttons */}
      <div className="flex items-center gap-1 mt-2 pt-2 border-t border-white/[0.04]">
        {phone ? (
          <a
            href={`tel:${phone}`}
            className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 transition-colors"
            title="اتصل"
          >
            <Phone className="w-3 h-3" /> اتصل
          </a>
        ) : (
          <span className="text-[12px] px-2 py-1 rounded-md bg-white/[0.03] text-muted-foreground/60 border border-white/[0.04]">بلا رقم</span>
        )}
        {phone && (
          <a
            href={whatsappLink(phone, whatsappMessageForStage(d.stage, d.client_name))}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-green-500/10 hover:bg-green-500/20 text-green-400 border border-green-500/20 transition-colors"
            title="واتساب"
          >
            <MessageCircle className="w-3 h-3" /> واتساب
          </a>
        )}
        <button
          onClick={() => onRemind(d)}
          className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 border border-indigo-500/20 transition-colors"
          title="أضف مهمة متابعة غداً"
        >
          <Bell className="w-3 h-3" /> ذكّرني
        </button>
        <button
          onClick={() => shareText(`صفقة ${d.client_name}`, buildDealShareText(d, intel, variant))}
          className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/20 transition-colors"
          title="مشاركة الصفقة"
        >
          <Share2 className="w-3 h-3" /> مشاركة
        </button>
        <Link
          href="/sales"
          className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-muted-foreground border border-white/[0.06] transition-colors mr-auto"
          title="افتح في المبيعات"
        >
          <ExternalLink className="w-3 h-3" /> فتح
        </Link>
      </div>
    </div>
  );
}

/* ─── PerformerCard: top/bottom per department ─── */
const ACCENT_STYLES: Record<string, { border: string; bg: string; text: string }> = {
  emerald: { border: "border-emerald-500/20", bg: "bg-emerald-500/[0.05]", text: "text-emerald-400" },
  orange: { border: "border-orange-500/20", bg: "bg-orange-500/[0.05]", text: "text-orange-400" },
  violet: { border: "border-violet-500/20", bg: "bg-violet-500/[0.05]", text: "text-violet-400" },
  rose: { border: "border-rose-500/20", bg: "bg-rose-500/[0.05]", text: "text-rose-400" },
  sky: { border: "border-sky-500/20", bg: "bg-sky-500/[0.05]", text: "text-sky-400" },
};

function PerformerCard({
  title,
  accent,
  unit,
  data,
}: {
  title: string;
  accent: "emerald" | "orange" | "violet" | "rose" | "sky";
  unit: string;
  data: { top?: { name: string; value: number; subValue?: string }; bottom?: { name: string; value: number; subValue?: string }; total: number };
}) {
  const s = ACCENT_STYLES[accent];
  return (
    <div className={`rounded-xl ${s.bg} border ${s.border} p-3`}>
      <div className="flex items-center justify-between mb-2">
        <p className={`text-[13px] font-bold ${s.text}`}>{title}</p>
        <span className="text-[11px] text-muted-foreground">{data.total} موظف</span>
      </div>
      {!data.top && !data.bottom ? (
        <p className="text-[12px] text-muted-foreground py-2 text-center">لا توجد بيانات</p>
      ) : (
        <div className="space-y-1.5">
          {data.top && (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-emerald-500/[0.08] border border-emerald-500/15">
              <div className="min-w-0 flex-1">
                <p className="text-[12px] text-emerald-400 flex items-center gap-1">🏆 الأفضل</p>
                <p className="text-[13px] font-bold text-foreground truncate">{data.top.name}</p>
              </div>
              <div className="text-left shrink-0">
                <p className={`text-sm font-bold ${s.text}`}>{data.top.value}</p>
                <p className="text-[11px] text-muted-foreground">{data.top.subValue || unit}</p>
              </div>
            </div>
          )}
          {data.bottom && data.bottom.name !== data.top?.name && (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-red-500/[0.06] border border-red-500/15">
              <div className="min-w-0 flex-1">
                <p className="text-[12px] text-red-400 flex items-center gap-1">📉 الأقل</p>
                <p className="text-[13px] font-bold text-foreground truncate">{data.bottom.name}</p>
              </div>
              <div className="text-left shrink-0">
                <p className="text-sm font-bold text-red-400">{data.bottom.value}</p>
                <p className="text-[11px] text-muted-foreground">{data.bottom.subValue || unit}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Types ─── */
interface Priority {
  icon: string;
  title: string;
  detail: string;
  urgency: "high" | "medium" | "low";
  section: string;
}

interface TaskItem {
  id: string;
  text: string;
  done: boolean;
}

interface MeetingItem {
  id: string;
  title: string;
  time: string;
  attendees: string;
  done: boolean;
}

interface QuickTask {
  id: string;
  text: string;
  done: boolean;
}

/* ─── بوصلة اليوم: نظام إنتاجية موجّه للنتائج (مستوحى من مبادئ التعلّم/الإنتاجية) ─── */
// الإجراء موجّه للموظف المسؤول (لا للعميل): المؤسس يتابع ويكلّف، والموظف ينفّذ.
function RepAction({ repName, phoneMap, message }: { repName?: string; phoneMap: Map<string, string>; message: string }) {
  const name = (repName || "").trim();
  if (!name) return <span className="text-[11px] text-muted-foreground/50 px-2 py-1 shrink-0">بلا مسؤول</span>;
  const phone = sanitizePhone(phoneMap.get(name.toLowerCase()) || "");
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <span className="text-[11px] font-semibold text-muted-foreground max-w-[64px] truncate">{name}</span>
      {phone ? (
        <>
          <a href={`tel:${phone}`} title={`اتصل بـ${name}`} className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20">
            <Phone className="w-3.5 h-3.5" />
          </a>
          <a href={whatsappLink(phone, message)} target="_blank" rel="noreferrer" title={`واتساب ${name}`} className="flex h-7 w-7 items-center justify-center rounded-md bg-green-500/10 text-green-400 border border-green-500/20 hover:bg-green-500/20">
            <MessageCircle className="w-3.5 h-3.5" />
          </a>
        </>
      ) : (
        <span className="text-[10px] text-muted-foreground/50">لا رقم</span>
      )}
    </div>
  );
}

function SourceBadge({ deal: d }: { deal: Deal }) {
  const { activeOrgId } = useAuth();
  const merged = isSupportSalesMerged(activeOrgId);
  const type = toSalesType(d.sales_type);
  const color = merged || type === "office" ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
    : type === "q" ? "bg-violet-500/10 text-violet-300 border-violet-500/20"
    : "bg-orange-500/10 text-orange-300 border-orange-500/20";
  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded-full border shrink-0 ${color}`}>
      {merged ? "المبيعات" : SALES_TYPE_LABEL[type]}
    </span>
  );
}

// ترتيب وألوان بوكسات الحالات (آخر ٧ أيام)
const STAGE_ORDER = ["انتظار الدفع", "تفاوض", "تم إرسال العرض", "تجهيز", "تجريبي", "قيد التواصل", "عميل جديد", "اعادة الاتصال في وقت اخر", "تاجيل"];
const STAGE_UI: Record<string, { icon: string; text: string; border: string }> = {
  "انتظار الدفع": { icon: "💳", text: "text-amber-400", border: "border-amber-500/25 hover:border-amber-500/50" },
  "تفاوض": { icon: "🤝", text: "text-violet-400", border: "border-violet-500/25 hover:border-violet-500/50" },
  "تم إرسال العرض": { icon: "📤", text: "text-fuchsia-400", border: "border-fuchsia-500/25 hover:border-fuchsia-500/50" },
  "تجهيز": { icon: "⚙️", text: "text-cyan-400", border: "border-cyan-500/25 hover:border-cyan-500/50" },
  "تجريبي": { icon: "🧪", text: "text-blue-400", border: "border-blue-500/25 hover:border-blue-500/50" },
  "قيد التواصل": { icon: "📞", text: "text-sky-400", border: "border-sky-500/25 hover:border-sky-500/50" },
  "عميل جديد": { icon: "🆕", text: "text-teal-400", border: "border-teal-500/25 hover:border-teal-500/50" },
  "اعادة الاتصال في وقت اخر": { icon: "🔁", text: "text-orange-400", border: "border-orange-500/25 hover:border-orange-500/50" },
  "تاجيل": { icon: "⏸️", text: "text-slate-400", border: "border-slate-500/25 hover:border-slate-500/50" },
};

function ChatBtn({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} title="محادثات الإدارة" className="flex h-7 w-7 items-center justify-center rounded-md bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 hover:bg-cyan-500/20 shrink-0">
      <MessagesSquare className="w-3.5 h-3.5" />
    </button>
  );
}

type ChatTarget = { type: "deal" | "renewal" | "client"; id: string; name: string; counterpart?: string };

// بوكسات الحالات مقسّمة حسب الفئة (دعم/تجديدات/مكتب/تذاكر)
type DetailRow = { id: string; name: string; query: string; meta: string; value: number; sourceLabel: string };
type StateGroup = { state: string; icon: string; text: string; border: string; count: number; value: number; items: DetailRow[] };
type CompassCategory = { key: string; label: string; groups: StateGroup[] };
type CompassWindow = "24h" | "7d";
const COMPASS_WINDOW_LABEL: Record<CompassWindow, string> = { "24h": "آخر ٢٤ ساعة", "7d": "آخر ٧ أيام" };

function DailyResultsSystem({
  hotDeals, warmDeals, ownerAttention, quickActionDeals, renewalActions, categories, repPhoneByName, todayStats, onRemind, onOpenProfile,
}: {
  hotDeals: { deal: Deal; intel: DealIntel }[];
  warmDeals: { deal: Deal; intel: DealIntel }[];
  ownerAttention: { deal: Deal; intel: DealIntel }[];
  quickActionDeals: { deal: Deal; intel: DealIntel }[];
  renewalActions: { r: Renewal; days: number }[];
  categories: Record<CompassWindow, CompassCategory[]>;
  repPhoneByName: Map<string, string>;
  todayStats: { closed: number; revenue: number; renewals: number };
  onRemind: (d: Deal) => void;
  onOpenProfile: (query: string) => void;
}) {
  const [chat, setChat] = useState<ChatTarget | null>(null);
  const [win, setWin] = useState<CompassWindow>("24h");
  const winCategories = categories[win];
  const [activeCat, setActiveCat] = useState(winCategories[0]?.key || "support");
  const [detail, setDetail] = useState<{ title: string; items: DetailRow[] } | null>(null);
  const cat = winCategories.find((c) => c.key === activeCat) || winCategories[0];
  const repMsgForDeal = (d: Deal) =>
    `السلام عليكم ${(d.assigned_rep_name || "").trim()}،\nمتابعة صفقة: ${d.client_name} — ${d.stage} — ${formatMoneyFull(d.deal_value)}\nالمطلوب: ${microStep(d.stage)}\nتكفى تابعها اليوم وحدّثني بالنتيجة.`;
  // نخفي الصفقات المتجاوزة ٣٠ يوماً بلا تفاعل (تركيز).
  const STALE_LIMIT = 30;
  const freshHot = hotDeals.filter(x => x.intel.daysSinceActivity <= STALE_LIMIT);
  const freshWarm = warmDeals.filter(x => x.intel.daysSinceActivity <= STALE_LIMIT);

  // ① الهدف الأوحد: أعلى صفقة بانتظار الدفع، وإلا أقوى صفقة ساخنة.
  const waiting = freshHot.filter(x => x.deal.stage === "انتظار الدفع").sort((a, b) => b.deal.deal_value - a.deal.deal_value);
  const oneTarget = waiting[0] || freshHot[0] || freshWarm[0] || null;

  // ② تحتاج إجراء سريع: مرحلة فعّالة + آخر تفاعل خلال ٣ أيام، الأحدث أولاً.
  const moveForward = quickActionDeals
    .filter(x => x.deal.id !== oneTarget?.deal.id)
    .slice(0, 6);

  // ③ لا تخسرها: أهم صفقتين تحتاجان تدخّلك (بلا المتجاوزة ٣٠ يوماً).
  const dontLose = ownerAttention.filter(x => x.intel.daysSinceActivity <= STALE_LIMIT).slice(0, 2);

  return (
    <div className="rounded-2xl border border-violet-500/25 bg-gradient-to-bl from-violet-500/[0.08] via-transparent to-amber-500/[0.05] p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-500/20 flex items-center justify-center">
          <Target className="w-5 h-5 text-violet-300" />
        </div>
        <div>
          <h3 className="text-sm font-extrabold text-foreground">بوصلة اليوم — نظام النتائج</h3>
          <p className="text-[12px] text-muted-foreground">ابدأ بالنتيجة · صغّر أول خطوة · لا تدع صفقة تُنسى</p>
        </div>
      </div>

      {/* نتيجة اليوم (نتائج فعلية لا مهام) */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { v: String(todayStats.closed), l: "أغلقت اليوم", c: "text-cc-green" },
          { v: formatMoneyFull(todayStats.revenue), l: "حصّلت اليوم", c: "text-amber-400" },
          { v: String(todayStats.renewals), l: "تجديدات اليوم", c: "text-cyan-400" },
        ].map((s, i) => (
          <div key={i} className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-2.5 text-center">
            <p className={`text-lg font-extrabold ${s.c}`}>{s.v}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{s.l}</p>
          </div>
        ))}
      </div>

      {/* الحالات — آخر ٢٤ ساعة / آخر ٧ أيام، مقسّمة حسب الفئة */}
      <div>
        <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
          <p className="text-[12px] font-bold text-muted-foreground">الحالات — {COMPASS_WINDOW_LABEL[win]} · اضغط للتفاصيل</p>
          <div className="flex items-center gap-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] p-0.5">
            {(["24h", "7d"] as const).map((w) => (
              <button
                key={w}
                onClick={() => setWin(w)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${win === w ? "bg-violet-500/20 text-violet-300" : "text-muted-foreground hover:text-foreground"}`}
              >
                {COMPASS_WINDOW_LABEL[w]}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1 flex-wrap mb-2">
          {winCategories.map((c) => {
            const total = c.groups.reduce((s, g) => s + g.count, 0);
            return (
              <button
                key={c.key}
                onClick={() => setActiveCat(c.key)}
                className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold border transition-colors ${activeCat === c.key ? "bg-cyan/15 text-cyan border-cyan/30" : "text-muted-foreground border-transparent hover:text-foreground hover:bg-white/[0.05]"}`}
              >
                {c.label}{total > 0 && <span className="opacity-70"> ({total})</span>}
              </button>
            );
          })}
        </div>
        {cat && cat.groups.length > 0 ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {cat.groups.map((g) => (
              <button key={g.state} onClick={() => setDetail({ title: `${g.icon} ${g.state} — ${COMPASS_WINDOW_LABEL[win]}`, items: g.items })} className={`rounded-xl bg-white/[0.03] border ${g.border} p-2.5 text-center transition-colors`}>
                <div className="flex items-center justify-center gap-1">
                  <span className={`text-xl font-extrabold ${g.text}`}>{g.count}</span>
                  <span className="text-sm">{g.icon}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{g.state}</p>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-muted-foreground text-center py-3">لا يوجد نشاط في {COMPASS_WINDOW_LABEL[win]}</p>
        )}
      </div>

      {/* ① الهدف الأوحد */}
      <div>
        <p className="text-[12px] font-bold text-violet-300 mb-1.5">① هدف اليوم الأوحد</p>
        {oneTarget ? (
          <div className="rounded-xl bg-violet-500/[0.08] border border-violet-500/25 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <button onClick={() => onOpenProfile(oneTarget.deal.client_phone || oneTarget.deal.client_name)} className="text-sm font-bold text-foreground truncate hover:text-cyan-400 hover:underline transition-colors" title="فتح ملخص العميل">{oneTarget.deal.client_name}</button>
                  <SourceBadge deal={oneTarget.deal} />
                </div>
                <p className="text-[12px] text-muted-foreground mt-0.5">{oneTarget.deal.stage} · {oneTarget.deal.assigned_rep_name || "بلا مسؤول"}</p>
              </div>
              <p className="text-base font-extrabold text-amber-400 shrink-0">{formatMoneyFull(oneTarget.deal.deal_value)}</p>
            </div>
            <p className="text-[13px] text-foreground mt-2 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-violet-300 shrink-0" />
              <span><span className="text-violet-300 font-bold">أصغر خطوة الآن:</span> {microStep(oneTarget.deal.stage)}</span>
            </p>
            <div className="flex items-center gap-1.5 mt-2 pt-2 border-t border-white/[0.05]">
              <RepAction repName={oneTarget.deal.assigned_rep_name} phoneMap={repPhoneByName} message={repMsgForDeal(oneTarget.deal)} />
              <ChatBtn onClick={() => setChat({ type: "deal", id: oneTarget.deal.id, name: oneTarget.deal.client_name, counterpart: oneTarget.deal.assigned_rep_name })} />
              <button onClick={() => onRemind(oneTarget.deal)} className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 hover:bg-indigo-500/20 mr-auto" title="ذكّرني غداً">
                <Bell className="w-3 h-3" /> ذكّرني
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[12px] text-muted-foreground py-2 text-center rounded-xl bg-white/[0.02] border border-white/[0.05]">ما فيه صفقة ساخنة الآن — ركّز على إحياء الصفقات الباردة.</p>
        )}
      </div>

      {/* ② حرّك ٣ للأمام */}
      {moveForward.length > 0 && (
        <div>
          <p className="text-[12px] font-bold text-amber-300 mb-1.5">② تحتاج إجراء سريع — آخر ٣ أيام</p>
          <div className="space-y-1.5">
            {moveForward.map(({ deal: d, intel }) => {
              const last = intel.daysSinceActivity === 0 ? "اليوم" : intel.daysSinceActivity === 1 ? "أمس" : `قبل ${intel.daysSinceActivity}ي`;
              return (
              <div key={d.id} className="flex items-center gap-2 rounded-lg bg-white/[0.02] border border-white/[0.06] px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button onClick={() => onOpenProfile(d.client_phone || d.client_name)} className="text-[13px] font-bold text-foreground truncate hover:text-cyan-400 hover:underline transition-colors" title="فتح ملخص العميل">{d.client_name}</button>
                    <SourceBadge deal={d} />
                    <span className="text-[11px] text-amber-300 font-bold shrink-0">{formatMoneyFull(d.deal_value)}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/[0.05] text-muted-foreground shrink-0">{d.stage}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0">· آخر تفاعل {last}</span>
                  </div>
                  <p className="text-[12px] text-muted-foreground truncate">↪ {microStep(d.stage)}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ChatBtn onClick={() => setChat({ type: "deal", id: d.id, name: d.client_name, counterpart: d.assigned_rep_name })} />
                  <RepAction repName={d.assigned_rep_name} phoneMap={repPhoneByName} message={repMsgForDeal(d)} />
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ③ لا تخسرها */}
      {dontLose.length > 0 && (
        <div>
          <p className="text-[12px] font-bold text-red-300 mb-1.5">③ لا تخسرها — تحتاج تدخّلك</p>
          <div className="space-y-1.5">
            {dontLose.map(({ deal: d, intel }) => (
              <div key={d.id} className="flex items-center gap-2 rounded-lg bg-red-500/[0.05] border border-red-500/20 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button onClick={() => onOpenProfile(d.client_phone || d.client_name)} className="text-[13px] font-bold text-foreground truncate hover:text-cyan-400 hover:underline transition-colors" title="فتح ملخص العميل">{d.client_name}</button>
                    <SourceBadge deal={d} />
                    <span className="text-[11px] text-red-300 font-bold shrink-0">{formatMoneyFull(d.deal_value)}</span>
                  </div>
                  {intel.attentionReason && <p className="text-[12px] text-red-300/90 truncate">⚠ {intel.attentionReason}</p>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ChatBtn onClick={() => setChat({ type: "deal", id: d.id, name: d.client_name, counterpart: d.assigned_rep_name })} />
                  <RepAction repName={d.assigned_rep_name} phoneMap={repPhoneByName} message={repMsgForDeal(d)} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ④ تجديدات تحتاج متابعة */}
      {renewalActions.length > 0 && (
        <div>
          <p className="text-[12px] font-bold text-sky-300 mb-1.5">④ تجديدات تحتاج متابعة</p>
          <div className="space-y-1.5">
            {renewalActions.map(({ r, days }) => {
              const label = days < 0 ? `متأخر ${Math.abs(days)} يوم` : days === 0 ? "يستحق اليوم" : `بعد ${days} يوم`;
              const repMsg = `السلام عليكم ${(r.assigned_rep || "").trim()}،\nتجديد: ${r.customer_name} (${r.plan_name}) — ${formatMoneyFull(r.plan_price)} — ${label}\nتكفى تواصل معه اليوم وأكمل التجديد وحدّثني.`;
              return (
                <div key={r.id} className="flex items-center gap-2 rounded-lg bg-sky-500/[0.04] border border-sky-500/20 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button onClick={() => onOpenProfile(r.customer_phone || r.customer_name)} className="text-[13px] font-bold text-foreground truncate hover:text-cyan-400 hover:underline transition-colors" title="فتح ملخص العميل">{r.customer_name}</button>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-500/10 text-sky-300 border border-sky-500/20 shrink-0">تجديدات</span>
                      <span className="text-[11px] text-sky-300 font-bold shrink-0">{formatMoneyFull(r.plan_price)}</span>
                      <span className={`text-[10px] shrink-0 ${days < 0 ? "text-red-300" : "text-muted-foreground"}`}>· {label}</span>
                    </div>
                    <p className="text-[12px] text-muted-foreground truncate">↪ {r.plan_name} — كلّف الموظف بالتجديد</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <ChatBtn onClick={() => setChat({ type: "renewal", id: r.id, name: r.customer_name, counterpart: r.assigned_rep })} />
                    <RepAction repName={r.assigned_rep} phoneMap={repPhoneByName} message={repMsg} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* نافذة محادثات الإدارة */}
      {chat && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-3" onClick={() => setChat(null)}>
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <MessagesSquare className="w-4 h-4 text-cyan-400" />
                <span className="text-sm font-bold text-foreground">محادثات الإدارة — {chat.name}</span>
              </div>
              <button onClick={() => setChat(null)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-muted-foreground hover:text-foreground" title="إغلاق">
                <XIcon className="w-4 h-4" />
              </button>
            </div>
            <ManagementChat entityType={chat.type} entityId={chat.id} entityName={chat.name} counterpartName={chat.counterpart} />
          </div>
        </div>
      )}

      {/* تفاصيل الحالة — آخر ٧ أيام */}
      {detail && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-3" onClick={() => setDetail(null)}>
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold text-foreground">{detail.title} ({detail.items.length})</span>
              <button onClick={() => setDetail(null)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-muted-foreground hover:text-foreground" title="إغلاق">
                <XIcon className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl border border-border/50 bg-card max-h-[70vh] overflow-y-auto p-2 space-y-1.5">
              {detail.items.length === 0 ? (
                <p className="text-center text-[12px] text-muted-foreground py-6">لا توجد عناصر</p>
              ) : detail.items.map((row) => (
                <button key={row.id} onClick={() => { onOpenProfile(row.query); setDetail(null); }} className="w-full text-right rounded-lg bg-white/[0.02] border border-white/[0.06] hover:border-cyan-500/30 hover:bg-white/[0.04] px-3 py-2 transition-colors">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[13px] font-bold text-foreground truncate">{row.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/[0.05] text-muted-foreground border border-white/[0.08] shrink-0">{row.sourceLabel}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{row.meta}</p>
                    </div>
                    {row.value > 0 && <span className="text-[12px] font-bold text-amber-300 shrink-0">{formatMoneyFull(row.value)}</span>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export type SecretarySection =
  | "compass" | "yesterday" | "briefing" | "renewalsReport" | "meetings" | "hotCold" | "supportHealth" | "renewalHealth"
  | "priorities" | "goal90" | "quickTasks" | "tasks" | "attendance" | "offerVisits";

/** الأقسام المنقولة إلى صفحة «المتابعة اليومية» — لا تظهر في صفحة السكرتير. */
export const SECRETARY_MOVED_SECTIONS: readonly SecretarySection[] = [
  "compass", "priorities", "tasks", "quickTasks", "yesterday", "hotCold", "supportHealth", "renewalHealth",
];

/**
 * السكرتير التنفيذي. يعرض كل الأقسام افتراضياً؛ `sections` تحدد أقسام معيّنة فقط،
 * و`exclude` تخفي أقساماً. `embedded` يخفي الترويسة والتحليل الذكي عند التضمين في صفحة أخرى.
 */
const AR_WEEKDAYS = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];

function weekdayOf(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return AR_WEEKDAYS[new Date(y, m - 1, d).getDay()];
}

function formatDayLabel(date: string) {
  if (date === todayLocal()) return "اليوم";
  const [, m, d] = date.split("-").map(Number);
  return `${weekdayOf(date)} ${d}/${m}`;
}

type MonthDayStat = {
  date: string; day: number; future: boolean;
  office: number; support: number; q: number; renewals: number;
  officeRev: number; supportRev: number; qRev: number; renewalRev: number;
  ticketsNew: number; ticketsResolved: number; totalRev: number;
};

function DayStrip({ days, selectedDay, onSelect }: {
  days: MonthDayStat[];
  selectedDay: string | null;
  onSelect: (date: string) => void;
}) {
  const todayStr = todayLocal();
  const scrollRef = useRef<HTMLDivElement>(null);
  // نخلي اليوم (أو اليوم المختار) ظاهر عند الفتح
  useEffect(() => {
    const box = scrollRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-day="${selectedDay ?? todayStr}"]`);
    if (!box || !el) return;
    // نحرّك الشريط أفقياً فقط (scrollIntoView كان ينزّل الصفحة كلها)
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    box.scrollBy({ left: r.left + r.width / 2 - (b.left + b.width / 2) });
  }, [days, selectedDay, todayStr]);

  return (
    <div ref={scrollRef} className="flex gap-2 overflow-x-auto pb-2 mb-3 -mx-1 px-1 snap-x">
      {days.map((d) => {
        const isToday = d.date === todayStr;
        const isSel = d.date === selectedDay;
        return (
          <button
            key={d.date}
            data-day={d.date}
            type="button"
            disabled={d.future}
            onClick={() => onSelect(d.date)}
            className={`snap-center shrink-0 w-14 py-1.5 rounded-xl border text-center transition-colors ${
              isSel
                ? "bg-amber-500/20 border-amber-500/50 text-amber-300"
                : isToday
                  ? "border-amber-500/40 text-foreground hover:bg-white/[0.04]"
                  : d.future
                    ? "border-white/[0.04] text-muted-foreground/40 cursor-not-allowed"
                    : "border-white/[0.08] text-foreground hover:bg-white/[0.04]"
            }`}
          >
            <span className={`block text-[11px] ${isSel ? "text-amber-300/80" : "text-muted-foreground"}`}>
              {isToday ? "اليوم" : weekdayOf(d.date)}
            </span>
            <span className="block text-base font-bold leading-tight">{d.day}</span>
          </button>
        );
      })}
    </div>
  );
}

// ألوان ثابتة لكل قسم (نفس ألوان كروت الملخص) — متحقق منها للتباين وعمى الألوان على الخلفيتين
const SERIES_COLORS = { office: "#059669", support: "#ea580c", q: "#c026d3", renewals: "#0284c7", tickets: "#f43f5e", ticketsNew: "#8b5cf6" };

function MonthBarChart({ days, metric, onMetricChange, selectedDay, onSelect, monthLabel, salesMerged, month, year, onMonthChange }: {
  days: MonthDayStat[];
  metric: "count" | "revenue";
  onMetricChange: (m: "count" | "revenue") => void;
  selectedDay: string | null;
  onSelect: (date: string) => void;
  monthLabel: string;
  month: number;
  year: number;
  onMonthChange: (month: number, year: number) => void;
  salesMerged: boolean;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const todayStr = todayLocal();
  const isRev = metric === "revenue";

  const series = [
    { key: "office" as const, label: salesMerged ? "المبيعات" : "مبيعات المكتب", count: (d: MonthDayStat) => d.office, rev: (d: MonthDayStat) => d.officeRev },
    ...(salesMerged ? [] : [{ key: "support" as const, label: "مبيعات الدعم", count: (d: MonthDayStat) => d.support, rev: (d: MonthDayStat) => d.supportRev }, { key: "q" as const, label: "مبيعات Q", count: (d: MonthDayStat) => d.q, rev: (d: MonthDayStat) => d.qRev }]),
    { key: "renewals" as const, label: "التجديدات", count: (d: MonthDayStat) => d.renewals, rev: (d: MonthDayStat) => d.renewalRev },
  ].map((x) => ({ ...x, get: (d: MonthDayStat) => (isRev ? x.rev(d) : x.count(d)) }));
  const salesTotal = (d: MonthDayStat) => series.reduce((s, x) => s + x.get(d), 0);
  const maxSales = Math.max(1, ...days.map(salesTotal));
  const maxTickets = Math.max(1, ...days.map((d) => Math.max(d.ticketsResolved, d.ticketsNew)));
  const monthTotals = series.map((x) => ({
    ...x,
    totalCount: days.reduce((s, d) => s + x.count(d), 0),
    totalRev: days.reduce((s, d) => s + x.rev(d), 0),
  }));
  const ticketsTotal = days.reduce((s, d) => s + d.ticketsResolved, 0);
  const ticketsNewTotal = days.reduce((s, d) => s + d.ticketsNew, 0);
  const focus = days.find((d) => d.date === (hover ?? selectedDay));
  // الإيرادات تنعرض بالمبلغ الكامل (1,497) — الرسم يتوسّع لها
  const short = (v: number) => (isRev ? v.toLocaleString("en-US") : String(v));
  const SALES_H = 160, TICKETS_H = 90, HEADROOM = 0.82; // نترك مساحة فوق أطول عمود لرقم الإجمالي

  // على الجوال الرسم يتمرّر — نبدأ عند اليوم (أو اليوم المختار) بدل أول الشهر
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scrollRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-chart-day="${selectedDay ?? todayStr}"]`);
    if (!box || !el || box.scrollWidth <= box.clientWidth) return;
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    box.scrollBy({ left: r.left + r.width / 2 - (b.left + b.width / 2) });
  }, [days, selectedDay, todayStr, isRev]);

  // صف أعمدة مشترك للرسمين — نفس الأيام بنفس المواضع
  function renderBars(height: number, render: (d: MonthDayStat) => React.ReactNode) {
    return (
      <div className="relative" style={{ height }}>
        <div className="absolute inset-x-0 bottom-0 border-t border-white/[0.08]" />
        <div className="absolute inset-0 flex items-end gap-1.5">
          {days.map((d) => {
            const dim = (selectedDay || hover) && d.date !== selectedDay && d.date !== hover;
            return (
              <button
                key={d.date}
                type="button"
                disabled={d.future}
                onClick={() => onSelect(d.date)}
                onMouseEnter={() => setHover(d.date)}
                onFocus={() => setHover(d.date)}
                onBlur={() => setHover(null)}
                aria-label={formatDayLabel(d.date)}
                className={`relative flex-1 min-w-0 h-full flex flex-col justify-end transition-opacity disabled:cursor-default ${
                  dim ? "opacity-35" : ""
                } ${d.date === selectedDay ? "outline outline-1 outline-amber-400/70 outline-offset-1 rounded-t-[4px]" : ""}`}
              >
                {render(d)}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // أرقام أيام الشهر تحت كل رسم
  function renderDayLabels(anchor = false) {
    return (
      <div className="flex gap-1.5 mt-1">
        {days.map((d) => (
          <span
            key={d.date}
            data-chart-day={anchor ? d.date : undefined}
            className={`flex-1 min-w-0 text-center text-[11px] tabular-nums ${
              d.date === selectedDay ? "text-amber-300 font-bold" : d.date === todayStr ? "text-foreground font-bold" : "text-muted-foreground"
            }`}
          >
            {d.day}
          </span>
        ))}
      </div>
    );
  }

  // آخر 12 شهر (الأحدث يمين) لاختيار الشهر المعروض
  const now = new Date();
  const monthOptions = Array.from({ length: 12 }, (_, i) => {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return {
      m: dt.getMonth() + 1,
      y: dt.getFullYear(),
      label: i === 0 ? "الشهر الحالي" : i === 1 ? "الشهر الماضي"
        : dt.toLocaleDateString("ar-SA-u-ca-gregory", { month: "long", ...(dt.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) }),
    };
  });

  return (
    <div className="mt-4 p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2 -mx-1 px-1">
        {monthOptions.map((o) => {
          const on = o.m === month && o.y === year;
          return (
            <button
              key={`${o.y}-${o.m}`}
              type="button"
              onClick={() => onMonthChange(o.m, o.y)}
              className={`shrink-0 text-[12px] px-3 py-1 rounded-full border transition-colors ${
                on ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300 font-bold" : "border-white/[0.08] text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
        <p className="text-[13px] font-bold text-muted-foreground flex items-center gap-1.5">
          <BarChart3 className="w-3 h-3" /> أداء الشهر يوم بيوم ({monthLabel})
        </p>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
          {([
            { key: "count", label: "العدد" },
            { key: "revenue", label: "الإيرادات" },
          ] as const).map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => onMetricChange(m.key)}
              className={`text-[12px] px-2.5 py-0.5 rounded-lg transition-colors ${
                metric === m.key ? "bg-cyan-500/20 text-cyan-300 font-bold" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* المفتاح + إجمالي الشهر لكل قسم */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2 text-[12px]">
        {monthTotals.map((x) => (
          <span key={x.key} className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: SERIES_COLORS[x.key] }} />
            {x.label}: <span className="text-foreground font-bold tabular-nums">{x.totalCount}</span>
            <span className="text-muted-foreground/80 tabular-nums">({formatMoneyFull(x.totalRev)})</span>
          </span>
        ))}
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: SERIES_COLORS.ticketsNew }} />
          تذاكر جديدة: <span className="text-foreground font-bold tabular-nums">{ticketsNewTotal}</span>
        </span>
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: SERIES_COLORS.tickets }} />
          تذاكر محلولة: <span className="text-foreground font-bold tabular-nums">{ticketsTotal}</span>
        </span>
      </div>

      {/* تفاصيل اليوم عند التأشير/الاختيار */}
      <div className="min-h-[40px] mb-2 text-[12px]">
        {focus ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
            <span className="text-foreground font-bold">{formatDayLabel(focus.date)}</span>
            {series.map((x) => (
              <span key={x.key} className="flex items-center gap-1 text-muted-foreground">
                <span className="w-2 h-2 rounded-sm" style={{ background: SERIES_COLORS[x.key] }} />
                {x.label} <span className="text-foreground font-bold tabular-nums">{x.count(focus)}</span>
                {x.rev(focus) > 0 && <span className="text-muted-foreground/80 tabular-nums">({formatMoneyFull(x.rev(focus))})</span>}
              </span>
            ))}
            <span className="flex items-center gap-1 text-muted-foreground">
              <span className="w-2 h-2 rounded-sm" style={{ background: SERIES_COLORS.ticketsNew }} />
              تذاكر جديدة <span className="text-foreground font-bold tabular-nums">{focus.ticketsNew}</span>
            </span>
            <span className="flex items-center gap-1 text-muted-foreground">
              <span className="w-2 h-2 rounded-sm" style={{ background: SERIES_COLORS.tickets }} />
              تذاكر محلولة <span className="text-foreground font-bold tabular-nums">{focus.ticketsResolved}</span>
            </span>
            <span className="text-muted-foreground">الإيرادات <span className="text-foreground font-bold">{formatMoneyFull(focus.totalRev)}</span></span>
          </div>
        ) : (
          <p className="text-muted-foreground/70 pt-2">أشّر على يوم أو اضغطه عشان تشوف أرقامه بالتفصيل</p>
        )}
      </div>

      <div ref={scrollRef} className="overflow-x-auto -mx-1 px-1 pb-1">
      <div className={isRev ? "min-w-[1750px]" : "min-w-[900px]"} onMouseLeave={() => setHover(null)}>
        <p className="text-[11px] text-muted-foreground mb-1">المبيعات والتجديدات ({isRev ? "ر.س" : "عدد"})</p>
        {renderBars(SALES_H, (d) => {
            const total = salesTotal(d);
            if (total === 0) return null;
            const barPx = Math.max(4, (total / maxSales) * SALES_H * HEADROOM);
            return (
              <>
                <span className="block text-center text-[11px] font-bold text-foreground tabular-nums leading-4 mb-0.5">{short(total)}</span>
                <div className="w-full flex flex-col-reverse gap-[2px]" style={{ height: barPx }}>
                  {series.map((x, i) => {
                    const v = x.get(d);
                    if (v === 0) return null;
                    const isTop = series.slice(i + 1).every((y) => y.get(d) === 0);
                    const segPx = (v / total) * barPx;
                    return (
                      <div
                        key={x.key}
                        className={`w-full min-h-[2px] flex items-center justify-center overflow-hidden ${isTop ? "rounded-t-[4px]" : ""}`}
                        style={{ flexGrow: v, flexBasis: 0, background: SERIES_COLORS[x.key] }}
                      >
                        {segPx >= 11 && total !== v && (
                          <span className="text-[10px] font-bold text-white tabular-nums leading-none">{short(v)}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            );
        })}

        {renderDayLabels(true)}

        <p className="text-[11px] text-muted-foreground mt-3 mb-1 flex items-center gap-3">
          تذاكر الدعم
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ background: SERIES_COLORS.ticketsNew }} />جديدة</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ background: SERIES_COLORS.tickets }} />محلولة</span>
        </p>
        {renderBars(TICKETS_H, (d) =>
            d.ticketsNew > 0 || d.ticketsResolved > 0 ? (
              // عمودين جنب بعض: جديدة (يمين) ومحلولة (يسار)
              <div className="w-full flex items-end gap-px">
                {([
                  { v: d.ticketsNew, color: SERIES_COLORS.ticketsNew },
                  { v: d.ticketsResolved, color: SERIES_COLORS.tickets },
                ]).map((b, i) => (
                  <div key={i} className="flex-1 min-w-0 flex flex-col items-center justify-end">
                    {b.v > 0 && (
                      <>
                        <span className="text-[10px] font-bold text-foreground tabular-nums leading-4">{b.v}</span>
                        <div
                          className="w-full rounded-t-[3px]"
                          style={{ height: Math.max(3, (b.v / maxTickets) * TICKETS_H * 0.7), background: b.color }}
                        />
                      </>
                    )}
                  </div>
                ))}
              </div>
            ) : null
        )}

        {renderDayLabels()}
      </div>
      </div>
    </div>
  );
}

export function SecretaryView({ sections, exclude, embedded = false }: {
  sections?: readonly SecretarySection[];
  exclude?: readonly SecretarySection[];
  embedded?: boolean;
} = {}) {
  const show = (key: SecretarySection) => (!sections || sections.includes(key)) && !exclude?.includes(key);
  const { user, activeOrgId } = useAuth();
  // نحجز: «مبيعات الدعم» مدموجة مع «المبيعات» — قسم مبيعات واحد
  const salesMerged = isSupportSalesMerged(activeOrgId);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [renewals, setRenewals] = useState<Renewal[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [recentNotes, setRecentNotes] = useState<{ entity_id: string; note: string; author_name: string; created_at: string; entity_name?: string; entity_type: string }[]>([]);
  const [loginLogs, setLoginLogs] = useState<UserLoginLog[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiAnalysis, setAiAnalysis] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedPeriod, setSelectedPeriod] = useState<"today" | "yesterday" | "week" | "month">("today");
  // يوم محدد من شريط أيام الشهر (YYYY-MM-DD) — إذا انختار يتقدّم على فلتر الفترة
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<"count" | "revenue">("count");
  const [attendancePeriod, setAttendancePeriod] = useState<"today" | "yesterday" | "week" | "month">("today");
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    briefing: true, meetings: false, hotCold: true, supportHealth: true, renewalHealth: true, priorities: true,
    goal90: true, quickTasks: true, tasks: true, attendance: false,
  });

  const [profileQuery, setProfileQuery] = useState<string | null>(null);

  const todayKey = todayLocal();

  // Tasks persisted in database (syncs across devices)
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [newTask, setNewTask] = useState("");

  // Meetings persisted in database
  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [newMeeting, setNewMeeting] = useState({ title: "", time: "", attendees: "" });

  // Quick tasks (< 15 min) persisted in database
  const [quickTasks, setQuickTasks] = useState<QuickTask[]>([]);
  const [newQuickTask, setNewQuickTask] = useState("");

  // Track if initial load from DB is done to avoid saving empty state
  const dbLoaded = useRef(false);

  // Save helpers — debounced to avoid excessive writes
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveToDb = useCallback((key: string, value: unknown) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      upsertSalesGuideSetting(key, { date: todayKey, items: value }).catch(console.error);
    }, 500);
  }, [todayKey]);

  // Auto-save tasks to DB
  useEffect(() => {
    if (dbLoaded.current) saveToDb("secretary_tasks", tasks);
  }, [tasks, saveToDb]);
  useEffect(() => {
    if (dbLoaded.current) saveToDb("secretary_meetings", meetings);
  }, [meetings, saveToDb]);
  useEffect(() => {
    if (dbLoaded.current) saveToDb("secretary_quick", quickTasks);
  }, [quickTasks, saveToDb]);

  // Auto-schedule a 9 PM performance review meeting for each weak department (once per session)
  const autoScheduledRef = useRef(false);

  // Load data
  useEffect(() => {
    setLoading(true);
    Promise.all([fetchDeals(), fetchRenewals(), fetchEmployees(), fetchRecentFollowUpNotes(50), fetchSalesGuideSettings(), fetchTickets(), fetchUserLoginLogs(500), fetchActivityLogs({ limit: 200 })])
      .then(([d, r, e, n, settings, t, ll, al]) => {
        setDeals(d); setRenewals(r); setEmployees(e); setRecentNotes(n); setTickets(t); setLoginLogs(ll); setActivityLogs(al);
        // Restore secretary tasks/meetings/quickTasks from database
        const loadSetting = (key: string) => {
          const row = settings.find((s: { setting_key: string }) => s.setting_key === key);
          if (!row) return [];
          const val = row.setting_value as { date?: string; items?: unknown[] };
          return val?.date === todayKey && Array.isArray(val.items) ? val.items : [];
        };
        setTasks(loadSetting("secretary_tasks") as TaskItem[]);
        setMeetings(loadSetting("secretary_meetings") as MeetingItem[]);
        setQuickTasks(loadSetting("secretary_quick") as QuickTask[]);
        dbLoaded.current = true;
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  function toggleSection(key: string) {
    setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));
  }

  /* ═══════════════════════════════════════
     COMPUTED DATA
  ═══════════════════════════════════════ */

  // ── Deal Intelligence: score every active deal, classify, and enrich with last-activity/next-step ──
  const dealsWithIntel = useMemo(() => {
    // Build last-note lookup (most recent note per deal)
    const lastNoteByDeal = new Map<string, string>();
    for (const n of recentNotes) {
      if (n.entity_type !== "deal") continue;
      const prev = lastNoteByDeal.get(n.entity_id);
      if (!prev || new Date(n.created_at) > new Date(prev)) {
        lastNoteByDeal.set(n.entity_id, n.created_at);
      }
    }
    return deals
      .filter(d => d.stage !== "مكتملة" && d.stage !== "مرفوض مع سبب" && d.stage !== "استهداف خاطئ" && d.stage !== "كنسل التجربة" && d.stage !== "غير مهتم" && d.stage !== "غير متجاوب")
      .map(d => ({ deal: d, intel: computeDealIntel(d, lastNoteByDeal.get(d.id)) }));
  }, [deals, recentNotes]);

  const hotDeals = useMemo(
    () => dealsWithIntel.filter(x => x.intel.tier === "hot").sort((a, b) => b.intel.score - a.intel.score),
    [dealsWithIntel]
  );
  const warmDeals = useMemo(
    () => dealsWithIntel.filter(x => x.intel.tier === "warm").sort((a, b) => b.intel.score - a.intel.score),
    [dealsWithIntel]
  );
  const coldDeals = useMemo(
    () => dealsWithIntel
      .filter(x => x.intel.tier === "cold" || x.intel.tier === "stale")
      .sort((a, b) => b.deal.cycle_days - a.deal.cycle_days),
    [dealsWithIntel]
  );

  const hotColdRef = useRef<HTMLDivElement>(null);
  const [hotColdCopied, setHotColdCopied] = useState(false);

  const buildAllDealsReport = useCallback(() => {
    const today = new Date().toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    let msg = `📊 *تقرير الصفقات الساخنة والباردة*\n📅 ${today}\n${"─".repeat(30)}\n`;
    msg += `🔥 ساخنة: ${hotDeals.length} | 🌤 دافئة: ${warmDeals.length} | ❄️ باردة: ${coldDeals.length}\n\n`;

    const addSection = (items: typeof hotDeals, emoji: string, title: string) => {
      if (items.length === 0) return;
      msg += `── ${emoji} *${title}* ──\n`;
      items.forEach(({ deal: d, intel }, i) => {
        const last = intel.daysSinceActivity === 0 ? "اليوم" : intel.daysSinceActivity === 1 ? "أمس" : `قبل ${intel.daysSinceActivity} يوم`;
        msg += `${i + 1}. *${d.client_name}*`;
        if (d.assigned_rep_name) msg += ` — ${d.assigned_rep_name}`;
        msg += `\n   ${d.stage} • ${formatMoneyFull(d.deal_value)} • آخر تفاعل ${last}`;
        msg += `\n   ↪ ${intel.nextStep}\n`;
      });
      msg += `\n`;
    };

    addSection(hotDeals, "🔥", "ساخنة — قريبة من الإغلاق");
    addSection(warmDeals, "🌤", "دافئة — قابلة للإحياء");
    addSection(coldDeals, "❄️", "باردة / راكدة");
    return msg;
  }, [hotDeals, warmDeals, coldDeals]);
  const ownerAttention = useMemo(
    () => dealsWithIntel
      .filter(x => x.intel.needsAttention)
      .sort((a, b) => b.deal.deal_value - a.deal.deal_value),
    [dealsWithIntel]
  );

  // صفقات تحتاج إجراء سريع: في الوسط (تفاوض/عرض/تجهيز) أو على وشك الإغلاق
  // (انتظار الدفع)، آخر تفاعل خلال ٣ أيام، مرتّبة من الأحدث للأقدم.
  const quickActionDeals = useMemo(() => {
    const ACTIONABLE = new Set(["تفاوض", "تم إرسال العرض", "تجهيز", "انتظار الدفع"]);
    return dealsWithIntel
      .filter(x => ACTIONABLE.has(x.deal.stage) && x.intel.daysSinceActivity <= 3)
      .sort((a, b) => new Date(b.intel.lastActivityDate).getTime() - new Date(a.intel.lastActivityDate).getTime());
  }, [dealsWithIntel]);

  // تجديدات تحتاج متابعة سريعة: متأخرة أو مستحقة خلال ٣ أيام، الأكثر إلحاحاً أولاً.
  const renewalActions = useMemo(() => {
    const now = Date.now();
    return renewals
      .filter(r => r.status !== "مكتمل" && r.status !== "ملغي بسبب")
      .map(r => ({ r, days: Math.floor((new Date(r.renewal_date).getTime() - now) / 86400000) }))
      // مستحق خلال ٣ أيام أو متأخر — لكن ليس متأخراً أكثر من ٣٠ يوماً (تركيز).
      .filter(x => x.days <= 3 && x.days >= -30)
      .sort((a, b) => a.days - b.days)
      .slice(0, 6);
  }, [renewals]);

  // صفقات آخر ٧ أيام (نشاط) لبوكسات الحالات — الأحدث أولاً.
  const recentStageDeals = useMemo(() =>
    dealsWithIntel
      .filter(x => x.intel.daysSinceActivity <= 7)
      .sort((a, b) => new Date(b.intel.lastActivityDate).getTime() - new Date(a.intel.lastActivityDate).getTime()),
    [dealsWithIntel]
  );

  // خريطة اسم الموظف → جواله (للتواصل مع المسؤول عن الصفقة/التجديد).
  const repPhoneByName = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of employees) {
      if (e.name && e.phone) m.set(e.name.trim().toLowerCase(), e.phone);
    }
    return m;
  }, [employees]);

  // بوكسات الحالات — آخر ٢٤ ساعة / آخر ٧ أيام، مقسّمة: مبيعات الدعم / التجديدات / مبيعات المكتب / تذاكر الدعم.
  const compassCategories = useMemo<Record<CompassWindow, CompassCategory[]>>(() => {
    const now = Date.now();
    const build = (windowMs: number): CompassCategory[] => {
      const withinWindow = (ds?: string | null) => !!ds && (now - new Date(ds).getTime()) <= windowMs;
      const dayLabel = (ds?: string) => {
        if (!ds) return "";
        const d = Math.floor((now - new Date(ds).getTime()) / 86400000);
        return d <= 0 ? "اليوم" : d === 1 ? "أمس" : `قبل ${d}ي`;
      };

      const dealGroups = (type: SalesType, sourceLabel: string): StateGroup[] => {
        const items = recentStageDeals
          // ٧ أيام: نفس فلتر recentStageDeals (بالأيام)؛ ٢٤ ساعة: بالوقت الفعلي لآخر تفاعل.
          .filter(x => windowMs >= 7 * 86400000 || withinWindow(x.intel.lastActivityDate))
          .filter(x => salesMerged ? type === "office" : toSalesType(x.deal.sales_type) === type);
        const map = new Map<string, StateGroup>();
        for (const x of items) {
          const st = x.deal.stage;
          const ui = STAGE_UI[st] || { icon: "•", text: "text-foreground", border: "border-white/[0.08] hover:border-white/20" };
          let g = map.get(st);
          if (!g) { g = { state: st, icon: ui.icon, text: ui.text, border: ui.border, count: 0, value: 0, items: [] }; map.set(st, g); }
          g.count++; g.value += x.deal.deal_value;
          const dCreated = (x.deal.deal_date || x.deal.created_at) ? new Date(x.deal.deal_date || x.deal.created_at).toLocaleDateString("en-GB") : "";
          g.items.push({ id: x.deal.id, name: x.deal.client_name, query: x.deal.client_phone || x.deal.client_name, meta: `${x.deal.assigned_rep_name || "بلا مسؤول"} · آخر تفاعل ${dayLabel(x.intel.lastActivityDate)}${dCreated ? ` · أُنشئت ${dCreated}` : ""}`, value: x.deal.deal_value, sourceLabel });
        }
        return STAGE_ORDER.filter(s => map.has(s)).map(s => map.get(s)!);
      };

      const renewalGroups = (): StateGroup[] => {
        const items = renewals.filter(r => withinWindow(r.updated_at) || withinWindow(r.created_at));
        const map = new Map<string, StateGroup>();
        for (const r of items) {
          const st = r.status || "—";
          let g = map.get(st);
          if (!g) { g = { state: st, icon: "🔄", text: "text-sky-400", border: "border-sky-500/25 hover:border-sky-500/50", count: 0, value: 0, items: [] }; map.set(st, g); }
          g.count++; g.value += r.plan_price;
          const rCreated = r.created_at ? new Date(r.created_at).toLocaleDateString("en-GB") : "";
          g.items.push({ id: r.id, name: r.customer_name, query: r.customer_phone || r.customer_name, meta: `${r.plan_name} · تجديد ${r.renewal_date}${rCreated ? ` · أُنشئت ${rCreated}` : ""}`, value: r.plan_price, sourceLabel: "تجديد" });
        }
        return Array.from(map.values()).sort((a, b) => b.count - a.count);
      };

      const ticketGroups = (): StateGroup[] => {
        const items = tickets.filter(t => withinWindow(t.created_at) || withinWindow(t.updated_at));
        const map = new Map<string, StateGroup>();
        for (const t of items) {
          const st = t.status || "—";
          let g = map.get(st);
          if (!g) { g = { state: st, icon: "🎫", text: "text-orange-400", border: "border-orange-500/25 hover:border-orange-500/50", count: 0, value: 0, items: [] }; map.set(st, g); }
          g.count++;
          const created = t.created_at ? new Date(t.created_at).toLocaleDateString("en-GB") : "";
          g.items.push({ id: t.id, name: t.client_name, query: t.client_phone || t.client_name, meta: `${(t.issue || "").slice(0, 40)}${t.priority ? ` · ${t.priority}` : ""}${created ? ` · أُنشئت ${created}` : ""}`, value: 0, sourceLabel: "تذكرة" });
        }
        return Array.from(map.values()).sort((a, b) => b.count - a.count);
      };

      if (salesMerged) {
        return [
          { key: "office", label: "المبيعات", groups: dealGroups("office", "مبيعات") },
          { key: "renewals", label: "التجديدات", groups: renewalGroups() },
          { key: "tickets", label: "تذاكر الدعم", groups: ticketGroups() },
        ];
      }
      return [
        { key: "support", label: "مبيعات الدعم", groups: dealGroups("support", "دعم") },
        { key: "renewals", label: "التجديدات", groups: renewalGroups() },
        { key: "office", label: "مبيعات المكتب", groups: dealGroups("office", "مكتب") },
        { key: "q", label: "مبيعات Q", groups: dealGroups("q", "Q") },
        { key: "tickets", label: "تذاكر الدعم", groups: ticketGroups() },
      ];
    };
    return { "24h": build(86400000), "7d": build(7 * 86400000) };
  }, [recentStageDeals, renewals, tickets, salesMerged]);

  // Rep escalation: reps with 3+ stale/cold deals
  const repEscalation = useMemo(() => {
    const map = new Map<string, number>();
    for (const x of dealsWithIntel) {
      if (x.intel.tier === "stale" || x.intel.tier === "cold") {
        const k = x.deal.assigned_rep_name || "بلا مسؤول";
        map.set(k, (map.get(k) || 0) + 1);
      }
    }
    return Array.from(map.entries()).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
  }, [dealsWithIntel]);

  // Support health (tickets)
  const supportHealth = useMemo(() => {
    const now = Date.now();
    const todayStr = todayLocal();
    const isOpen = (t: Ticket) => t.status !== "محلول";
    const openTickets = tickets.filter(isOpen);
    const urgentOpen = openTickets.filter(t => t.priority === "عاجل");
    const overdue = openTickets.filter(t => {
      const created = new Date(t.created_at).getTime();
      return (now - created) / (1000 * 60 * 60 * 24) > 3;
    });
    const unassigned = openTickets.filter(t => !t.assigned_agent_name || !t.assigned_agent_name.trim());
    const newToday = tickets.filter(t => t.created_at.slice(0, 10) === todayStr);
    const resolvedToday = tickets.filter(t => t.status === "محلول" && (t.resolved_date === todayStr || (t.updated_at ?? "").slice(0, 10) === todayStr));

    // Avg response time today (minutes)
    const responded = resolvedToday.filter(t => typeof t.response_time_minutes === "number");
    const avgResponse = responded.length > 0
      ? Math.round(responded.reduce((s, t) => s + (t.response_time_minutes || 0), 0) / responded.length)
      : 0;

    // Agent workload escalation: agent with 5+ open tickets
    const agentLoad = new Map<string, number>();
    for (const t of openTickets) {
      const k = t.assigned_agent_name?.trim() || "بلا مسؤول";
      agentLoad.set(k, (agentLoad.get(k) || 0) + 1);
    }
    const overloadedAgents = Array.from(agentLoad.entries()).filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]);

    // Priority attention list
    const attention: { ticket: Ticket; reason: string; severity: "high" | "medium" }[] = [];
    for (const t of urgentOpen) {
      const hoursOpen = (now - new Date(t.created_at).getTime()) / (1000 * 60 * 60);
      if (hoursOpen >= 24) attention.push({ ticket: t, reason: `عاجلة مفتوحة منذ ${Math.floor(hoursOpen)} ساعة`, severity: "high" });
    }
    for (const t of overdue) {
      if (!attention.find(a => a.ticket.id === t.id)) {
        const days = Math.floor((now - new Date(t.created_at).getTime()) / (1000 * 60 * 60 * 24));
        attention.push({ ticket: t, reason: `متأخرة ${days} يوم`, severity: "high" });
      }
    }
    for (const t of unassigned) {
      if (!attention.find(a => a.ticket.id === t.id)) {
        const hoursOpen = (now - new Date(t.created_at).getTime()) / (1000 * 60 * 60);
        if (hoursOpen >= 2) attention.push({ ticket: t, reason: `بلا مسؤول منذ ${Math.floor(hoursOpen)} ساعة`, severity: "medium" });
      }
    }

    return {
      openCount: openTickets.length,
      urgentCount: urgentOpen.length,
      overdueCount: overdue.length,
      unassignedCount: unassigned.length,
      newToday: newToday.length,
      resolvedToday: resolvedToday.length,
      avgResponse,
      attention: attention.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1)),
      overloadedAgents,
    };
  }, [tickets]);

  // Renewal health
  const renewalHealth = useMemo(() => {
    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const dueSoon = renewals.filter(r => {
      if (r.status === "مكتمل" || r.status === "ملغي بسبب") return false;
      const rd = new Date(r.renewal_date);
      return rd <= in7Days && rd >= now;
    });
    const overdue = renewals.filter(r => {
      if (r.status === "مكتمل" || r.status === "ملغي بسبب") return false;
      return new Date(r.renewal_date) < now;
    });
    const noResponse = renewals.filter(r => r.status === "مافي تجاوب" || r.status === "الرقم غلط");
    const total = renewals.length;
    const completed = renewals.filter(r => r.status === "مكتمل").length;
    const cancelled = renewals.filter(r => r.status === "ملغي بسبب").length;
    const churnRate = total > 0 ? Math.round((cancelled / total) * 100) : 0;
    return { dueSoon, overdue, noResponse, total, completed, cancelled, churnRate };
  }, [renewals]);

  // Priorities
  const priorities = useMemo(() => {
    const p: Priority[] = [];

    // Overdue renewals
    renewalHealth.overdue.forEach(r => {
      p.push({ icon: "🔴", title: `تجديد متأخر: ${r.customer_name}`, detail: `${r.plan_name} — ${formatMoneyFull(r.plan_price)}`, urgency: "high", section: "renewals" });
    });

    // Hot deals waiting payment
    hotDeals.filter(x => x.deal.stage === "انتظار الدفع").forEach(({ deal: d }) => {
      p.push({ icon: "💰", title: `بانتظار الدفع: ${d.client_name}`, detail: `${formatMoneyFull(d.deal_value)}`, urgency: "high", section: "sales" });
    });

    // Cold deals
    coldDeals.slice(0, 3).forEach(({ deal: d }) => {
      p.push({ icon: "❄️", title: `صفقة راكدة: ${d.client_name}`, detail: `${d.cycle_days} يوم — مرحلة ${d.stage}`, urgency: "medium", section: "sales" });
    });

    // Renewals due soon
    renewalHealth.dueSoon.slice(0, 3).forEach(r => {
      p.push({ icon: "⏰", title: `تجديد قريب: ${r.customer_name}`, detail: `${r.plan_name} — ${r.renewal_date}`, urgency: "medium", section: "renewals" });
    });

    // No response renewals
    renewalHealth.noResponse.slice(0, 2).forEach(r => {
      p.push({ icon: "📵", title: `بدون تجاوب: ${r.customer_name}`, detail: r.plan_name, urgency: "low", section: "renewals" });
    });

    // Urgent support tickets needing attention
    supportHealth.attention.filter(a => a.severity === "high").slice(0, 3).forEach(({ ticket: t, reason }) => {
      p.push({ icon: "🚨", title: `تذكرة ${t.priority}: ${t.client_name}`, detail: `${t.issue.slice(0, 50)}${t.issue.length > 50 ? "..." : ""} — ${reason}`, urgency: "high", section: "support" });
    });

    // Unassigned tickets
    supportHealth.attention.filter(a => a.severity === "medium").slice(0, 2).forEach(({ ticket: t, reason }) => {
      p.push({ icon: "👤", title: `تذكرة بلا مسؤول: ${t.client_name}`, detail: `${t.issue.slice(0, 50)} — ${reason}`, urgency: "medium", section: "support" });
    });

    return p.sort((a, b) => {
      const order = { high: 0, medium: 1, low: 2 };
      return order[a.urgency] - order[b.urgency];
    });
  }, [hotDeals, coldDeals, renewalHealth, supportHealth]);

  // 90-day goal
  const goal90 = useMemo(() => {
    const now = new Date();
    const start90 = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const closed = deals.filter(d => d.stage === "مكتملة" && new Date(d.close_date || d.created_at) >= start90);
    const revenue = closed.reduce((s, d) => s + d.deal_value, 0);
    const renewalRev = renewals.filter(r => r.status === "مكتمل" && new Date(r.renewal_date) >= start90)
      .reduce((s, r) => s + r.plan_price, 0);
    const total = revenue + renewalRev;
    const pct = GOAL_90DAY > 0 ? Math.round((total / GOAL_90DAY) * 100) : 0;
    const remaining = Math.max(GOAL_90DAY - total, 0);
    const daysLeft = 90 - Math.floor((now.getTime() - start90.getTime()) / (1000 * 60 * 60 * 24));
    return { total, pct, remaining, daysLeft: Math.max(daysLeft, 0), closedDeals: closed.length };
  }, [deals, renewals]);

  // Briefing stats — summaries for today / yesterday / week / month
  const briefingStats = useMemo(() => {
    const todayStr = todayLocal();
    const yesterdayStr = dateToLocal(new Date(Date.now() - 24 * 60 * 60 * 1000));

    // Week range: last 7 days inclusive (today ... today - 6)
    const weekStart = dateToLocal(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));

    // Split deals by sales_type
    const officeDeals = salesMerged ? deals : deals.filter(d => d.sales_type === "office" || !d.sales_type);
    const supportDeals = salesMerged ? [] : deals.filter(d => d.sales_type === "support");
    const qDeals = salesMerged ? [] : deals.filter(d => d.sales_type === "q");

    // Helper: check if a YYYY-MM-DD string falls within [start, end] inclusive
    const inDayRange = (dateStr: string | undefined, start: string, end: string) =>
      !!dateStr && dateStr.slice(0, 10) >= start && dateStr.slice(0, 10) <= end;

    const inMonth = (dateStr: string | undefined) => {
      if (!dateStr) return false;
      const d = new Date(dateStr);
      return d.getMonth() + 1 === selectedMonth && d.getFullYear() === selectedYear;
    };

    function statsForRange(label: "today" | "yesterday" | "week" | "month" | "day", start: string, end: string) {
      const useMonth = label === "month";
      const dealMatches = (d: Deal) => {
        if (d.stage !== "مكتملة") return false;
        const key = d.close_date || d.created_at;
        return useMonth ? inMonth(key) : inDayRange(key, start, end);
      };
      // التجديد يُحسب بيوم الدفع الفعلي، لا بآخر تعديل على السجل (تعديل الملاحظات/التحصيل كان ينقله لليوم الحالي)
      const renewalMatches = (r: Renewal) =>
        r.status === "مكتمل" && (useMonth ? inMonth(r.payment_date || r.updated_at) : inDayRange(r.payment_date || r.updated_at, start, end));
      const ticketCreatedInRange = (t: Ticket) =>
        useMonth ? inMonth(t.created_at) : inDayRange(t.created_at, start, end);
      const ticketResolvedInRange = (t: Ticket) => {
        if (t.status !== "محلول") return false;
        const key = t.resolved_date || t.updated_at;
        return useMonth ? inMonth(key) : inDayRange(key, start, end);
      };

      const office = officeDeals.filter(dealMatches);
      const support = supportDeals.filter(dealMatches);
      const q = qDeals.filter(dealMatches);
      const rens = renewals.filter(renewalMatches);
      const tNew = tickets.filter(ticketCreatedInRange);
      const tResolved = tickets.filter(ticketResolvedInRange);

      const officeRev = office.reduce((s, d) => s + d.deal_value, 0);
      const supportRev = support.reduce((s, d) => s + d.deal_value, 0);
      const qRev = q.reduce((s, d) => s + d.deal_value, 0);
      const renewalRev = rens.reduce((s, r) => s + r.plan_price, 0);

      return {
        office: office.length, officeRev,
        support: support.length, supportRev,
        q: q.length, qRev,
        renewals: rens.length, renewalRev,
        ticketsNew: tNew.length,
        ticketsResolved: tResolved.length,
        totalRev: officeRev + supportRev + qRev + renewalRev,
      };
    }

    const today = statsForRange("today", todayStr, todayStr);
    const yesterday = statsForRange("yesterday", yesterdayStr, yesterdayStr);
    const week = statsForRange("week", weekStart, todayStr);
    const month = statsForRange("month", "", ""); // args ignored when useMonth
    const day = selectedDay ? statsForRange("day", selectedDay, selectedDay) : null;

    // أيام الشهر المختار — للشريط والرسم البياني
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const pad = (n: number) => String(n).padStart(2, "0");
    const monthDays = Array.from({ length: daysInMonth }, (_, i) => {
      const date = `${selectedYear}-${pad(selectedMonth)}-${pad(i + 1)}`;
      return { date, day: i + 1, future: date > todayStr, ...statsForRange("day", date, date) };
    });

    // Monthly richer metrics (for the existing detailed section)
    const monthOffice = officeDeals.filter(d => d.month === selectedMonth && d.year === selectedYear);
    const monthSupport = supportDeals.filter(d => d.month === selectedMonth && d.year === selectedYear);
    const monthQ = qDeals.filter(d => d.month === selectedMonth && d.year === selectedYear);
    const monthRenewals = renewals.filter(r => {
      const rd = new Date(r.renewal_date);
      return rd.getMonth() + 1 === selectedMonth && rd.getFullYear() === selectedYear;
    });
    const pipeline = [...monthOffice, ...monthSupport, ...monthQ].filter(d => d.stage !== "مكتملة" && d.stage !== "مرفوض مع سبب");
    const pendingRenewals = monthRenewals.filter(r => r.status !== "مكتمل" && r.status !== "ملغي بسبب").length;

    return {
      periods: { today, yesterday, week, month },
      day, monthDays,
      // Monthly (legacy fields — consumed by existing monthly section + AI)
      closedOffice: month.office, revenueOffice: month.officeRev,
      closedSupport: month.support, revenueSupport: month.supportRev,
      closedQ: month.q, revenueQ: month.qRev,
      pipelineCount: pipeline.length,
      completedRenewals: month.renewals, renewalRevenue: month.renewalRev, pendingRenewals,
      totalRevenueMonth: month.totalRev,
      // Today (legacy fields kept for compatibility)
      todayOffice: today.office, todayOfficeRev: today.officeRev,
      todaySupport: today.support, todaySupportRev: today.supportRev,
      todayQ: today.q, todayQRev: today.qRev,
      todayRenewals: today.renewals, todayRenewalRev: today.renewalRev,
      todayNew: 0,
      todayTotalRev: today.totalRev,
    };
  }, [deals, renewals, tickets, selectedMonth, selectedYear, salesMerged, selectedDay]);

  // اليوم المختار يخص الشهر المعروض — لو تغيّر الشهر نرجع لفلتر الفترة
  useEffect(() => { setSelectedDay(null); }, [selectedMonth, selectedYear]);

  // Performers — top/bottom per department for the selected period
  const performers = useMemo(() => {
    const todayStr = todayLocal();
    const yesterdayStr = dateToLocal(new Date(Date.now() - 24 * 60 * 60 * 1000));
    const weekStart = dateToLocal(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));

    const inRange = (dateStr: string | undefined, start: string, end: string) =>
      !!dateStr && dateStr.slice(0, 10) >= start && dateStr.slice(0, 10) <= end;
    const inMonth = (dateStr: string | undefined) => {
      if (!dateStr) return false;
      const d = new Date(dateStr);
      return d.getMonth() + 1 === selectedMonth && d.getFullYear() === selectedYear;
    };

    let start: string, end: string;
    const useMonth = !selectedDay && selectedPeriod === "month";
    if (selectedDay) { start = selectedDay; end = selectedDay; }
    else if (selectedPeriod === "today") { start = todayStr; end = todayStr; }
    else if (selectedPeriod === "yesterday") { start = yesterdayStr; end = yesterdayStr; }
    else if (selectedPeriod === "week") { start = weekStart; end = todayStr; }
    else { start = ""; end = ""; }

    const matchDate = (dateStr: string | undefined) => useMonth ? inMonth(dateStr) : inRange(dateStr, start, end);

    // Sales reps (office + support, closed deals)
    const officeRepMap = new Map<string, { count: number; rev: number }>();
    const supportRepMap = new Map<string, { count: number; rev: number }>();
    const qRepMap = new Map<string, { count: number; rev: number }>();
    for (const d of deals) {
      if (d.stage !== "مكتملة") continue;
      if (!matchDate(d.close_date || d.created_at)) continue;
      const name = d.assigned_rep_name?.trim() || "بلا مسؤول";
      const target = salesMerged ? officeRepMap : { office: officeRepMap, support: supportRepMap, q: qRepMap }[toSalesType(d.sales_type)];
      const cur = target.get(name) || { count: 0, rev: 0 };
      cur.count += 1; cur.rev += d.deal_value;
      target.set(name, cur);
    }

    // Ticket agents — resolved count + avg response time
    const agentMap = new Map<string, { resolved: number; totalResp: number; withResp: number }>();
    for (const t of tickets) {
      if (t.status !== "محلول") continue;
      if (!matchDate(t.resolved_date || t.updated_at)) continue;
      const name = t.assigned_agent_name?.trim() || "بلا مسؤول";
      const cur = agentMap.get(name) || { resolved: 0, totalResp: 0, withResp: 0 };
      cur.resolved += 1;
      if (typeof t.response_time_minutes === "number") {
        cur.totalResp += t.response_time_minutes;
        cur.withResp += 1;
      }
      agentMap.set(name, cur);
    }

    // Renewal reps
    const renewalRepMap = new Map<string, { count: number; rev: number }>();
    for (const r of renewals) {
      if (r.status !== "مكتمل") continue;
      if (!matchDate(r.payment_date || r.updated_at)) continue;
      const name = r.assigned_rep?.trim() || "بلا مسؤول";
      const cur = renewalRepMap.get(name) || { count: 0, rev: 0 };
      cur.count += 1; cur.rev += r.plan_price;
      renewalRepMap.set(name, cur);
    }

    type RankEntry = { name: string; value: number; subValue?: string };

    function rankByCount(map: Map<string, { count: number; rev: number }>) {
      const entries = Array.from(map.entries())
        .filter(([name]) => name !== "بلا مسؤول")
        .map(([name, v]) => ({ name, value: v.count, rev: v.rev, subValue: v.rev > 0 ? formatMoneyFull(v.rev) : undefined }));
      const sorted = [...entries].sort((a, b) => b.value - a.value || b.rev - a.rev);
      return {
        top: sorted[0],
        bottom: sorted.length > 1 ? sorted[sorted.length - 1] : undefined,
        total: entries.length,
      };
    }

    function rankAgents() {
      const entries = Array.from(agentMap.entries())
        .filter(([name]) => name !== "بلا مسؤول")
        .map(([name, v]) => {
          const avg = v.withResp > 0 ? Math.round(v.totalResp / v.withResp) : 0;
          return { name, value: v.resolved, subValue: avg > 0 ? `⏱ ${avg}د` : undefined, avg };
        });
      const sortedTop = [...entries].sort((a, b) => b.value - a.value || a.avg - b.avg);
      // Bottom = slowest agent (highest avg response) among those with response data
      const withResp = entries.filter(e => e.avg > 0);
      const sortedBottom = [...withResp].sort((a, b) => b.avg - a.avg);
      return {
        top: sortedTop[0],
        bottom: sortedBottom.length > 1 ? { ...sortedBottom[0], subValue: `⏱ ${sortedBottom[0].avg}د (أبطأ)` } : undefined,
        total: entries.length,
      };
    }

    const officeRank = rankByCount(officeRepMap);
    const supportRank = rankByCount(supportRepMap);
    const renewalRank = rankByCount(renewalRepMap);
    const ticketRank = rankAgents();

    return {
      office: officeRank as { top?: RankEntry; bottom?: RankEntry; total: number },
      support: supportRank as { top?: RankEntry; bottom?: RankEntry; total: number },
      q: rankByCount(qRepMap) as { top?: RankEntry; bottom?: RankEntry; total: number },
      tickets: ticketRank,
      renewals: renewalRank as { top?: RankEntry; bottom?: RankEntry; total: number },
    };
  }, [deals, renewals, tickets, selectedPeriod, selectedDay, selectedMonth, selectedYear, salesMerged]);

  // Weak departments today — used to auto-schedule a 9 PM review meeting
  const weakDepartments = useMemo(() => {
    const now = new Date();
    // Only flag departments as weak after 3 PM (end-of-day review window)
    if (now.getHours() < 15) return [];

    const todayStr = dateToLocal(now);
    const inToday = (s?: string) => !!s && s.slice(0, 10) === todayStr;
    const weak: { key: string; label: string; attendees: string; reason: string }[] = [];

    const officeCount = deals.filter(d =>
      (salesMerged || d.sales_type === "office" || !d.sales_type) &&
      d.stage === "مكتملة" &&
      inToday(d.close_date || d.created_at)
    ).length;
    if (officeCount === 0) weak.push(salesMerged
      ? { key: "office", label: "المبيعات", attendees: "فريق المبيعات", reason: "لا صفقات مغلقة اليوم" }
      : { key: "office", label: "مبيعات المكتب", attendees: "فريق مبيعات المكتب", reason: "لا صفقات مغلقة اليوم" });

    const supportCount = deals.filter(d =>
      d.sales_type === "support" &&
      d.stage === "مكتملة" &&
      inToday(d.close_date || d.created_at)
    ).length;
    if (!salesMerged && supportCount === 0) weak.push({ key: "support", label: "مبيعات الدعم", attendees: "فريق مبيعات الدعم", reason: "لا صفقات مغلقة اليوم" });

    // Q: التنبيه يبدأ بعد أول صفقة للفريق
    const qDeals = salesMerged ? [] : deals.filter(d => d.sales_type === "q");
    if (qDeals.length > 0 && !qDeals.some(d => d.stage === "مكتملة" && inToday(d.close_date || d.created_at)))
      weak.push({ key: "q", label: "مبيعات Q", attendees: "فريق مبيعات Q", reason: "لا صفقات مغلقة اليوم" });

    const resolvedCount = tickets.filter(t =>
      t.status === "محلول" && inToday(t.resolved_date || t.updated_at)
    ).length;
    if (resolvedCount === 0) {
      weak.push({ key: "tickets", label: "الدعم الفني", attendees: "فريق الدعم", reason: "لا تذاكر محلولة اليوم" });
    } else if (supportHealth.avgResponse > 45) {
      weak.push({ key: "tickets", label: "الدعم الفني", attendees: "فريق الدعم", reason: `متوسط استجابة ${supportHealth.avgResponse} دقيقة — بطيء` });
    }

    const renewCount = renewals.filter(r =>
      r.status === "مكتمل" && inToday(r.payment_date || r.updated_at)
    ).length;
    if (renewCount === 0) weak.push({ key: "renewals", label: "التجديدات", attendees: "فريق التجديدات", reason: "لا تجديدات مكتملة اليوم" });

    return weak;
  }, [deals, tickets, renewals, supportHealth.avgResponse, salesMerged]);

  // Auto-schedule 10 PM review meeting for each weak department (once, after data loads)
  useEffect(() => {
    if (loading || !dbLoaded.current || autoScheduledRef.current) return;
    if (weakDepartments.length === 0) return;

    const toAdd: MeetingItem[] = [];
    for (const dept of weakDepartments) {
      const title = `مراجعة أداء ${dept.label} — ${dept.reason}`;
      const shortTitle = `مراجعة أداء ${dept.label}`;
      // Dedup: don't add if a meeting with this label (either short or full) already exists for today
      const exists = meetings.some(m => m.title === title || m.title === shortTitle || m.id === `auto-${dept.key}-${todayKey}`);
      if (!exists) {
        toAdd.push({
          id: `auto-${dept.key}-${todayKey}`,
          title,
          time: "22:00",
          attendees: dept.attendees,
          done: false,
        });
      }
    }
    if (toAdd.length > 0) {
      setMeetings(prev => [...prev, ...toAdd]);
      setExpandedSections(prev => ({ ...prev, meetings: true }));
    }
    autoScheduledRef.current = true;
  }, [loading, weakDepartments, meetings, todayKey]);

  // Task management
  function addTask() {
    if (!newTask.trim()) return;
    setTasks(prev => [...prev, { id: Date.now().toString(), text: newTask.trim(), done: false }]);
    setNewTask("");
  }
  function remindTomorrow(deal: Deal) {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "short" });
    const text = `📞 متابعة ${deal.client_name} (${deal.stage}) — ${tomorrow}`;
    setTasks(prev => {
      if (prev.some(t => t.text === text)) return prev;
      return [...prev, { id: `r-${deal.id}-${Date.now()}`, text, done: false }];
    });
    setExpandedSections(prev => ({ ...prev, tasks: true }));
  }
  function toggleTask(id: string) {
    setTasks(prev => prev.map(t => t.id === id ? { ...t, done: !t.done } : t));
  }
  function removeTask(id: string) {
    setTasks(prev => prev.filter(t => t.id !== id));
  }

  // Meeting management
  function addMeeting() {
    if (!newMeeting.title.trim() || !newMeeting.time.trim()) return;
    setMeetings(prev => [...prev, { id: Date.now().toString(), title: newMeeting.title.trim(), time: newMeeting.time, attendees: newMeeting.attendees.trim(), done: false }]);
    setNewMeeting({ title: "", time: "", attendees: "" });
  }
  function toggleMeeting(id: string) {
    setMeetings(prev => prev.map(m => m.id === id ? { ...m, done: !m.done } : m));
  }
  function removeMeeting(id: string) {
    setMeetings(prev => prev.filter(m => m.id !== id));
  }

  // Quick task management
  function addQuickTask() {
    if (!newQuickTask.trim()) return;
    setQuickTasks(prev => [...prev, { id: Date.now().toString(), text: newQuickTask.trim(), done: false }]);
    setNewQuickTask("");
  }
  function toggleQuickTask(id: string) {
    setQuickTasks(prev => prev.map(t => t.id === id ? { ...t, done: !t.done } : t));
  }
  function removeQuickTask(id: string) {
    setQuickTasks(prev => prev.filter(t => t.id !== id));
  }

  // AI Analysis
  async function runAiAnalysis() {
    setAiLoading(true);
    setAiAnalysis("");
    try {
      const context = {
        deals_total: deals.length,
        deals_closed: deals.filter(d => d.stage === "مكتملة").length,
        deals_pipeline: deals.filter(d => d.stage !== "مكتملة" && d.stage !== "مرفوض مع سبب").length,
        cold_deals: coldDeals.length,
        hot_deals: hotDeals.length,
        warm_deals: warmDeals.length,
        needs_attention: ownerAttention.length,
        tickets_open: supportHealth.openCount,
        tickets_urgent: supportHealth.urgentCount,
        tickets_overdue: supportHealth.overdueCount,
        tickets_unassigned: supportHealth.unassignedCount,
        tickets_new_today: supportHealth.newToday,
        tickets_resolved_today: supportHealth.resolvedToday,
        avg_response_minutes: supportHealth.avgResponse,
        renewals_total: renewals.length,
        renewals_completed: renewalHealth.completed,
        renewals_cancelled: renewalHealth.cancelled,
        churn_rate: renewalHealth.churnRate,
        overdue_renewals: renewalHealth.overdue.length,
        goal_90_pct: goal90.pct,
        goal_90_remaining: goal90.remaining,
        employees_count: employees.length,
        revenue_month: briefingStats.totalRevenueMonth,
        pipeline_value: briefingStats.pipelineCount,
      };
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `أنت السكرتير التنفيذي. حلل البيانات التالية وقدم ملخص تنفيذي مختصر مع 3-5 توصيات عملية فورية. ركز على الأولويات والمخاطر. البيانات: ${JSON.stringify(context)}`,
        }),
      });
      if (!res.ok) throw new Error("AI request failed");

      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        const lines = chunk.split("\n").filter(l => l.startsWith("data: "));
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line.slice(6));
            if (parsed.text) { full += parsed.text; setAiAnalysis(full); }
          } catch { /* skip */ }
        }
      }
      if (!full) setAiAnalysis("تم تحليل البيانات. لا توجد مشاكل حرجة حالياً.");
    } catch {
      setAiAnalysis("تعذر الاتصال بالذكاء الاصطناعي. تأكد من إعدادات API.");
    }
    setAiLoading(false);
  }

  /* ═══════════════════════════════════════
     RENDER
  ═══════════════════════════════════════ */
  return (
    <div className="space-y-5">
      {/* Header */}
      {!embedded && (
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500/20 to-amber-500/20 border border-violet-500/20 flex items-center justify-center">
            <BrainCircuit className="w-5 h-5 text-violet-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-foreground">السكرتير التنفيذي</h1>
            <p className="text-xs text-muted-foreground">{getGreeting()} {user?.name || ""} — {getDayName()}</p>
          </div>
        </div>
        <Button onClick={runAiAnalysis} disabled={aiLoading || loading} className="gap-2 bg-gradient-to-l from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 border-0">
          {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          تحليل ذكي شامل
        </Button>
      </div>
      )}

      {/* ─── بوصلة اليوم: نظام النتائج (الأهم — فوق) ─── */}
      {!loading && show("compass") && (
        <DailyResultsSystem
          hotDeals={hotDeals}
          warmDeals={warmDeals}
          ownerAttention={ownerAttention}
          quickActionDeals={quickActionDeals}
          renewalActions={renewalActions}
          categories={compassCategories}
          repPhoneByName={repPhoneByName}
          todayStats={{
            closed: briefingStats.todayOffice + briefingStats.todaySupport + briefingStats.todayQ,
            revenue: briefingStats.todayTotalRev,
            renewals: briefingStats.todayRenewals,
          }}
          onRemind={remindTomorrow}
          onOpenProfile={(q) => setProfileQuery(q)}
        />
      )}

      {/* ─── ملخص أمس: كل ما تم في المنصة من الفريق ─── */}
      {!loading && show("yesterday") && (
        <YesterdaySummary deals={deals} renewals={renewals} tickets={tickets} employees={employees} />
      )}

      {/* ─── 1. Briefing with Month Filter ─── */}
      {show("briefing") && (
      <Section id="briefing" title="الملخص والإحصائيات" icon={<Sun className="w-5 h-5 text-amber-400" />} isOpen={expandedSections.briefing !== false} onToggle={toggleSection}>
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
          </div>
        ) : (
          <div className="space-y-5">
            {/* ── Multi-period stats (today / yesterday / week / month) ── */}
            <div>
              <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                <p className="text-xs font-bold text-amber-400 flex items-center gap-1.5"><Sun className="w-3.5 h-3.5" /> ملخص الأداء</p>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                  {([
                    { key: "today", label: "اليوم" },
                    { key: "yesterday", label: "أمس" },
                    { key: "week", label: "الأسبوع" },
                    { key: "month", label: "الشهر" },
                  ] as const).map(tab => (
                    <button
                      key={tab.key}
                      onClick={() => { setSelectedPeriod(tab.key); setSelectedDay(null); }}
                      className={`text-[13px] px-3 py-1 rounded-lg transition-colors ${
                        !selectedDay && selectedPeriod === tab.key
                          ? "bg-amber-500/20 text-amber-300 font-bold"
                          : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              {/* ── شريط أيام الشهر — اضغط يوم تطلع نتائجه ── */}
              <DayStrip
                days={briefingStats.monthDays}
                selectedDay={selectedDay}
                onSelect={(d) => setSelectedDay(selectedDay === d ? null : d)}
              />
              {(() => {
                const s = briefingStats.day ?? briefingStats.periods[selectedPeriod];
                return (
                  <div className={`grid grid-cols-2 md:grid-cols-3 gap-3 ${salesMerged ? "lg:grid-cols-6" : "lg:grid-cols-7"}`}>
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
                      <TrendingUp className="w-4 h-4 text-emerald-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-emerald-400">{s.office}</p>
                      <p className="text-[12px] text-muted-foreground">{salesMerged ? "المبيعات" : "مبيعات المكتب"}</p>
                      {s.officeRev > 0 && <p className="text-[12px] text-emerald-400/70 mt-0.5">{formatMoneyFull(s.officeRev)}</p>}
                    </div>
                    {!salesMerged && (
                    <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/20 text-center">
                      <TrendingUp className="w-4 h-4 text-orange-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-orange-400">{s.support}</p>
                      <p className="text-[12px] text-muted-foreground">مبيعات الدعم</p>
                      {s.supportRev > 0 && <p className="text-[12px] text-orange-400/70 mt-0.5">{formatMoneyFull(s.supportRev)}</p>}
                    </div>
                    )}
                    {!salesMerged && (
                    <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/20 text-center">
                      <TrendingUp className="w-4 h-4 text-violet-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-violet-400">{s.q}</p>
                      <p className="text-[12px] text-muted-foreground">مبيعات Q</p>
                      {s.qRev > 0 && <p className="text-[12px] text-violet-400/70 mt-0.5">{formatMoneyFull(s.qRev)}</p>}
                    </div>
                    )}
                    <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 text-center">
                      <RefreshCw className="w-4 h-4 text-sky-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-sky-400">{s.renewals}</p>
                      <p className="text-[12px] text-muted-foreground">تجديدات مكتملة</p>
                      {s.renewalRev > 0 && <p className="text-[12px] text-sky-400/70 mt-0.5">{formatMoneyFull(s.renewalRev)}</p>}
                    </div>
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-center">
                      <Headphones className="w-4 h-4 text-rose-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-rose-400">{s.ticketsNew}</p>
                      <p className="text-[12px] text-muted-foreground">تذاكر جديدة</p>
                      {!selectedDay && selectedPeriod === "today" && supportHealth.urgentCount > 0 && <p className="text-[12px] text-red-400/80 mt-0.5">🚨 {supportHealth.urgentCount} عاجلة</p>}
                    </div>
                    <div className="p-3 rounded-xl bg-teal-500/10 border border-teal-500/20 text-center">
                      <CheckSquare className="w-4 h-4 text-teal-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-teal-400">{s.ticketsResolved}</p>
                      <p className="text-[12px] text-muted-foreground">تذاكر محلولة</p>
                      {!selectedDay && selectedPeriod === "today" && supportHealth.avgResponse > 0 && <p className="text-[12px] text-teal-400/70 mt-0.5">⏱ {supportHealth.avgResponse}د</p>}
                    </div>
                    <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-center">
                      <Banknote className="w-4 h-4 text-cyan-400 mx-auto mb-1" />
                      <p className="text-xl font-bold text-cyan-400">{formatMoneyFull(s.totalRev)}</p>
                      <p className="text-[12px] text-muted-foreground">إجمالي الإيرادات</p>
                    </div>
                  </div>
                );
              })()}

              {/* ── Top/Bottom Performers per department ── */}
              <div className="mt-4">
                <p className="text-[13px] font-bold text-muted-foreground mb-2 flex items-center gap-1.5">
                  <Users className="w-3 h-3" /> أفضل وأقل أداء ({selectedDay ? formatDayLabel(selectedDay) : selectedPeriod === "today" ? "اليوم" : selectedPeriod === "yesterday" ? "أمس" : selectedPeriod === "week" ? "الأسبوع" : "الشهر"})
                </p>
                <div className={`grid grid-cols-1 md:grid-cols-2 gap-2.5 ${salesMerged ? "lg:grid-cols-4" : "lg:grid-cols-5"}`}>
                  <PerformerCard
                    title={salesMerged ? "المبيعات" : "مبيعات المكتب"}
                    accent="emerald"
                    unit="صفقة"
                    data={performers.office}
                  />
                  {!salesMerged && (
                  <PerformerCard
                    title="مبيعات الدعم"
                    accent="orange"
                    unit="صفقة"
                    data={performers.support}
                  />
                  )}
                  {!salesMerged && (
                  <PerformerCard
                    title="مبيعات Q"
                    accent="violet"
                    unit="صفقة"
                    data={performers.q}
                  />
                  )}
                  <PerformerCard
                    title="الدعم الفني"
                    accent="rose"
                    unit="تذكرة"
                    data={performers.tickets}
                  />
                  <PerformerCard
                    title="التجديدات"
                    accent="sky"
                    unit="تجديد"
                    data={performers.renewals}
                  />
                </div>
              </div>

              {/* ── رسم بياني للشهر كامل ── */}
              <MonthBarChart
                days={briefingStats.monthDays}
                metric={chartMetric}
                onMetricChange={setChartMetric}
                selectedDay={selectedDay}
                onSelect={(d) => setSelectedDay(selectedDay === d ? null : d)}
                monthLabel={new Date(selectedYear, selectedMonth - 1).toLocaleDateString("ar-SA-u-ca-gregory", { month: "long", year: "numeric" })}
                salesMerged={salesMerged}
                month={selectedMonth}
                year={selectedYear}
                onMonthChange={(m, y) => { setSelectedMonth(m); setSelectedYear(y); }}
              />
            </div>

            <div className="border-t border-border" />

            {/* ── Monthly stats with filter ── */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold text-cyan-400 flex items-center gap-1.5"><BarChart3 className="w-3.5 h-3.5" /> إحصائيات الشهر</p>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedMonth}
                    onChange={e => setSelectedMonth(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-foreground text-xs focus:outline-none focus:border-cyan-500/50"
                  >
                    {[1,2,3,4,5,6,7,8,9,10,11,12].map(m => (
                      <option key={m} value={m}>{new Date(2000, m - 1).toLocaleDateString("ar-SA-u-ca-gregory", { month: "long" })}</option>
                    ))}
                  </select>
                  <select
                    value={selectedYear}
                    onChange={e => setSelectedYear(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-foreground text-xs focus:outline-none focus:border-cyan-500/50"
                  >
                    {[2024, 2025, 2026].map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Office Sales */}
              <p className="text-[12px] font-bold text-emerald-400 mb-1.5">{salesMerged ? "المبيعات" : "مبيعات المكتب"}</p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/15 text-center">
                  <p className="text-lg font-bold text-emerald-400">{briefingStats.closedOffice}</p>
                  <p className="text-[12px] text-muted-foreground">مكتملة</p>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/15 text-center">
                  <p className="text-lg font-bold text-emerald-400">{formatMoneyFull(briefingStats.revenueOffice)}</p>
                  <p className="text-[12px] text-muted-foreground">الإيرادات</p>
                </div>
                <div className="p-2.5 rounded-xl bg-violet-500/[0.06] border border-violet-500/15 text-center">
                  <p className="text-lg font-bold text-violet-400">{briefingStats.pipelineCount}</p>
                  <p className="text-[12px] text-muted-foreground">في خط الأنابيب</p>
                </div>
              </div>

              {/* Support Sales — مخفي في نحجز (مدموجة مع المبيعات) */}
              {!salesMerged && (<>
              <p className="text-[12px] font-bold text-orange-400 mb-1.5">مبيعات الدعم</p>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div className="p-2.5 rounded-xl bg-orange-500/[0.06] border border-orange-500/15 text-center">
                  <p className="text-lg font-bold text-orange-400">{briefingStats.closedSupport}</p>
                  <p className="text-[12px] text-muted-foreground">مكتملة</p>
                </div>
                <div className="p-2.5 rounded-xl bg-orange-500/[0.06] border border-orange-500/15 text-center">
                  <p className="text-lg font-bold text-orange-400">{formatMoneyFull(briefingStats.revenueSupport)}</p>
                  <p className="text-[12px] text-muted-foreground">الإيرادات</p>
                </div>
              </div>
              </>)}
              {/* Q Sales — مخفي في نحجز (مدموجة مع المبيعات) */}
              {!salesMerged && (<>
              <p className="text-[12px] font-bold text-violet-400 mb-1.5">مبيعات Q</p>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div className="p-2.5 rounded-xl bg-violet-500/[0.06] border border-violet-500/15 text-center">
                  <p className="text-lg font-bold text-violet-400">{briefingStats.closedQ}</p>
                  <p className="text-[12px] text-muted-foreground">مكتملة</p>
                </div>
                <div className="p-2.5 rounded-xl bg-violet-500/[0.06] border border-violet-500/15 text-center">
                  <p className="text-lg font-bold text-violet-400">{formatMoneyFull(briefingStats.revenueQ)}</p>
                  <p className="text-[12px] text-muted-foreground">الإيرادات</p>
                </div>
              </div>
              </>)}

              {/* Renewals */}
              <p className="text-[12px] font-bold text-sky-400 mb-1.5">التجديدات</p>
              <div className="grid grid-cols-3 gap-3 mb-3">
                <div className="p-2.5 rounded-xl bg-sky-500/[0.06] border border-sky-500/15 text-center">
                  <p className="text-lg font-bold text-sky-400">{briefingStats.completedRenewals}</p>
                  <p className="text-[12px] text-muted-foreground">مكتمل</p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-500/[0.06] border border-amber-500/15 text-center">
                  <p className="text-lg font-bold text-amber-400">{briefingStats.pendingRenewals}</p>
                  <p className="text-[12px] text-muted-foreground">معلّق</p>
                </div>
                <div className="p-2.5 rounded-xl bg-sky-500/[0.06] border border-sky-500/15 text-center">
                  <p className="text-lg font-bold text-sky-400">{formatMoneyFull(briefingStats.renewalRevenue)}</p>
                  <p className="text-[12px] text-muted-foreground">الإيرادات</p>
                </div>
              </div>

              {/* Total */}
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-center">
                <p className="text-xl font-bold text-cyan-400">{formatMoneyFull(briefingStats.totalRevenueMonth)}</p>
                <p className="text-[12px] text-muted-foreground">إجمالي إيرادات الشهر (مبيعات + تجديدات)</p>
              </div>
            </div>
          </div>
        )}
      </Section>
      )}

      {/* ─── ملخص التجديدات: هذا الشهر والقادم ─── */}
      {show("renewalsReport") && (
      <Section id="renewalsReport" title="ملخص التجديدات" icon={<RefreshCw className="w-5 h-5 text-sky-400" />} isOpen={expandedSections.renewalsReport !== false} onToggle={toggleSection}>
        {loading ? <Skeleton className="h-40 rounded-xl" /> : (
          <RenewalsReport
            renewals={renewals}
            deals={deals}
            onReports={(reports) => setRenewals((prev) => prev.map((r) => reports[r.id] ? { ...r, summary_ai: reports[r.id] } : r))}
            onOpenProfile={setProfileQuery}
          />
        )}
      </Section>
      )}

      {/* ─── 2. Today's Meetings ─── */}
      {show("meetings") && (
      <Section
        id="meetings"
        title="اجتماعات اليوم"
        icon={<CalendarCheck className="w-5 h-5 text-teal-400" />}
        badge={meetings.length > 0 ? <span className="text-[12px] px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-400">{meetings.filter(m => m.done).length}/{meetings.length}</span> : undefined}
        isOpen={expandedSections.meetings !== false} onToggle={toggleSection}
      >
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={newMeeting.title}
              onChange={e => setNewMeeting(prev => ({ ...prev, title: e.target.value }))}
              onKeyDown={e => e.key === "Enter" && addMeeting()}
              placeholder="عنوان الاجتماع..."
              className="flex-1 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:border-teal-500/50"
            />
            <input
              type="time"
              value={newMeeting.time}
              onChange={e => setNewMeeting(prev => ({ ...prev, time: e.target.value }))}
              className="w-28 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-foreground text-xs focus:outline-none focus:border-teal-500/50"
            />
            <input
              value={newMeeting.attendees}
              onChange={e => setNewMeeting(prev => ({ ...prev, attendees: e.target.value }))}
              onKeyDown={e => e.key === "Enter" && addMeeting()}
              placeholder="الحضور (اختياري)..."
              className="flex-1 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:border-teal-500/50"
            />
            <Button size="sm" onClick={addMeeting} disabled={!newMeeting.title.trim() || !newMeeting.time.trim()} className="bg-teal-600 hover:bg-teal-500 border-0">
              إضافة
            </Button>
          </div>
          {meetings.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">لا توجد اجتماعات مجدولة اليوم</p>
          ) : (
            <div className="space-y-1.5">
              {[...meetings].sort((a, b) => a.time.localeCompare(b.time)).map(m => {
                const now = new Date();
                const [h, min] = m.time.split(":").map(Number);
                const meetingTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, min);
                const diffMin = Math.round((meetingTime.getTime() - now.getTime()) / 60000);
                const isUpcoming = diffMin > 0 && diffMin <= 30;
                const isPast = diffMin < -30;
                return (
                  <div key={m.id} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all ${m.done ? "bg-emerald-500/[0.04] border-emerald-500/15" : isUpcoming ? "bg-teal-500/[0.08] border-teal-500/30 ring-1 ring-teal-500/20" : isPast ? "bg-white/[0.01] border-white/[0.04] opacity-60" : "bg-white/[0.02] border-white/[0.06]"}`}>
                    <button onClick={() => toggleMeeting(m.id)} className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-all ${m.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-muted-foreground/30 hover:border-teal-500/50"}`}>
                      {m.done && <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-sm font-bold font-mono ${isUpcoming ? "text-teal-400" : m.done ? "text-muted-foreground" : "text-foreground"}`} dir="ltr">{m.time}</span>
                      {isUpcoming && <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-teal-500/20 text-teal-400 animate-pulse">خلال {diffMin} د</span>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className={`text-xs font-medium ${m.done ? "line-through text-muted-foreground" : "text-foreground"}`}>{m.title}</p>
                        {m.id.startsWith("auto-") && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 flex items-center gap-0.5" title="اجتماع مُجدول تلقائياً لأداء ضعيف">
                            <Sparkles className="w-2.5 h-2.5" /> تلقائي
                          </span>
                        )}
                      </div>
                      {m.attendees && <p className="text-[12px] text-muted-foreground">{m.attendees}</p>}
                    </div>
                    <button onClick={() => removeMeeting(m.id)} className="text-muted-foreground hover:text-red-400 text-xs transition-colors shrink-0">✕</button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Section>
      )}

      {/* ─── 3. Deal Temperature — Hot / Warm / Cold ─── */}
      {show("hotCold") && (
      <Section
        id="hotCold"
        title="الصفقات الساخنة والباردة"
        icon={<Thermometer className="w-5 h-5 text-orange-400" />}
        badge={!loading ? (
          <span className="flex items-center gap-1">
            <span className="text-[12px] px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-400">🔥 {hotDeals.length}</span>
            <span className="text-[12px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">🌤 {warmDeals.length}</span>
            <span className="text-[12px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400">❄️ {coldDeals.length}</span>
          </span>
        ) : undefined}
        isOpen={expandedSections.hotCold !== false} onToggle={toggleSection}
      >
        {loading ? <Skeleton className="h-32 rounded-xl" /> : (
          <div className="space-y-5">
            {/* Share all deals buttons */}
            {(hotDeals.length > 0 || warmDeals.length > 0 || coldDeals.length > 0) && (
              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  onClick={() => shareAsImage(hotColdRef)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium bg-violet-500/15 text-violet-400 border border-violet-500/30 hover:bg-violet-500/25 transition-colors"
                >
                  <Image className="w-3.5 h-3.5" /> مشاركة كصورة
                </button>
                <button
                  onClick={() => { copyText(buildAllDealsReport()); setHotColdCopied(true); setTimeout(() => setHotColdCopied(false), 2000); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium bg-white/[0.06] text-muted-foreground border border-border hover:bg-white/[0.10] transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" /> {hotColdCopied ? "تم النسخ!" : "نسخ"}
                </button>
                <button
                  onClick={() => shareWhatsApp(buildAllDealsReport())}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium bg-green-500/15 text-green-400 border border-green-500/30 hover:bg-green-500/25 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" /> واتساب
                </button>
              </div>
            )}

            <div ref={hotColdRef} className="space-y-5">
            {/* Owner Attention Banner */}
            {(ownerAttention.length > 0 || repEscalation.length > 0) && (
              <div className="rounded-xl bg-gradient-to-l from-red-500/10 to-orange-500/5 border border-red-500/25 p-3">
                <div className="flex items-center gap-2 mb-2.5">
                  <Zap className="w-4 h-4 text-red-400" />
                  <p className="text-xs font-bold text-red-400">يحتاج تدخّلك الآن</p>
                  <span className="text-[12px] px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-300">{ownerAttention.length + repEscalation.length}</span>
                </div>
                <div className="space-y-1.5">
                  {ownerAttention.slice(0, 5).map(({ deal: d, intel }) => (
                    <DealRow key={`att-${d.id}`} deal={d} intel={intel} variant="attention" onRemind={remindTomorrow} />
                  ))}
                  {repEscalation.map(([rep, count]) => (
                    <div key={`esc-${rep}`} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-red-500/[0.05] border border-red-500/15">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      <p className="text-[13px] text-foreground flex-1">
                        <span className="font-bold">{rep}</span> يحمل <span className="font-bold text-red-400">{count}</span> صفقات راكدة — يستحق تصعيد
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Hot */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-orange-400 flex items-center gap-1.5"><Flame className="w-3.5 h-3.5" /> ساخنة — قريبة من الإغلاق</p>
                <div className="flex items-center gap-1.5">
                  {hotDeals.length > 0 && (
                    <button
                      onClick={() => shareText("الصفقات الساخنة", buildDealsCategoryShareText(hotDeals, "hot", "الصفقات الساخنة — قريبة من الإغلاق"))}
                      className="flex items-center gap-1 text-[12px] px-2 py-0.5 rounded-md bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/20 transition-colors"
                      title="مشاركة القائمة كاملة"
                    >
                      <Share2 className="w-3 h-3" /> مشاركة
                    </button>
                  )}
                  <span className="text-[12px] text-muted-foreground">{hotDeals.length}</span>
                </div>
              </div>
              {hotDeals.length === 0 ? <p className="text-[13px] text-muted-foreground px-2">لا توجد صفقات ساخنة حالياً</p> : (
                <div className="space-y-1.5">
                  {hotDeals.slice(0, 5).map(({ deal: d, intel }) => (
                    <DealRow key={d.id} deal={d} intel={intel} variant="hot" onRemind={remindTomorrow} />
                  ))}
                  {hotDeals.length > 5 && <p className="text-[12px] text-muted-foreground text-center pt-1">و {hotDeals.length - 5} أخرى — <Link href="/sales" className="text-orange-400 hover:underline">عرض الكل</Link></p>}
                </div>
              )}
            </div>

            {/* Warm — the forgotten high-ROI tier */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5"><CloudSun className="w-3.5 h-3.5" /> دافئة — منسية وقابلة للإحياء</p>
                <div className="flex items-center gap-1.5">
                  {warmDeals.length > 0 && (
                    <button
                      onClick={() => shareText("الصفقات الدافئة", buildDealsCategoryShareText(warmDeals, "warm", "الصفقات الدافئة — قابلة للإحياء"))}
                      className="flex items-center gap-1 text-[12px] px-2 py-0.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-400/20 transition-colors"
                      title="مشاركة القائمة كاملة"
                    >
                      <Share2 className="w-3 h-3" /> مشاركة
                    </button>
                  )}
                  <span className="text-[12px] text-muted-foreground">{warmDeals.length}</span>
                </div>
              </div>
              {warmDeals.length === 0 ? <p className="text-[13px] text-muted-foreground px-2">لا توجد صفقات دافئة</p> : (
                <div className="space-y-1.5">
                  {warmDeals.slice(0, 5).map(({ deal: d, intel }) => (
                    <DealRow key={d.id} deal={d} intel={intel} variant="warm" onRemind={remindTomorrow} />
                  ))}
                  {warmDeals.length > 5 && <p className="text-[12px] text-muted-foreground text-center pt-1">و {warmDeals.length - 5} أخرى — <Link href="/sales" className="text-amber-300 hover:underline">عرض الكل</Link></p>}
                </div>
              )}
            </div>

            {/* Cold / Stale */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-blue-400 flex items-center gap-1.5"><Snowflake className="w-3.5 h-3.5" /> باردة / راكدة</p>
                <div className="flex items-center gap-1.5">
                  {coldDeals.length > 0 && (
                    <button
                      onClick={() => shareText("الصفقات الباردة", buildDealsCategoryShareText(coldDeals, "cold", "الصفقات الباردة / الراكدة"))}
                      className="flex items-center gap-1 text-[12px] px-2 py-0.5 rounded-md bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20 transition-colors"
                      title="مشاركة القائمة كاملة"
                    >
                      <Share2 className="w-3 h-3" /> مشاركة
                    </button>
                  )}
                  <span className="text-[12px] text-muted-foreground">{coldDeals.length}</span>
                </div>
              </div>
              {coldDeals.length === 0 ? <p className="text-[13px] text-muted-foreground px-2">لا توجد صفقات راكدة</p> : (
                <div className="space-y-1.5">
                  {coldDeals.slice(0, 5).map(({ deal: d, intel }) => (
                    <DealRow key={d.id} deal={d} intel={intel} variant="cold" onRemind={remindTomorrow} />
                  ))}
                  {coldDeals.length > 5 && <p className="text-[12px] text-muted-foreground text-center pt-1">و {coldDeals.length - 5} أخرى — <Link href="/sales" className="text-blue-400 hover:underline">عرض الكل</Link></p>}
                </div>
              )}
            </div>
          </div>
          </div>
        )}
      </Section>
      )}

      {/* ─── 3b. Support Health (Tickets) ─── */}
      {show("supportHealth") && (
      <Section
        id="supportHealth"
        title="صحة الدعم"
        icon={<Headphones className="w-5 h-5 text-orange-400" />}
        badge={!loading ? (
          <span className="flex items-center gap-1">
            {supportHealth.urgentCount > 0 && <span className="text-[12px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400">🚨 {supportHealth.urgentCount}</span>}
            {supportHealth.overdueCount > 0 && <span className="text-[12px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400">⏰ {supportHealth.overdueCount}</span>}
            <span className="text-[12px] px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-400">{supportHealth.openCount} مفتوحة</span>
          </span>
        ) : undefined}
        isOpen={expandedSections.supportHealth !== false} onToggle={toggleSection}
      >
        {loading ? <Skeleton className="h-32 rounded-xl" /> : (
          <div className="space-y-4">
            {/* Stat cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-center">
                <AlertTriangle className="w-4 h-4 text-red-400 mx-auto mb-1" />
                <p className="text-xl font-bold text-red-400">{supportHealth.urgentCount}</p>
                <p className="text-[12px] text-muted-foreground">عاجلة مفتوحة</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
                <Clock className="w-4 h-4 text-amber-400 mx-auto mb-1" />
                <p className="text-xl font-bold text-amber-400">{supportHealth.overdueCount}</p>
                <p className="text-[12px] text-muted-foreground">متأخرة &gt; 3 أيام</p>
              </div>
              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-center">
                <UserX className="w-4 h-4 text-purple-400 mx-auto mb-1" />
                <p className="text-xl font-bold text-purple-400">{supportHealth.unassignedCount}</p>
                <p className="text-[12px] text-muted-foreground">بلا مسؤول</p>
              </div>
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-center">
                <Timer className="w-4 h-4 text-cyan-400 mx-auto mb-1" />
                <p className="text-xl font-bold text-cyan-400">{supportHealth.avgResponse > 0 ? `${supportHealth.avgResponse}د` : "—"}</p>
                <p className="text-[12px] text-muted-foreground">متوسط الاستجابة</p>
              </div>
            </div>

            {/* Today mini-stats */}
            <div className="flex items-center gap-4 text-[13px] text-muted-foreground border-y border-white/[0.04] py-2">
              <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-orange-400" /> جديد اليوم: <span className="font-bold text-foreground">{supportHealth.newToday}</span></span>
              <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> محلول اليوم: <span className="font-bold text-foreground">{supportHealth.resolvedToday}</span></span>
              <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-blue-400" /> إجمالي مفتوح: <span className="font-bold text-foreground">{supportHealth.openCount}</span></span>
            </div>

            {/* Overloaded agents */}
            {supportHealth.overloadedAgents.length > 0 && (
              <div className="rounded-xl bg-red-500/[0.05] border border-red-500/20 p-3">
                <p className="text-xs font-bold text-red-400 mb-2 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> وكلاء بحمل زائد</p>
                <div className="space-y-1">
                  {supportHealth.overloadedAgents.map(([agent, count]) => (
                    <div key={agent} className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/[0.02]">
                      <span className="text-[13px] text-foreground">{agent}</span>
                      <span className="text-[12px] px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-300 font-bold">{count} تذاكر مفتوحة</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Attention list */}
            <div>
              <p className="text-xs font-bold text-orange-400 mb-2 flex items-center gap-1.5"><Zap className="w-3.5 h-3.5" /> تذاكر تحتاج تدخّل</p>
              {supportHealth.attention.length === 0 ? (
                <p className="text-[13px] text-muted-foreground px-2 py-2">لا توجد تذاكر حرجة — الوضع ممتاز 👌</p>
              ) : (
                <div className="space-y-1.5">
                  {supportHealth.attention.slice(0, 6).map(({ ticket: t, reason, severity }) => {
                    const phone = sanitizePhone(t.client_phone);
                    const borderClr = severity === "high" ? "border-red-500/25 bg-red-500/[0.05]" : "border-amber-500/25 bg-amber-500/[0.04]";
                    const labelClr = severity === "high" ? "text-red-300" : "text-amber-300";
                    return (
                      <div key={t.id} className={`rounded-lg ${borderClr} border px-3 py-2.5`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-xs font-bold text-foreground truncate">{t.client_name}</p>
                              <span className={`text-[11px] px-1.5 py-0.5 rounded-full bg-white/[0.05] ${labelClr}`}>{t.priority}</span>
                              <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-white/[0.03] text-muted-foreground">{t.status}</span>
                            </div>
                            <p className="text-[13px] text-foreground/85 mt-1 line-clamp-2">{t.issue}</p>
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              <span className="text-[12px] text-muted-foreground">{t.assigned_agent_name || "بلا مسؤول"}</span>
                              <span className="text-[12px] text-muted-foreground">•</span>
                              <span className={`text-[12px] ${labelClr}`}>{reason}</span>
                            </div>
                          </div>
                        </div>
                        {/* Quick actions */}
                        <div className="flex items-center gap-1 mt-2 pt-2 border-t border-white/[0.04]">
                          {phone ? (
                            <a href={`tel:${phone}`} className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 transition-colors">
                              <Phone className="w-3 h-3" /> اتصل
                            </a>
                          ) : (
                            <span className="text-[12px] px-2 py-1 rounded-md bg-white/[0.03] text-muted-foreground/60 border border-white/[0.04]">بلا رقم</span>
                          )}
                          {phone && (
                            <a
                              href={whatsappLink(phone, `مرحبًا ${t.client_name}، بخصوص طلبكم لدى الدعم — نتابع معكم لحلّه بأسرع وقت.`)}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-green-500/10 hover:bg-green-500/20 text-green-400 border border-green-500/20 transition-colors"
                            >
                              <MessageCircle className="w-3 h-3" /> واتساب
                            </a>
                          )}
                          <Link
                            href="/support"
                            className="flex items-center gap-1 text-[12px] px-2 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-muted-foreground border border-white/[0.06] transition-colors mr-auto"
                          >
                            <ExternalLink className="w-3 h-3" /> فتح
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                  {supportHealth.attention.length > 6 && (
                    <p className="text-[12px] text-muted-foreground text-center pt-1">
                      و {supportHealth.attention.length - 6} أخرى — <Link href="/support" className="text-orange-400 hover:underline">عرض الكل</Link>
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </Section>
      )}

      {/* ─── 3. Renewal Health ─── */}
      {show("renewalHealth") && (
      <Section
        id="renewalHealth"
        title="صحة التجديدات"
        icon={<ShieldAlert className="w-5 h-5 text-sky-400" />}
        badge={!loading && renewalHealth.overdue.length > 0 ? <span className="text-[12px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400">{renewalHealth.overdue.length} متأخر</span> : undefined}
        isOpen={expandedSections.renewalHealth !== false} onToggle={toggleSection}
      >
        {loading ? <Skeleton className="h-32 rounded-xl" /> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
                <p className="text-xl font-bold text-emerald-400">{renewalHealth.completed}</p>
                <p className="text-[12px] text-muted-foreground">مكتمل</p>
              </div>
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-center">
                <p className="text-xl font-bold text-red-400">{renewalHealth.cancelled}</p>
                <p className="text-[12px] text-muted-foreground">ملغي ({renewalHealth.churnRate}%)</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
                <p className="text-xl font-bold text-amber-400">{renewalHealth.dueSoon.length}</p>
                <p className="text-[12px] text-muted-foreground">يستحق خلال 7 أيام</p>
              </div>
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-center">
                <p className="text-xl font-bold text-rose-400">{renewalHealth.overdue.length}</p>
                <p className="text-[12px] text-muted-foreground">متأخر</p>
              </div>
            </div>
            {renewalHealth.overdue.length > 0 && (
              <div>
                <p className="text-xs font-bold text-red-400 mb-2">⚠️ تجديدات متأخرة تحتاج تواصل فوري:</p>
                <div className="space-y-1.5">
                  {renewalHealth.overdue.slice(0, 5).map(r => (
                    <div key={r.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-red-500/[0.06] border border-red-500/15">
                      <div>
                        <p className="text-xs font-medium text-foreground">{r.customer_name}</p>
                        <p className="text-[12px] text-muted-foreground">{r.plan_name} · {r.assigned_rep || "—"}</p>
                      </div>
                      <div className="text-left">
                        <span className="text-xs font-bold text-red-400">{formatMoneyFull(r.plan_price)}</span>
                        {r.customer_phone && <p className="text-[12px] text-muted-foreground font-mono" dir="ltr">{r.customer_phone}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Section>
      )}

      {/* ─── 4. Today's Priorities ─── */}
      {show("priorities") && (
      <Section
        id="priorities"
        title="أولويات اليوم"
        icon={<Target className="w-5 h-5 text-red-400" />}
        badge={!loading ? <span className="text-[12px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400">{priorities.filter(p => p.urgency === "high").length} عاجل</span> : undefined}
        isOpen={expandedSections.priorities !== false} onToggle={toggleSection}
      >
        {loading ? <Skeleton className="h-40 rounded-xl" /> : priorities.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">لا توجد أولويات عاجلة — أداء ممتاز!</p>
        ) : (
          <div className="space-y-2">
            {priorities.map((p, i) => (
              <div key={i} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border ${URGENCY_STYLE[p.urgency]}`}>
                <span className="text-base">{p.icon}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-foreground">{p.title}</p>
                  <p className="text-[12px] text-muted-foreground">{p.detail}</p>
                </div>
                <span className={`text-[12px] font-bold px-2 py-0.5 rounded-full ${URGENCY_TEXT[p.urgency]} bg-white/5`}>{URGENCY_LABEL[p.urgency]}</span>
              </div>
            ))}
          </div>
        )}
      </Section>
      )}

      {/* ─── 5. 90-Day Goal Tracker ─── */}
      {show("goal90") && (
      <Section id="goal90" title="تتبع هدف الـ 90 يوم" icon={<BarChart3 className="w-5 h-5 text-cyan-400" />} isOpen={expandedSections.goal90 !== false} onToggle={toggleSection}>
        {loading ? <Skeleton className="h-24 rounded-xl" /> : (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground">المحقق: {formatMoneyFull(goal90.total)} من {formatMoneyFull(GOAL_90DAY)}</span>
              <span className={`text-sm font-bold ${goal90.pct >= 100 ? "text-emerald-400" : goal90.pct >= 70 ? "text-cyan-400" : "text-amber-400"}`}>{goal90.pct}%</span>
            </div>
            <div className="h-4 bg-white/[0.04] rounded-full overflow-hidden mb-3">
              <div
                className={`h-full rounded-full transition-all duration-700 ${goal90.pct >= 100 ? "bg-gradient-to-l from-emerald-400 to-emerald-600" : goal90.pct >= 70 ? "bg-gradient-to-l from-cyan-400 to-cyan-600" : "bg-gradient-to-l from-amber-400 to-amber-600"}`}
                style={{ width: `${Math.min(goal90.pct, 100)}%` }}
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                <p className="text-sm font-bold text-foreground">{formatMoneyFull(goal90.remaining)}</p>
                <p className="text-[12px] text-muted-foreground">المتبقي</p>
              </div>
              <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                <p className="text-sm font-bold text-foreground">{goal90.daysLeft}</p>
                <p className="text-[12px] text-muted-foreground">يوم متبقي</p>
              </div>
              <div className="text-center p-2 rounded-lg bg-white/[0.03]">
                <p className="text-sm font-bold text-foreground">{goal90.closedDeals}</p>
                <p className="text-[12px] text-muted-foreground">صفقة مغلقة</p>
              </div>
            </div>
          </div>
        )}
      </Section>
      )}

      {/* ─── 7. Quick Tasks (< 15 min) ─── */}
      {show("quickTasks") && (
      <Section
        id="quickTasks"
        title="مهام سريعة (أقل من 15 دقيقة)"
        icon={<Clock className="w-5 h-5 text-amber-400" />}
        badge={quickTasks.length > 0 ? <span className="text-[12px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400">{quickTasks.filter(t => t.done).length}/{quickTasks.length}</span> : undefined}
        isOpen={expandedSections.quickTasks !== false} onToggle={toggleSection}
      >
        <div className="space-y-3">
          <p className="text-[12px] text-amber-400/70">مهام تحتاج إجراء فوري ولا تستغرق أكثر من 15 دقيقة — أنجزها الحين!</p>
          <div className="flex gap-2">
            <input
              value={newQuickTask}
              onChange={e => setNewQuickTask(e.target.value)}
              onKeyDown={e => e.key === "Enter" && addQuickTask()}
              placeholder="رد على إيميل، اتصال سريع، مراجعة مستند..."
              className="flex-1 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:border-amber-500/50"
            />
            <Button size="sm" onClick={addQuickTask} disabled={!newQuickTask.trim()} className="bg-amber-600 hover:bg-amber-500 border-0 text-black">
              إضافة
            </Button>
          </div>
          {quickTasks.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">لا توجد مهام سريعة — أضف مهام تنجزها بسرعة</p>
          ) : (
            <div className="space-y-1.5">
              {quickTasks.map(t => (
                <div key={t.id} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border transition-all ${t.done ? "bg-emerald-500/[0.04] border-emerald-500/15" : "bg-amber-500/[0.03] border-amber-500/10"}`}>
                  <button onClick={() => toggleQuickTask(t.id)} className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-all ${t.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-amber-500/40 hover:border-amber-500/70"}`}>
                    {t.done && <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                  </button>
                  <Clock className={`w-3.5 h-3.5 shrink-0 ${t.done ? "text-muted-foreground" : "text-amber-400/60"}`} />
                  <span className={`flex-1 text-xs ${t.done ? "line-through text-muted-foreground" : "text-foreground"}`}>{t.text}</span>
                  <button onClick={() => removeQuickTask(t.id)} className="text-muted-foreground hover:text-red-400 text-xs transition-colors">✕</button>
                </div>
              ))}
            </div>
          )}
          {quickTasks.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="flex-1 h-2 bg-white/[0.04] rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-l from-amber-400 to-amber-600 rounded-full transition-all" style={{ width: `${Math.round((quickTasks.filter(t => t.done).length / quickTasks.length) * 100)}%` }} />
              </div>
              {quickTasks.every(t => t.done) && <span className="text-[12px] text-emerald-400 font-bold">ممتاز!</span>}
            </div>
          )}
        </div>
      </Section>
      )}

      {/* ─── 8. Interactive Tasks ─── */}
      {show("tasks") && (
      <Section
        id="tasks"
        title="مهام اليوم"
        icon={<CheckSquare className="w-5 h-5 text-indigo-400" />}
        badge={tasks.length > 0 ? <span className="text-[12px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400">{tasks.filter(t => t.done).length}/{tasks.length}</span> : undefined}
        isOpen={expandedSections.tasks !== false} onToggle={toggleSection}
      >
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              value={newTask}
              onChange={e => setNewTask(e.target.value)}
              onKeyDown={e => e.key === "Enter" && addTask()}
              placeholder="أضف مهمة جديدة..."
              className="flex-1 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:border-indigo-500/50"
            />
            <Button size="sm" onClick={addTask} disabled={!newTask.trim()} className="bg-indigo-600 hover:bg-indigo-500 border-0">
              إضافة
            </Button>
          </div>
          {tasks.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">لا توجد مهام — أضف مهام يومك</p>
          ) : (
            <div className="space-y-1.5">
              {tasks.map(t => (
                <div key={t.id} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border transition-all ${t.done ? "bg-emerald-500/[0.04] border-emerald-500/15" : "bg-white/[0.02] border-white/[0.06]"}`}>
                  <button onClick={() => toggleTask(t.id)} className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-all ${t.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-muted-foreground/30 hover:border-indigo-500/50"}`}>
                    {t.done && <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                  </button>
                  <span className={`flex-1 text-xs ${t.done ? "line-through text-muted-foreground" : "text-foreground"}`}>{t.text}</span>
                  <button onClick={() => removeTask(t.id)} className="text-muted-foreground hover:text-red-400 text-xs transition-colors">✕</button>
                </div>
              ))}
            </div>
          )}
          {tasks.length > 0 && (
            <div className="h-2 bg-white/[0.04] rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-l from-indigo-400 to-indigo-600 rounded-full transition-all" style={{ width: `${Math.round((tasks.filter(t => t.done).length / tasks.length) * 100)}%` }} />
            </div>
          )}
        </div>
      </Section>
      )}

      {/* ─── 9. Employee Attendance ─── */}
      {show("attendance") && (
      <Section
        id="attendance"
        title="سجل الموظفين"
        icon={<LogIn className="w-5 h-5 text-violet-400" />}
        badge={(() => {
          const mn = (a: string | undefined, b: string) => { if (!a) return false; const x = a.trim(), y = b.trim(); return x === y || x.includes(y) || y.includes(x); };
          const pLogs = activityLogs.filter(l => matchPeriod(l.created_at, attendancePeriod));
          const pLogins = loginLogs.filter(l => matchPeriod(l.login_at, attendancePeriod));
          const activeCount = employees.filter(e => e.status === "نشط").filter(emp => {
            const hasAction = pLogs.some(l => mn(l.user_name, emp.name));
            const hasLogin = pLogins.some(l => mn(l.user_name, emp.name));
            return hasAction || hasLogin;
          }).length;
          return activeCount > 0 ? <span className="text-[12px] px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-400">{activeCount} نشط</span> : undefined;
        })()}
        isOpen={expandedSections.attendance !== false} onToggle={toggleSection}
      >
        {(() => {
          const activeEmps = employees.filter(e => e.status === "نشط");

          const matchName = (logName: string | undefined, empName: string) => {
            if (!logName) return false;
            const a = logName.trim();
            const b = empName.trim();
            return a === b || a.includes(b) || b.includes(a);
          };

          const periodLogs = activityLogs.filter(l => matchPeriod(l.created_at, attendancePeriod));
          const periodLogins = loginLogs.filter(l => matchPeriod(l.login_at, attendancePeriod));

          const empSummary = activeEmps.map(emp => {
            const lastLogin = periodLogins.find(l => matchName(l.user_name, emp.name));
            const lastAction = periodLogs.find(l => matchName(l.user_name, emp.name));
            const actionCount = periodLogs.filter(l => matchName(l.user_name, emp.name)).length;
            const lastSeenDate = [lastAction?.created_at, lastLogin?.login_at].filter(Boolean).sort().pop();
            return { emp, lastLogin, lastAction, lastSeenDate, actionCount };
          }).sort((a, b) => {
            const aTime = a.lastSeenDate || "0";
            const bTime = b.lastSeenDate || "0";
            return bTime.localeCompare(aTime);
          });

          const activeInPeriod = empSummary.filter(e => e.lastSeenDate).length;
          const withActions = empSummary.filter(e => e.actionCount > 0).length;
          const inactive = empSummary.length - activeInPeriod;

          const loginGroups: { date: string; logins: UserLoginLog[] }[] = [];
          const loginMap = new Map<string, UserLoginLog[]>();
          for (const l of periodLogins.slice(0, 200)) {
            const key = toLocalDateStr(l.login_at);
            if (!loginMap.has(key)) loginMap.set(key, []);
            loginMap.get(key)!.push(l);
          }
          for (const [date, logins] of loginMap) {
            loginGroups.push({ date, logins });
          }

          const isMobile = (ua?: string) => ua && /mobile|android|iphone/i.test(ua);

          // Most active employee by period action count
          const empActionRanking = empSummary
            .map(e => ({ name: e.emp.name, role: e.emp.role, count: e.actionCount }))
            .filter(e => e.count > 0)
            .sort((a, b) => b.count - a.count);
          const mostActive = empActionRanking[0];

          const periodLabels = { today: "اليوم", yesterday: "أمس", week: "الأسبوع", month: "الشهر" } as const;

          return (
            <div className="space-y-4">
              {/* Period Filter */}
              <div className="flex flex-wrap gap-2">
                {(["today", "yesterday", "week", "month"] as const).map(p => (
                  <button
                    key={p}
                    onClick={() => setAttendancePeriod(p)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                      attendancePeriod === p
                        ? "bg-violet-500/15 text-violet-400 border border-violet-500/25"
                        : "bg-white/[0.04] text-muted-foreground hover:text-foreground border border-white/[0.06]"
                    }`}
                  >
                    {periodLabels[p]}
                  </button>
                ))}
              </div>

              {/* Summary Stats */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg bg-violet-500/[0.06] border border-violet-500/15 p-3 text-center">
                  <p className="text-xl font-bold text-foreground">{activeInPeriod}</p>
                  <p className="text-[12px] text-muted-foreground">نشط</p>
                </div>
                <div className="rounded-lg bg-emerald-500/[0.06] border border-emerald-500/15 p-3 text-center">
                  <p className="text-xl font-bold text-emerald-400">{withActions}</p>
                  <p className="text-[12px] text-muted-foreground">سوّى إجراءات</p>
                </div>
                <div className="rounded-lg bg-red-500/[0.06] border border-red-500/15 p-3 text-center">
                  <p className="text-xl font-bold text-red-400">{inactive}</p>
                  <p className="text-[12px] text-muted-foreground">غير نشط</p>
                </div>
              </div>

              {/* Most Active Employee */}
              {mostActive && (
                <div className="rounded-xl bg-gradient-to-l from-amber-500/[0.08] to-emerald-500/[0.06] border border-amber-500/20 p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-lg">
                      🏆
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[12px] text-amber-400 font-bold">الأكثر نشاطاً — {periodLabels[attendancePeriod]}</p>
                      <p className="text-sm font-bold text-foreground">{mostActive.name}</p>
                      {mostActive.role && <p className="text-[12px] text-muted-foreground">{mostActive.role}</p>}
                    </div>
                    <div className="text-left shrink-0">
                      <p className="text-xl font-bold text-amber-400">{mostActive.count}</p>
                      <p className="text-[11px] text-muted-foreground">إجراء</p>
                    </div>
                  </div>
                  {empActionRanking.length > 1 && (
                    <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-white/[0.06]">
                      {empActionRanking.slice(1, 4).map((e, i) => (
                        <div key={e.name} className="flex items-center gap-1.5 bg-white/[0.04] rounded-lg px-2.5 py-1.5 border border-white/[0.06]">
                          <span className="text-[12px] text-muted-foreground">{i + 2}.</span>
                          <span className="text-[13px] font-bold text-foreground">{e.name}</span>
                          <span className="text-[12px] text-muted-foreground">{e.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Employee Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {empSummary.map(({ emp, lastLogin, lastAction, lastSeenDate, actionCount }) => {
                  const statusColor = lastSeenDate ? (actionCount > 0 ? "bg-emerald-400" : "bg-amber-400") : "bg-red-400";

                  return (
                    <div key={emp.id} className="rounded-xl bg-white/[0.02] border border-white/[0.06] p-3.5 space-y-2">
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          <div className="w-10 h-10 rounded-full bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 font-bold text-sm">
                            {emp.name.charAt(0)}
                          </div>
                          <span className={`absolute -bottom-0.5 -left-0.5 w-3 h-3 rounded-full border-2 border-background ${statusColor}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-foreground truncate">{emp.name}</p>
                          {emp.role && <p className="text-[12px] text-muted-foreground">{emp.role}</p>}
                        </div>
                        {lastLogin && isMobile(lastLogin.user_agent) ? (
                          <Smartphone className="w-3.5 h-3.5 text-muted-foreground/50" />
                        ) : lastLogin ? (
                          <Monitor className="w-3.5 h-3.5 text-muted-foreground/50" />
                        ) : null}
                      </div>

                      <div className="space-y-1 text-[12px]">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-emerald-400" />
                          <span className="text-muted-foreground">آخر نشاط:</span>
                          <span className={`font-medium ${lastSeenDate ? "text-foreground" : "text-red-400"}`}>
                            {lastSeenDate ? formatTimeAgo(lastSeenDate) : "لا يوجد نشاط"}
                          </span>
                        </div>
                        {lastLogin && (
                          <div className="flex items-center gap-1.5">
                            <LogIn className="w-3 h-3 text-violet-400" />
                            <span className="text-muted-foreground">آخر دخول:</span>
                            <span className="font-medium text-foreground">
                              {formatTimeAgo(lastLogin.login_at)}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5">
                          <Activity className="w-3 h-3 text-amber-400" />
                          <span className="text-muted-foreground">آخر إجراء:</span>
                          {lastAction ? (
                            <span className="text-foreground font-medium truncate">
                              {lastAction.section_label} — {lastAction.entity_title || lastAction.details?.slice(0, 30)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/50">لا يوجد</span>
                          )}
                        </div>
                        {lastAction && (
                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3 h-3 text-muted-foreground/50" />
                            <span className="text-muted-foreground">{formatTimeAgo(lastAction.created_at)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Login Timeline */}
              {loginGroups.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                    <LogIn className="w-3.5 h-3.5 text-violet-400" />
                    سجل الدخول
                  </h4>
                  {loginGroups.map(({ date, logins }) => (
                    <div key={date} className="space-y-1.5">
                      <p className="text-[13px] font-bold text-muted-foreground">{formatDateGroupSec(date)}</p>
                      {logins.map(l => (
                        <div key={l.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/20 transition-colors">
                          <div className="w-2 h-2 rounded-full bg-violet-400 shrink-0" />
                          <div className="w-7 h-7 rounded-full bg-violet-500/10 border border-violet-500/15 flex items-center justify-center text-violet-400 text-[12px] font-bold shrink-0">
                            {l.user_name.charAt(0)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-foreground">{l.user_name}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              {isMobile(l.user_agent) ? (
                                <span className="text-[11px] text-muted-foreground flex items-center gap-0.5"><Smartphone className="w-2.5 h-2.5" /> جوال</span>
                              ) : (
                                <span className="text-[11px] text-muted-foreground flex items-center gap-0.5"><Monitor className="w-2.5 h-2.5" /> كمبيوتر</span>
                              )}
                            </div>
                          </div>
                          <span className="text-[13px] text-muted-foreground whitespace-nowrap shrink-0">
                            {formatTimeAgo(l.login_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {loginLogs.length === 0 && activityLogs.length === 0 && (
                <div className="text-center py-6">
                  <LogIn className="w-8 h-8 text-muted-foreground/20 mx-auto mb-2" />
                  <p className="text-xs text-muted-foreground">لا توجد سجلات</p>
                </div>
              )}
            </div>
          );
        })()}
      </Section>
      )}

      {/* ─── زيارات صفحة العرض (تتبّع — أسفل) ─── */}
      {show("offerVisits") && (
      <Section id="offerVisits" title="زيارات صفحة العرض" icon={<Eye className="w-5 h-5 text-cyan-400" />} isOpen={expandedSections.offerVisits === true} onToggle={toggleSection}>
        <OfferVisitsPanel />
      </Section>
      )}

      {/* ─── 7. AI Analysis Result ─── */}
      {!embedded && (aiAnalysis || aiLoading) && (
        <div className="cc-card rounded-xl p-5 border border-violet-500/20 bg-gradient-to-l from-violet-500/[0.04] to-transparent">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-5 h-5 text-violet-400" />
            <h3 className="text-sm font-bold text-foreground">التحليل الذكي</h3>
            {aiLoading && <Loader2 className="w-4 h-4 text-violet-400 animate-spin" />}
          </div>
          <div className="text-xs text-foreground/90 leading-relaxed whitespace-pre-wrap">
            {aiAnalysis || "جاري التحليل..."}
          </div>
        </div>
      )}

      {/* ملخص العميل — يُفتح من البوصلة */}
      <ClientProfilePanel
        open={!!profileQuery}
        initialQuery={profileQuery ?? undefined}
        onClose={() => setProfileQuery(null)}
      />
    </div>
  );
}
