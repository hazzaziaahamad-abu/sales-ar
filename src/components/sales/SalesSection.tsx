"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Deal, Marketer, Package, Employee, EmployeeTask } from "@/types";
import { triggerSaleCelebration } from "@/components/layout/sale-celebration";
import { fetchDeals, createDeal, updateDeal, deleteDeal, fetchMarketers, createFollowUpNote, fetchRecentFollowUpNotes, fetchPackages, fetchQuoteCommitments, addQuoteCommitment, removeQuoteCommitment, fetchEmployees, fetchEmployeeTasks, createEmployeeTask, createDealKpiStages, upsertDailyGoal, fetchDailyGoals, pingPresence, fetchPresence, fetchTargetedDealIds, fetchDealLastManualNoteAt, fetchDealIdsWithCallMentions, addDealToTargeting, removeDealFromTargeting, fetchDealPhones, fetchRenewalPhones, type DealPhoneRow, type RenewalPhoneRow } from "@/lib/supabase/db";
import { checkDealsForFollowUp, buildFollowUpTask, type FollowUpAction } from "@/lib/auto-followup";
import { StarEmployeeCard, Leaderboard } from "@/components/star-employee";
import { AssignTaskModal } from "@/components/tasks/AssignTaskModal";
import { MyCallRequests } from "@/components/tasks/MyCallRequests";
import { useAuth } from "@/lib/auth-context";
import { useTopbarControls } from "@/components/layout/topbar-context";
import { STAGES, SOURCES, SOURCE_COLORS, PLANS, CAMPAIGN_SOURCES, campaignMonthLabel, campaignMonthOptions } from "@/lib/utils/constants";

import SalesKPIsView from "@/components/SalesKPIsView";
import { revenueCutoff, visibleAmount } from "@/lib/revenue-visibility";
import { formatMoney, formatMoneyFull, formatDate, formatPhone, todayLocal, dateToLocal, dateToTimestamp, saudiTimestamp, tableDateBounds } from "@/lib/utils/format";
import { FollowUpLogButton } from "@/components/follow-up-log";
import { WatchlistPinButton } from "@/components/watchlist-pin-button";
import { ClientProfilePanel } from "@/components/client-profile-panel";
import { UrgentFollowupBanner } from "@/components/urgent-followup/urgent-followup-banner";
import { MyDayLink } from "@/components/my-day/my-day-link";
import { autoCreateRenewalFromDeal } from "@/lib/entity-completion";
import { AchievementSummary } from "@/components/achievement-summary";
import SalesKPIDashboard from "@/components/sales/SalesKPIDashboard";
import { isSupportSalesMerged } from "@/lib/sales-merge";
import { phoneKey } from "@/lib/client-meetings";
import { rulesApply, needsValue, missingValueFields, valueRuleMessage, isAdvancedWithoutValue, isOpenDealStage, dealIssues, hasNameLetters, nameRequired, NAME_RULE_MESSAGE, normalizePhone, isLostStage, LOST_DEAL_STAGES, LOSS_REASONS, OTHER_REASON, reasonError, reasonLabel } from "@/lib/deal-rules";
import { DataIssuesNotice } from "@/components/data-issues/data-issues-notice";
import { useSalesKpiTargets } from "@/lib/sales-kpi-targets";
import { dealPaymentDay, isCompletedWithoutPaymentDate } from "@/lib/sales-metrics";
import { getKpiStatus, KPI_STATUS_STYLES } from "@/lib/utils/constants";
import { StatCard } from "@/components/ui/stat-card";
import { KPICard } from "@/components/ui/kpi-card";
import { ColorBadge } from "@/components/ui/color-badge";
import { BarChart } from "@/components/ui/bar-chart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TrendingUp,
  Plus,
  Pencil,
  Trash2,
  CheckCircle,
  Clock,
  Settings,
  MessageSquare,
  Phone,
  Target,
  BarChart3,
  RefreshCw,
  Heart,
  ArrowLeft,
  BookOpen,
  FlaskConical,
  XCircle,
  SquareCheck,
  Download,
  Share2,
  UserPlus,
  User,
  ThumbsUp,
  Bell,
  AlertTriangle,
  PhoneCall,
  ChevronDown,
  Tag,
  Layers,
  Megaphone,
} from "lucide-react";
import MeetingPlanButton from "@/components/sales/MeetingPlanButton";

/* ─── Deal health score ─── */
function getDealHealthScore(deal: { stage: string; updated_at: string; deal_date?: string | null; last_contact?: string | null; created_at: string }): { icon: string; label: string; color: string } {
  if (deal.stage === "مكتملة") return { icon: "✅", label: "مكتمل", color: "text-cc-green" };
  if (deal.stage === "مرفوض مع سبب" || deal.stage === "كنسل التجربة" || deal.stage === "غير مهتم") return { icon: "⚫", label: "خسارة", color: "text-muted-foreground" };
  const ref = deal.last_contact || deal.deal_date;
  const daysSince = ref ? Math.floor((Date.now() - new Date(ref).getTime()) / 86400000) : 99;
  const dateBase = deal.deal_date || deal.created_at;
  const dealAge = Math.floor((Date.now() - new Date(dateBase).getTime()) / 86400000);
  if (deal.stage === "تجريبي" && dealAge > 14) return { icon: "🔴", label: "تجريبي متأخر", color: "text-cc-red" };
  if (deal.stage === "تجريبي" && dealAge > 7) return { icon: "🟡", label: "يحتاج متابعة", color: "text-amber" };
  if (daysSince >= 7) return { icon: "🔴", label: "صامت 7+ أيام", color: "text-cc-red" };
  if (daysSince >= 3) return { icon: "🟡", label: "يحتاج تواصل", color: "text-amber" };
  if (deal.stage === "انتظار الدفع") return { icon: "🟡", label: "ينتظر الدفع", color: "text-amber" };
  return { icon: "🟢", label: "بخير", color: "text-cc-green" };
}

/* ─── Stage badge color mapping ─── */
const STAGE_BADGE_COLOR: Record<string, "green" | "amber" | "purple" | "cyan" | "red" | "blue"> = {
  "قيد التواصل": "cyan",
  "عميل جديد": "blue",
  "تفاوض": "purple",
  "تجهيز": "cyan",
  "انتظار الدفع": "amber",
  "مكتملة": "green",
  "تاجيل": "blue",
  "اعادة الاتصال في وقت اخر": "amber",
  "تجريبي": "purple",
  "كنسل التجربة": "red",
  "مرفوض مع سبب": "red",
  "استهداف خاطئ": "red",
  "تم إرسال العرض": "purple",
  "غير مهتم": "red",
  "غير متجاوب": "amber",
};

/* ─── Stage summary config ─── */
const STAGE_SUMMARY: { stage: string; color: "green" | "amber" | "cyan" | "purple" | "blue" | "red"; icon: React.ReactNode; hint?: string }[] = [
  { stage: "مكتملة", color: "green" as const, icon: <CheckCircle className="w-4 h-4 text-cc-green" /> },
  { stage: "انتظار الدفع", color: "amber" as const, icon: <Clock className="w-4 h-4 text-amber" />, hint: "باقي خطوة بسيطة ويدفع العميل… تابع" },
  { stage: "تجهيز", color: "cyan" as const, icon: <Settings className="w-4 h-4 text-cyan" />, hint: "جهّز حساب العميل بسرعة وسلّمه جاهز، كل يوم تأخير يبرّد حماسه" },
  { stage: "تفاوض", color: "purple" as const, icon: <MessageSquare className="w-4 h-4 text-cc-purple" />, hint: "لا تترك العميل فترة بدون تواصل، خلك متواصل وخذ منه رد واضح" },
  { stage: "تجريبي", color: "blue" as const, icon: <FlaskConical className="w-4 h-4 text-cc-blue" />, hint: "تأكد إن التجربة أفضل نسخة مبهرة للعميل تشد انتباهه، وعلّمه على كل شي" },
  { stage: "كنسل التجربة", color: "red" as const, icon: <XCircle className="w-4 h-4 text-cc-red" />, hint: "اسأل العميل وش اللي ما عجبه، سبب الإلغاء فرصة ترجعه أو تحسّن التجربة الجاية" },
  { stage: "مرفوض مع سبب", color: "red" as const, icon: <XCircle className="w-4 h-4 text-cc-red" /> },
];

/* ─── «الصفقات الفعلية» بجانب عدد قائمة الصفقات ─── */
// محاولات اتصال لا تُحتسب صفقة فعلية
const NON_ACTUAL_STAGES = new Set(["اعادة الاتصال في وقت اخر", "استهداف خاطئ", "غير متجاوب"]);
// صفقات منتهية لا تحتاج متابعة في السجل
const CLOSED_STAGES = new Set(["مكتملة", "مرفوض مع سبب", "استهداف خاطئ", "كنسل التجربة", "غير مهتم", "غير متجاوب"]);
const BREAKDOWN_ACTUAL = "__actual";
const BREAKDOWN_NON_ACTUAL = "__non_actual";
const STAGE_TEXT_COLOR: Record<string, string> = {
  green: "text-cc-green", amber: "text-amber", purple: "text-cc-purple", cyan: "text-cyan", red: "text-cc-red", blue: "text-cc-blue",
};

/* ─── Daily focus / stage boxes ─── */
const STAGE_BOX_COLORS = {
  cyan:   { card: "hover:border-cyan/30 hover:bg-cyan/[0.06]",           active: "bg-cyan/15 border-cyan/40 ring-1 ring-cyan/30",               num: "text-cyan" },
  purple: { card: "hover:border-cc-purple/30 hover:bg-cc-purple/[0.06]", active: "bg-cc-purple/15 border-cc-purple/40 ring-1 ring-cc-purple/30", num: "text-cc-purple" },
  blue:   { card: "hover:border-cc-blue/30 hover:bg-cc-blue/[0.06]",     active: "bg-cc-blue/15 border-cc-blue/40 ring-1 ring-cc-blue/30",       num: "text-cc-blue" },
  amber:  { card: "hover:border-amber/30 hover:bg-amber/[0.06]",         active: "bg-amber/15 border-amber/40 ring-1 ring-amber/30",             num: "text-amber" },
  green:  { card: "hover:border-cc-green/30 hover:bg-cc-green/[0.06]",   active: "bg-cc-green/15 border-cc-green/40 ring-1 ring-cc-green/30",     num: "text-cc-green" },
  red:    { card: "hover:border-cc-red/30 hover:bg-cc-red/[0.06]",       active: "bg-cc-red/15 border-cc-red/40 ring-1 ring-cc-red/30",           num: "text-cc-red" },
};

type StageBox = { key: string; icon: string; label: string; color: keyof typeof STAGE_BOX_COLORS; sublabel: string };

// المبيعات المكتبية: نبقي على الصناديق الثلاثة الأساسية.
const OFFICE_STAGE_BOXES: StageBox[] = [
  { key: "انتظار الدفع", icon: "💳", label: "ينتظر الدفع", color: "amber", sublabel: "اجمع الفلوس اليوم!" },
  { key: "تفاوض", icon: "🤝", label: "قيد التفاوض", color: "purple", sublabel: "أقنعهم اليوم!" },
  { key: "تجريبي", icon: "🧪", label: "في التجربة", color: "blue", sublabel: "تابع رضا العميل" },
  { key: "غير مهتم", icon: "🙅", label: "غير مهتم", color: "red", sublabel: "اعرف السبب" },
  { key: "غير متجاوب", icon: "📵", label: "غير متجاوب", color: "amber", sublabel: "جرّب قناة ثانية" },
];

// مبيعات الدعم: نعرض كل مراحل الصفقة كصناديق قابلة للفلترة.
const SUPPORT_STAGE_BOXES: StageBox[] = [
  { key: "قيد التواصل", icon: "📞", label: "قيد التواصل", color: "cyan", sublabel: "تابع معهم" },
  { key: "عميل جديد", icon: "🆕", label: "عميل جديد", color: "blue", sublabel: "ابدأ التواصل" },
  { key: "تم إرسال العرض", icon: "📤", label: "تم إرسال العرض", color: "purple", sublabel: "تابع الرد" },
  { key: "تفاوض", icon: "🤝", label: "قيد التفاوض", color: "purple", sublabel: "أقنعهم اليوم!" },
  { key: "تجهيز", icon: "⚙️", label: "تجهيز", color: "cyan", sublabel: "جهّز وسلّم" },
  { key: "انتظار الدفع", icon: "💳", label: "ينتظر الدفع", color: "amber", sublabel: "اجمع الفلوس اليوم!" },
  { key: "تجريبي", icon: "🧪", label: "في التجربة", color: "blue", sublabel: "تابع رضا العميل" },
  { key: "اعادة الاتصال في وقت اخر", icon: "🔁", label: "إعادة اتصال", color: "amber", sublabel: "لا تنساهم" },
  { key: "تاجيل", icon: "⏸️", label: "مؤجلة", color: "blue", sublabel: "راجعها لاحقاً" },
  { key: "مكتملة", icon: "✅", label: "مكتملة", color: "green", sublabel: "مبروك! 🎉" },
  { key: "كنسل التجربة", icon: "❌", label: "كنسل التجربة", color: "red", sublabel: "افهم السبب" },
  { key: "مرفوض مع سبب", icon: "🚫", label: "مرفوض", color: "red", sublabel: "حلّل الخسارة" },
  { key: "استهداف خاطئ", icon: "🎯", label: "استهداف خاطئ", color: "red", sublabel: "" },
  { key: "غير مهتم", icon: "🙅", label: "غير مهتم", color: "red", sublabel: "اعرف السبب" },
  { key: "غير متجاوب", icon: "📵", label: "غير متجاوب", color: "amber", sublabel: "جرّب قناة ثانية" },
];

/* ─── Empty deal form shape ─── */
const EMPTY_FORM = {
  client_name: "",
  client_phone: "",
  deal_value: 0,
  assigned_rep_name: "",
  source: "حملة اعلانية",
  campaign_month: "",
  stage: "قيد التواصل",
  plan: "",
  deal_date: todayLocal(),
  probability: 50,
  marketer_name: "",
  category: "",
  notes: "",
  last_contact: todayLocal(),
  callback_date: "",
  close_date: "",
  loss_reason: "",
  loss_note: "",
};

export interface SalesPageProps {
  salesType: "office" | "support";
}


/* تاريخ احتساب الصفقة: المكتملة تُحتسب بتاريخ الدفع (close_date) — مثل الترقية التي أُضيفت سابقاً وأُكملت اليوم — وغيرها بتاريخ الصفقة */
function dealSaleDate(d: { stage: string; deal_date?: string | null; close_date?: string | null; created_at: string }): Date {
  if (d.stage === "مكتملة" && d.close_date) return new Date(d.close_date);
  return new Date(d.deal_date || d.created_at);
}
function dealSaleDateStr(d: { stage: string; deal_date?: string | null; close_date?: string | null; created_at: string }): string {
  if (d.stage === "مكتملة" && d.close_date) {
    try { return dateToLocal(new Date(d.close_date)); } catch { /* fall through */ }
  }
  return (d.deal_date || d.created_at || "").slice(0, 10);
}

/* حدود فترة بلوك «نجم الفترة + لوحة المتصدرين» — مطابقة تماماً لمنطق «ملخص الإنجازات» (تُفلتر حسب updated_at) */
function starPeriodBounds(filter: string, from?: string, to?: string): [Date, Date] | null {
  const now = new Date();
  let start: Date;
  let end = new Date(now);
  end.setHours(23, 59, 59, 999);
  if (filter === "اليوم") {
    start = new Date(now);
    start.setHours(0, 0, 0, 0);
  } else if (filter === "الأسبوع") {
    start = new Date(now);
    start.setDate(now.getDate() - now.getDay());
    start.setHours(0, 0, 0, 0);
  } else if (filter === "الشهر") {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
  } else if (filter === "الشهر الماضي") {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 0);
    end.setHours(23, 59, 59, 999);
  } else if (filter === "مخصص") {
    if (!from || !to) return null;
    start = new Date(from);
    start.setHours(0, 0, 0, 0);
    end = new Date(to + "T23:59:59");
  } else {
    return null;
  }
  return [start, end];
}

export function SalesSection({ salesType }: SalesPageProps) {
  const isOffice = salesType === "office";
  const { activeOrgId: orgId, user: authUser } = useAuth();
  // نحجز: «مبيعات الدعم» مدموجة هنا — صفحة واحدة باسم «المبيعات» وفيها ميزات الدعم (KPI)
  const mergedSales = isOffice && isSupportSalesMerged(orgId);
  const pageTitle = mergedSales ? "المبيعات" : isOffice ? "مبيعات المكتب" : "مبيعات الدعم";
  const pageDesc = mergedSales ? "متابعة المبيعات وخط الأنابيب" : isOffice ? "متابعة مبيعات المكتب وخط الأنابيب" : "متابعة مبيعات الدعم وخط الأنابيب";
  const clientCodePrefix = isOffice ? "S" : "D";
  const isAdmin = authUser?.isSuperAdmin || authUser?.roleName === "مدير" || authUser?.roleName === "admin";
  // المبالغ المجمّعة: الموظف يشوف آخر 3 شهور فقط (عدد الصفقات يبقى كامل)
  const isSuperAdminUser = !!authUser?.isSuperAdmin;
  const moneyCutoff = useMemo(() => revenueCutoff({ isSuperAdmin: isSuperAdminUser }), [isSuperAdminUser]);
  const dv = useCallback((d: Deal) => visibleAmount(d.deal_value, dealSaleDate(d), moneyCutoff), [moneyCutoff]);
  // نسخة للعرض فقط (لوحات المؤشرات) — لا تُستخدم للتعديل أو الحفظ
  const withVisibleAmounts = (list: Deal[]) => (moneyCutoff ? list.map((d) => ({ ...d, deal_value: dv(d) })) : list);
  const [deals, setDeals] = useState<Deal[]>([]);
  // البند 4: أهداف المؤشرات من «مركز مهام اليوم ← الأهداف»
  const kpiTargets = useSalesKpiTargets(orgId);
  // جوالات كل صفقات المنظمة (المكتب + الدعم) — لتنبيه «الرقم مسجل مسبقاً»
  const [allDealPhones, setAllDealPhones] = useState<DealPhoneRow[] | null>(null);
  const [dupConfirmOpen, setDupConfirmOpen] = useState(false);
  // البند 3: جوالات التجديدات (البحث عن التكرار يشمل التجديدات) + خطأ اسم المحل
  const [allRenewalPhones, setAllRenewalPhones] = useState<RenewalPhoneRow[] | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [packages, setPackages] = useState<Package[]>([]);
  const [marketers, setMarketers] = useState<Marketer[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [countdown, setCountdown] = useState({ h: 0, m: 0, s: 0, timeUp: false });

  useEffect(() => {
    function tick() {
      const now = new Date();
      const end = new Date(now);
      end.setHours(17, 0, 0, 0);
      const diff = Math.max(0, end.getTime() - now.getTime());
      setCountdown({
        h: Math.floor(diff / 3600000),
        m: Math.floor((diff % 3600000) / 60000),
        s: Math.floor((diff % 60000) / 1000),
        timeUp: diff === 0,
      });
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  /* modal state */
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [campaignError, setCampaignError] = useState(false);
  // البند 1: رسالة «الباقة والقيمة مطلوبة» عند الحفظ في مرحلة متقدمة
  const [valueError, setValueError] = useState<string | null>(null);
  // البند 2: نافذة «سبب الخسارة» تنفتح عند النقل لمرحلة خاسرة
  const [lossDialogOpen, setLossDialogOpen] = useState(false);
  const [lossError, setLossError] = useState<string | null>(null);

  /* delete confirmation */
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  /* team performance period filter */
  const [teamPerfFilter, setTeamPerfFilter] = useState<"اليوم" | "الأسبوع" | "الشهر" | "الشهر الماضي" | "الكل">("الشهر");

  /* rep deals drill-down modal */
  const [repDrillDown, setRepDrillDown] = useState<{ repName: string; mode: "all" | "closed" } | null>(null);

  /* assign task modal */
  const [assignDeal, setAssignDeal] = useState<Deal | null>(null);
  const [assignType, setAssignType] = useState<string | undefined>(undefined);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileQuery, setProfileQuery] = useState("");
  const searchParams = useSearchParams();

  const [profileNoteId, setProfileNoteId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const p = searchParams.get("profile");
    const n = searchParams.get("noteId");
    if (p) {
      setProfileQuery(p);
      setProfileNoteId(n || undefined);
      setProfileOpen(true);
    }
  }, [searchParams]);

  /* auto follow-up engine */
  const [followUpActions, setFollowUpActions] = useState<FollowUpAction[]>([]);
  const [existingTasks, setExistingTasks] = useState<EmployeeTask[]>([]);
  const [creatingFollowUpTask, setCreatingFollowUpTask] = useState<string | null>(null);
  const [dismissedFollowUps, setDismissedFollowUps] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const saved = localStorage.getItem(`followup_dismissed_${todayLocal()}`);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch { return new Set(); }
  });

  /* deals-table collapse — persisted per sales type */
  const dealsTableKey = `sales_deals_table_open_${salesType}`;
  const [dealsTableOpen, setDealsTableOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      const saved = localStorage.getItem(dealsTableKey);
      return saved === null ? true : saved === "1";
    } catch { return true; }
  });
  function toggleDealsTable() {
    // القائمة تفتح دايم على «كل المراحل» و«كل التصنيفات»
    if (!dealsTableOpen) {
      setStageFilter(null);
      setCategoryFilter(null);
      setSourceFilter(null);
    }
    setDealsTableOpen((prev) => {
      const next = !prev;
      try { localStorage.setItem(dealsTableKey, next ? "1" : "0"); } catch {}
      return next;
    });
  }

  /* daily target selection — persisted per day in localStorage */
  const salesTodayKey = `sales_daily_target_${salesType}_${todayLocal()}`;
  const [dailyTargetIds, setDailyTargetIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const saved = localStorage.getItem(salesTodayKey);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch { return new Set(); }
  });

  /* deals mirrored into قائمة الاستهداف for the current month (persistent, DB) */
  const [targetedDealIds, setTargetedDealIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    const now = new Date();
    fetchTargetedDealIds(now.getMonth() + 1, now.getFullYear(), salesType)
      .then((ids) => setTargetedDealIds(new Set(ids)))
      .catch(console.error);
  }, [salesType, orgId]);

  function toggleDailyTarget(deal: Deal) {
    const id = deal.id;
    const willAdd = !dailyTargetIds.has(id);
    setDailyTargetIds((prev) => {
      const next = new Set(prev);
      if (willAdd) next.add(id); else next.delete(id);
      localStorage.setItem(salesTodayKey, JSON.stringify([...next]));
      return next;
    });
    /* Mirror the selection into قائمة الاستهداف (persistent monthly list). */
    const now = new Date();
    const m = now.getMonth() + 1, y = now.getFullYear();
    setTargetedDealIds((prev) => {
      const next = new Set(prev);
      if (willAdd) next.add(id); else next.delete(id);
      return next;
    });
    (willAdd
      ? addDealToTargeting(deal, m, y, salesType, todayLocal())
      : removeDealFromTargeting(id, m, y)
    ).catch(console.error);
  }

  function selectAllVisible() {
    setDailyTargetIds((prev) => {
      const next = new Set(prev);
      filteredDeals.forEach((d) => next.add(d.id));
      localStorage.setItem(salesTodayKey, JSON.stringify([...next]));
      return next;
    });
  }

  function deselectAll() {
    setDailyTargetIds(new Set());
    localStorage.setItem(salesTodayKey, JSON.stringify([]));
  }

  /* ─── Follow-up (متابعة) selection ─── */
  const [followUpIds, setFollowUpIds] = useState<Set<string>>(new Set());
  const [showFollowUp, setShowFollowUp] = useState(false);

  function toggleFollowUp(id: string) {
    setFollowUpIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function selectAllFollowUp() {
    setFollowUpIds(new Set(nonCompletedDeals.map((d) => d.id)));
  }

  function clearFollowUp() {
    setFollowUpIds(new Set());
  }

  function getRecommendation(deal: Deal): { text: string; color: string; icon: string } {
    const daysSince = deal.deal_date ? Math.floor((Date.now() - new Date(deal.deal_date).getTime()) / 86400000) : 0;

    if (deal.stage === "انتظار الدفع") {
      return { text: "تذكير بالدفع — أرسل رسالة تذكير ودية للعميل", color: "text-amber", icon: "💳" };
    }
    if (deal.stage === "تفاوض" && deal.probability < 50) {
      return { text: "قدّم خصم خاص أو عرض محدود لتحفيز القرار", color: "text-cc-purple", icon: "🏷️" };
    }
    if (deal.stage === "تفاوض" && deal.probability >= 50) {
      return { text: "العميل مهتم — ركّز على إبراز القيمة وأرسل عرض سعر نهائي", color: "text-cc-purple", icon: "📋" };
    }
    if (deal.stage === "تجريبي") {
      return { text: "تابع تجربة العميل واسأل عن رأيه ومدى رضاه", color: "text-cc-blue", icon: "🧪" };
    }
    if (deal.stage === "تجهيز") {
      return { text: "أسرع في التجهيز وأبلغ العميل بالتقدم", color: "text-cyan", icon: "⚙️" };
    }
    if (daysSince > 14 && deal.stage === "قيد التواصل") {
      return { text: "مضى أكثر من أسبوعين — اتصل بالعميل مباشرة أو قدّم عرض جديد", color: "text-cc-red", icon: "🔥" };
    }
    if (daysSince > 7 && deal.stage === "قيد التواصل") {
      return { text: "لم يتم التواصل منذ أسبوع — أرسل رسالة متابعة", color: "text-amber", icon: "📱" };
    }
    if (deal.deal_value >= 500) {
      return { text: "صفقة ذات قيمة عالية — أعطها أولوية قصوى", color: "text-cyan", icon: "⭐" };
    }
    return { text: "تواصل مع العميل واستفسر عن احتياجاته", color: "text-muted-foreground", icon: "📞" };
  }

  function buildFollowUpReport() {
    const followUpDeals = deals.filter((d) => followUpIds.has(d.id));
    const todayStr = new Date().toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    let report = `📋 قائمة متابعة العملاء\n`;
    report += `📅 ${todayStr}\n`;
    report += `${"─".repeat(35)}\n`;
    report += `📊 عدد العملاء: ${followUpDeals.length}\n`;
    report += `💰 إجمالي القيمة: ${followUpDeals.reduce((s, d) => s + dv(d), 0).toLocaleString()} ر.س\n\n`;
    followUpDeals.forEach((d, i) => {
      const rec = getRecommendation(d);
      report += `${i + 1}. ${d.client_name}\n`;
      report += `   المرحلة: ${d.stage} | القيمة: ${d.deal_value.toLocaleString()} ر.س\n`;
      report += `   ${rec.icon} التوصية: ${rec.text}\n`;
      if (d.assigned_rep_name) report += `   المسؤول: ${d.assigned_rep_name}\n`;
      report += `\n`;
    });
    return report;
  }

  async function shareFollowUpReport() {
    const report = buildFollowUpReport();
    if (navigator.share) {
      try { await navigator.share({ title: "قائمة متابعة العملاء", text: report }); }
      catch { await navigator.clipboard.writeText(report); alert("تم نسخ التقرير!"); }
    } else {
      await navigator.clipboard.writeText(report);
      alert("تم نسخ التقرير! يمكنك لصقه في واتساب أو أي تطبيق.");
    }
  }

  async function buildSalesReport() {
    const targetDeals = deals.filter((d) => dailyTargetIds.has(d.id));
    const closed = targetDeals.filter((d) => d.stage === "مكتملة");
    const remaining = targetDeals.filter((d) => d.stage !== "مكتملة");
    const total = targetDeals.length;
    const rate = total > 0 ? Math.round((closed.length / total) * 100) : 0;
    const totalValue = closed.reduce((s, d) => s + dv(d), 0);
    const todayStr = new Date().toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

    // Fetch latest follow-up notes for all target deals
    const latestNotes: Record<string, string> = {};
    try {
      const allNotes = await fetchRecentFollowUpNotes(100);
      const dealNotes = allNotes.filter((n) => n.entity_type === "deal");
      dealNotes.forEach((n) => {
        if (!latestNotes[n.entity_id]) {
          latestNotes[n.entity_id] = n.note;
        }
      });
    } catch { /* ignore */ }

    // Countdown info
    const { h, m, s, timeUp } = countdown;
    const allDone = remaining.length === 0 && total > 0;
    const timeStr = allDone ? "تم الإنجاز! 🏆" : timeUp ? "انتهى وقت العمل ⏰" : `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    const statusIcon = allDone ? "🏆" : rate >= 80 ? "💪" : rate >= 50 ? "🔥" : rate > 0 ? "⚡" : "🚀";
    const statusMsg = allDone ? "ممتاز! أنجزت كل الأهداف" : rate >= 80 ? "أنت قريب جداً!" : rate >= 50 ? "استمر، باقي القليل!" : rate > 0 ? "بداية جيدة، واصل!" : "ابدأ الآن!";

    let report = `📋 تقرير الهدف اليومي — ${pageTitle}\n`;
    report += `📅 ${todayStr}\n`;
    report += `${"─".repeat(35)}\n\n`;
    report += `${statusIcon} الحالة: ${statusMsg}\n`;
    report += `⏱ الوقت المتبقي: ${timeStr}\n\n`;
    report += `🎯 الهدف: ${total} عميل\n`;
    report += `✅ مكتمل: ${closed.length}\n`;
    report += `⏳ متبقي: ${remaining.length}\n`;
    report += `📊 نسبة الإنجاز: ${rate}%\n`;
    report += `💰 قيمة المبيعات المغلقة: ${totalValue.toLocaleString()} ر.س\n\n`;

    if (closed.length > 0) {
      report += `── ✅ المغلقة ──\n`;
      closed.forEach((d, i) => {
        report += `${i + 1}. ${d.client_name}${d.client_phone ? ` — ${d.client_phone}` : ""} — ${d.deal_value.toLocaleString()} ر.س\n`;
        if (latestNotes[d.id]) {
          report += `   💬 ${latestNotes[d.id]}\n`;
        }
      });
      report += `\n`;
    }
    if (remaining.length > 0) {
      report += `── ⏳ المتبقية ──\n`;
      remaining.forEach((d, i) => {
        report += `${i + 1}. ${d.client_name}${d.client_phone ? ` — ${d.client_phone}` : ""} — ${d.stage} — ${d.deal_value.toLocaleString()} ر.س\n`;
        if (latestNotes[d.id]) {
          report += `   💬 ${latestNotes[d.id]}\n`;
        }
      });
    }

    // Top 3 performers
    const closedWithRep = targetDeals.filter((d) => d.stage === "مكتملة" && d.assigned_rep_name);
    if (closedWithRep.length > 0) {
      const repCount: Record<string, { count: number; value: number }> = {};
      closedWithRep.forEach((d) => {
        const name = d.assigned_rep_name!;
        if (!repCount[name]) repCount[name] = { count: 0, value: 0 };
        repCount[name].count++;
        repCount[name].value += dv(d);
      });
      const sorted = Object.entries(repCount).sort((a, b) => b[1].count - a[1].count || b[1].value - a[1].value);
      const top3 = sorted.slice(0, 3);
      const medals = ["🥇", "🥈", "🥉"];
      report += `\n── 🏆 أفضل الموظفين ──\n`;
      top3.forEach(([name, stats], i) => {
        report += `${medals[i]} ${name} — ${stats.count} صفقة — ${stats.value.toLocaleString()} ر.س\n`;
      });
    }

    return report;
  }

  async function exportSalesReport() {
    const report = await buildSalesReport();
    const blob = new Blob([report], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `تقرير-${isOffice ? "مبيعات-مكتب" : "مبيعات-دعم"}-يومي-${todayLocal()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function shareSalesReport() {
    const report = await buildSalesReport();
    if (navigator.share) {
      try { await navigator.share({ title: `تقرير ${pageTitle} اليومي`, text: report }); }
      catch { await navigator.clipboard.writeText(report); alert("تم نسخ التقرير!"); }
    } else {
      await navigator.clipboard.writeText(report);
      alert("تم نسخ التقرير! يمكنك لصقه في واتساب أو أي تطبيق.");
    }
  }

  /* deal-close motivational banner */
  const [closeBanner, setCloseBanner] = useState<{ name: string; value: number; msg: string } | null>(null);
  const CLOSE_MSGS = [
    "🏆 أسطورة! الصفقات تنهار أمامك",
    "🔥 محترف! هذا ما يميزك عن الباقين",
    "⚡ رهيب! كل إغلاق يقربك من القمة",
    "💪 قوة! العميل اختار الأفضل — أنت",
    "🚀 إنجاز! الأرقام لا تكذب",
    "🎯 دقيق! ضربتها في الصميم",
    "🌟 نجم! الفريق فخور بك",
    "💰 بالتوفيق! كل ريال يعكس جهدك",
    "👑 ملك! هكذا يُكتب التاريخ",
    "🔑 مفتاح! فتحت باباً جديداً لنجاحك",
  ];

  // كل الصفقات مجمّعة حسب الجوال (آخر ٩ أرقام)
  const phoneGroups = useMemo(() => {
    const byId = new Map<string, DealPhoneRow>();
    // الصفقات المحمّلة محلياً أولاً (أحدث نسخة بعد التعديل/الإضافة)، ثم بقية صفقات المنظمة
    for (const d of deals) byId.set(d.id, d);
    for (const d of allDealPhones ?? []) if (!byId.has(d.id)) byId.set(d.id, d);
    const groups = new Map<string, DealPhoneRow[]>();
    for (const d of byId.values()) {
      const key = phoneKey(d.client_phone);
      if (!key) continue;
      const list = groups.get(key);
      if (list) list.push(d); else groups.set(key, [d]);
    }
    return groups;
  }, [allDealPhones, deals]);

  /** الصفقات الأخرى المسجلة بنفس جوال هذه الصفقة */
  const otherDealsWithPhone = useCallback((phone: string | undefined | null, selfId?: string | null) => {
    const key = phoneKey(phone);
    if (!key) return [];
    return (phoneGroups.get(key) ?? []).filter((d) => d.id !== selfId);
  }, [phoneGroups]);

  /* card filter */
  const [stageFilter, setStageFilter] = useState<string | null>(null);
  // فلتر تفصيل «فعلية / محاولات اتصال»: اسم مرحلة، أو مجموعة كاملة
  const [breakdownFilter, setBreakdownFilter] = useState<string | null>(null);
  const [breakdownRep, setBreakdownRep] = useState<string | null>(null);
  const [breakdownAdder, setBreakdownAdder] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  // فلتر مصدر الصفقة (حملة اعلانية، تسويق بالعمولة، ...)
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  // تبديل القسم (مبيعات/دعم...) يرجّع الفلاتر للكل بدل ما تبقى من القسم السابق
  useEffect(() => {
    setStageFilter(null);
    setCategoryFilter(null);
    setSourceFilter(null);
  }, [salesType]);
  const [targetOnly, setTargetOnly] = useState(false);
  // فلتر «مكرر»: صفقات رقمها مسجل في صفقة ثانية
  const [dupOnly, setDupOnly] = useState(false);
  // فلتر «📝 صفقات متقدمة بدون قيمة» (من تفاوض وما بعدها بدون باقة أو بقيمة 0)
  const [noValueOnly, setNoValueOnly] = useState(false);
  // البند 9: فلتر «مكتملة بدون تاريخ دفع» — ما تنحسب في المبيعات لين يتصحّح التاريخ
  const [noPayDateOnly, setNoPayDateOnly] = useState(false);
  // «جاري التعامل بدون تحديث في السجل»: صفقة مفتوحة وما كتب أحد عنها ملاحظة —
  // "never" = أبداً، أو رقم = ما فيه ملاحظة آخر N أيام
  const [noLogFilter, setNoLogFilter] = useState<"never" | 3 | 7 | null>(null);
  const [lastManualNoteAt, setLastManualNoteAt] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    if (!noLogFilter) return;
    // نعيد الجلب عند كل تغيير عشان الملاحظات الجديدة تُحتسب
    fetchDealLastManualNoteAt().then(setLastManualNoteAt).catch(console.error);
  }, [noLogFilter]);
  // صفقات فيها منشن لفريق الاتصال (منال، تغريد، عواطف، هنا، علي، مريم)
  const [callMentionOnly, setCallMentionOnly] = useState(false);
  const [callMentionIds, setCallMentionIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!callMentionOnly) return;
    fetchDealIdsWithCallMentions().then(setCallMentionIds).catch(console.error);
  }, [callMentionOnly]);
  const [clientSearch, setClientSearch] = useState("");
  const [searchAllTime, setSearchAllTime] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const DEALS_PER_PAGE = 20;
  const [repFilter, setRepFilter] = useState<string | null>(null);

  /* achievement summary filter */
  const [achieveFilter, setAchieveFilter] = useState<string | null>(null);
  const [achieveFilterIds, setAchieveFilterIds] = useState<Set<string>>(new Set());

  /* table date filter — defaults to current month */
  const [tableDateFilter, setTableDateFilter] = useState<string | null>("الشهر");
  const [tableCustomFrom, setTableCustomFrom] = useState("");
  const [tableCustomTo, setTableCustomTo] = useState("");
  /* فلتر فترة «نجم الفترة + لوحة المتصدرين» */
  const [starFilter, setStarFilter] = useState<string>("الشهر");
  const [starCustomFrom, setStarCustomFrom] = useState("");
  const [starCustomTo, setStarCustomTo] = useState("");
  /* trial age filter: show only تجريبي deals older than N days */
  const [trialDaysFilter, setTrialDaysFilter] = useState<number | null>(null);

  /* deep-link highlight: when arriving from قائمة الاستهداف with ?deal=<id>,
     reveal that deal in the table and flash its row. */
  const [highlightDealId, setHighlightDealId] = useState<string | null>(null);
  const handledDealParam = useRef<string | null>(null);

  /* ─── Shared per-day values (used by KPI strip, commitments, presence) ─── */
  const todayStr = todayLocal();
  const myName = authUser?.name || authUser?.email || "";

  /* ─── Daily KPI strip ─── */
  const kpiGoalKey = `daily_kpi_goal_${salesType}_${todayStr}`;
  const [kpiGoal, setKpiGoal] = useState<number>(() => {
    if (typeof window === "undefined") return 3;
    try {
      const saved = localStorage.getItem(`daily_kpi_goal_${salesType}_${todayLocal()}`);
      return saved ? Math.max(1, parseInt(saved, 10)) : 3;
    } catch { return 3; }
  });
  const [kpiGoalEditing, setKpiGoalEditing] = useState(false);
  const [kpiGoalInput, setKpiGoalInput] = useState(String(kpiGoal));
  function saveKpiGoal() {
    const v = Math.max(1, parseInt(kpiGoalInput, 10) || 1);
    setKpiGoal(v);
    setKpiGoalInput(String(v));
    try { localStorage.setItem(kpiGoalKey, String(v)); } catch {}
    setKpiGoalEditing(false);
    /* persist to DB so manager can see it */
    if (orgId && myName) {
      upsertDailyGoal(orgId, myName, salesType, todayStr, v).catch(console.error);
    }
  }

  /* ─── Manager view: rep goals + presence ─── */
  const [repGoals, setRepGoals] = useState<{ rep_name: string; goal_count: number }[]>([]);
  const [repPresence, setRepPresence] = useState<{ user_name: string; first_seen_at: string; last_seen_at: string }[]>([]);

  /* Presence heartbeat: ping every 2 minutes while tab is open */
  useEffect(() => {
    if (!orgId || !myName) return;
    pingPresence(orgId, myName, todayStr).catch(console.error);
    const id = setInterval(() => pingPresence(orgId, myName, todayStr).catch(console.error), 120_000);
    return () => clearInterval(id);
  }, [orgId, myName, todayStr]);

  /* Manager: fetch goals + presence for today */
  useEffect(() => {
    if (!orgId || !isAdmin) return;
    Promise.all([
      fetchDailyGoals(orgId, salesType, todayStr),
      fetchPresence(orgId, todayStr),
    ])
      .then(([goals, presence]) => {
        setRepGoals(goals);
        setRepPresence(presence);
      })
      .catch(console.error);
    /* refresh every 30s so manager sees live status */
    const id = setInterval(() => {
      Promise.all([fetchDailyGoals(orgId, salesType, todayStr), fetchPresence(orgId, todayStr)])
        .then(([goals, presence]) => { setRepGoals(goals); setRepPresence(presence); })
        .catch(console.error);
    }, 30_000);
    return () => clearInterval(id);
  }, [orgId, salesType, todayStr, isAdmin]);

  /* ─── Active tab (persisted per sales type) ─── */
  const [activeTab, setActiveTab] = useState<"يومي" | "تحليلات">(() => {
    if (typeof window === "undefined") return "يومي";
    try {
      const saved = localStorage.getItem(`sales_active_tab_${salesType}`);
      return saved === "تحليلات" ? "تحليلات" : "يومي";
    } catch { return "يومي"; }
  });
  function switchTab(tab: "يومي" | "تحليلات") {
    setActiveTab(tab);
    try { localStorage.setItem(`sales_active_tab_${salesType}`, tab); } catch {}
  }

  const { activeMonthIndex, filterCutoff } = useTopbarControls();

  /* time/month-filtered deals (used for all analytics + table) */
  const monthDeals = filterCutoff
    ? deals.filter((d) => dealSaleDate(d) >= filterCutoff)
    : activeMonthIndex
      ? deals.filter((d) => {
          const dt = dealSaleDate(d);
          return dt.getMonth() + 1 === activeMonthIndex.month && dt.getFullYear() === activeMonthIndex.year;
        })
      : deals;
  const repFilteredDeals = repFilter
    ? monthDeals.filter((d) => d.assigned_rep_name === repFilter)
    : monthDeals;
  const nonCompletedDeals = repFilteredDeals.filter((d) => d.stage !== "مكتملة" && d.stage !== "مرفوض مع سبب");

  /* Achievement summary items — uses all deals (filtered by rep only, not month)
     because AchievementSummary has its own internal period filter */
  const repOnlyDeals = repFilter ? deals.filter((d) => d.assigned_rep_name === repFilter) : deals;
  const achievementItems = useMemo(() => repOnlyDeals.map(d => ({
    id: d.id,
    updated_at: d.updated_at,
    value: dv(d),
    isCompleted: d.stage === "مكتملة",
    isCancelled: d.stage === "مرفوض مع سبب" || d.stage === "كنسل التجربة",
    isContacted: d.stage === "قيد التواصل" || d.stage === "تفاوض" || d.stage === "انتظار الدفع",
    repName: d.assigned_rep_name || undefined,
    planName: d.plan || undefined,
  })), [repOnlyDeals, dv]);

  // Apply achievement filter or stage filter
  const baseFilteredDeals = achieveFilter
    ? repOnlyDeals.filter(d => achieveFilterIds.has(d.id))
    : stageFilter ? repFilteredDeals.filter((d) => d.stage === stageFilter) : repFilteredDeals;
  const _dateBounds = tableDateBounds(tableDateFilter || "", tableCustomFrom, tableCustomTo);
  const dateFilteredDeals = _dateBounds
    ? baseFilteredDeals.filter(d => {
        const s = dealSaleDateStr(d);
        return s >= _dateBounds[0] && s <= _dateBounds[1];
      })
    : baseFilteredDeals;
  // فلترة صفقات «نجم الفترة + لوحة المتصدرين» — نفس أساس «ملخص الإنجازات» بالضبط:
  // على كامل صفقات الموظف (repOnlyDeals، بلا تبويب الشهر) وحسب updated_at وبنفس حدود الفترات
  const _starBounds = starPeriodBounds(starFilter, starCustomFrom, starCustomTo);
  // البند 9: المكتملة تدخل الفترة بتاريخ الدفع (والمكتملة بلا تاريخ دفع ما تنحسب)، والباقي بآخر تحديث
  const starLeaderDeals = (_starBounds
    ? repOnlyDeals.filter(d => {
        if (d.stage === "مكتملة") {
          if (!d.close_date) return false;
          const p = new Date(d.close_date);
          return p >= _starBounds[0] && p <= _starBounds[1];
        }
        const u = new Date(d.updated_at);
        return u >= _starBounds[0] && u <= _starBounds[1];
      })
    : repOnlyDeals).filter((d) => !isCompletedWithoutPaymentDate(d));
  const trialFilteredDeals = trialDaysFilter !== null
    ? dateFilteredDeals.filter(d => {
        if (d.stage !== "تجريبي") return false;
        const age = Math.floor((Date.now() - new Date(d.deal_date || d.created_at).getTime()) / 86400000);
        return age >= trialDaysFilter;
      })
    : dateFilteredDeals;
  const searchedDeals = clientSearch
    ? (searchAllTime ? baseFilteredDeals : trialFilteredDeals).filter(
        (d) =>
          d.client_name.toLowerCase().includes(clientSearch.toLowerCase()) ||
          (d.client_code && d.client_code.toLowerCase().includes(clientSearch.toLowerCase())) ||
          (d.client_phone && d.client_phone.includes(clientSearch))
      )
    : trialFilteredDeals;
  /* category (تصنيف) + daily-target (الهدف) filters */
  const preDupDeals = searchedDeals.filter((d) => {
    if (categoryFilter && (d.category || "") !== categoryFilter) return false;
    if (sourceFilter && (d.source || "") !== sourceFilter) return false;
    if (targetOnly && !dailyTargetIds.has(d.id)) return false;
    if (callMentionOnly && callMentionIds && !callMentionIds.has(d.id)) return false;
    return true;
  });
  const isDuplicateDeal = (d: Deal) => otherDealsWithPhone(d.client_phone, d.id).length > 0;
  const duplicateCount = preDupDeals.filter(isDuplicateDeal).length;
  const noValueCount = preDupDeals.filter(isAdvancedWithoutValue).length;
  const noPayDateCount = preDupDeals.filter(isCompletedWithoutPaymentDate).length;
  const dupScopedDeals = dupOnly ? preDupDeals.filter(isDuplicateDeal) : preDupDeals;
  const valueScopedDeals = noValueOnly ? dupScopedDeals.filter(isAdvancedWithoutValue) : dupScopedDeals;
  const baseListDeals = noPayDateOnly ? valueScopedDeals.filter(isCompletedWithoutPaymentDate) : valueScopedDeals;
  const isNoLogDeal = (d: Deal) => {
    if (!noLogFilter || !lastManualNoteAt || CLOSED_STAGES.has(d.stage)) return false;
    const last = lastManualNoteAt.get(d.id);
    if (noLogFilter === "never") return !last;
    // المرجع آخر ملاحظة، أو تاريخ إضافة الصفقة لو ما فيه — الصفقة المضافة اليوم ما تُعد متأخرة
    const ref = new Date(last || d.created_at).getTime();
    return Date.now() - ref >= noLogFilter * 86400000;
  };
  const noLogCount = noLogFilter && lastManualNoteAt ? baseListDeals.filter(isNoLogDeal).length : null;
  const listDeals = noLogFilter ? baseListDeals.filter(isNoLogDeal) : baseListDeals;
  /* الضغط على خيار من التفصيل (مرحلة / موظف) يحصر الجدول تحت فيه.
     التفصيلان متقاطعان: أرقام المراحل حسب الموظف المحدد، وأرقام الموظفين حسب المرحلة المحددة */
  const breakdownRepName = (d: Deal) => d.assigned_rep_name || "بدون موظف";
  const breakdownAdderName = (d: Deal) => d.added_by_name || "غير معروف";
  const adderScopedDeals = breakdownAdder ? listDeals.filter((d) => breakdownAdderName(d) === breakdownAdder) : listDeals;
  const repScopedDeals = breakdownRep ? adderScopedDeals.filter((d) => breakdownRepName(d) === breakdownRep) : adderScopedDeals;
  const stageScopedDeals = breakdownFilter
    ? adderScopedDeals.filter((d) =>
        breakdownFilter === BREAKDOWN_ACTUAL ? !NON_ACTUAL_STAGES.has(d.stage)
        : breakdownFilter === BREAKDOWN_NON_ACTUAL ? NON_ACTUAL_STAGES.has(d.stage)
        : d.stage === breakdownFilter)
    : adderScopedDeals;
  const filteredDeals = breakdownRep ? stageScopedDeals.filter((d) => breakdownRepName(d) === breakdownRep) : stageScopedDeals;
  const listActualCount = listDeals.filter((d) => !NON_ACTUAL_STAGES.has(d.stage)).length;

  /* distinct categories present across all deals (for filter + form suggestions) */
  // المصادر المعروفة أولاً بترتيبها، ثم أي مصدر قديم موجود في الصفقات
  const sourceOptions = useMemo(() => {
    const extra = Array.from(
      new Set(deals.map((d) => (d.source || "").trim()).filter((s) => s.length > 0))
    ).filter((s) => !(SOURCES as readonly string[]).includes(s));
    return [...SOURCES, ...extra.sort((a, b) => a.localeCompare(b, "ar"))];
  }, [deals]);
  const categoryOptions = useMemo(
    () =>
      Array.from(
        new Set(
          deals.map((d) => (d.category || "").trim()).filter((c) => c.length > 0)
        )
      ).sort((a, b) => a.localeCompare(b, "ar")),
    [deals]
  );

  /* تفصيل عدد القائمة: فعلية مقابل محاولات اتصال، مع عدد كل مرحلة */
  const dealsBreakdown = useMemo(() => {
    const byStage = new Map<string, number>();
    for (const d of repScopedDeals) byStage.set(d.stage, (byStage.get(d.stage) || 0) + 1);
    const stages = Array.from(byStage.entries()).sort((a, b) => b[1] - a[1]);
    const actual = stages.filter(([st]) => !NON_ACTUAL_STAGES.has(st));
    const nonActual = stages.filter(([st]) => NON_ACTUAL_STAGES.has(st));
    return {
      actual,
      nonActual,
      actualCount: actual.reduce((n, [, c]) => n + c, 0),
      nonActualCount: nonActual.reduce((n, [, c]) => n + c, 0),
    };
  }, [repScopedDeals]);

  /* تفصيل حسب الموظف: إجمالي كل موظف وكم منها فعلية */
  const repBreakdown = useMemo(() => {
    const byRep = new Map<string, { total: number; actual: number }>();
    for (const d of stageScopedDeals) {
      const r = byRep.get(breakdownRepName(d)) || { total: 0, actual: 0 };
      r.total += 1;
      if (!NON_ACTUAL_STAGES.has(d.stage)) r.actual += 1;
      byRep.set(breakdownRepName(d), r);
    }
    // الموظف المحدد يبقى ظاهراً حتى لو صار عدده صفر بعد اختيار مرحلة
    if (breakdownRep && !byRep.has(breakdownRep)) byRep.set(breakdownRep, { total: 0, actual: 0 });
    return Array.from(byRep.entries()).sort((a, b) => b[1].total - a[1].total);
  }, [stageScopedDeals, breakdownRep]);

  /* تفصيل حسب من أضاف الرقم — حسب المرحلة والموكل له المحددين */
  const adderBreakdown = useMemo(() => {
    let base = breakdownFilter
      ? listDeals.filter((d) =>
          breakdownFilter === BREAKDOWN_ACTUAL ? !NON_ACTUAL_STAGES.has(d.stage)
          : breakdownFilter === BREAKDOWN_NON_ACTUAL ? NON_ACTUAL_STAGES.has(d.stage)
          : d.stage === breakdownFilter)
      : listDeals;
    if (breakdownRep) base = base.filter((d) => breakdownRepName(d) === breakdownRep);
    const byAdder = new Map<string, { total: number; actual: number }>();
    for (const d of base) {
      const r = byAdder.get(breakdownAdderName(d)) || { total: 0, actual: 0 };
      r.total += 1;
      if (!NON_ACTUAL_STAGES.has(d.stage)) r.actual += 1;
      byAdder.set(breakdownAdderName(d), r);
    }
    if (breakdownAdder && !byAdder.has(breakdownAdder)) byAdder.set(breakdownAdder, { total: 0, actual: 0 });
    return Array.from(byAdder.entries()).sort((a, b) => b[1].total - a[1].total);
  }, [listDeals, breakdownFilter, breakdownRep, breakdownAdder]);

  function scrollToDealsRows() {
    if (!dealsTableOpen) toggleDealsTable();
    setTimeout(() => {
      document.getElementById("sales-table-rows")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
  }
  function toggleBreakdownFilter(key: string) {
    const next = breakdownFilter === key ? null : key;
    setBreakdownFilter(next);
    setCurrentPage(1);
    if (next) scrollToDealsRows();
  }
  function toggleBreakdownAdder(name: string) {
    const next = breakdownAdder === name ? null : name;
    setBreakdownAdder(next);
    setCurrentPage(1);
    if (next) scrollToDealsRows();
  }
  function toggleBreakdownRep(rep: string) {
    const next = breakdownRep === rep ? null : rep;
    setBreakdownRep(next);
    setCurrentPage(1);
    if (next) scrollToDealsRows();
  }

  const totalPages = Math.max(1, Math.ceil(filteredDeals.length / DEALS_PER_PAGE));
  const paginatedDeals = filteredDeals.slice((currentPage - 1) * DEALS_PER_PAGE, currentPage * DEALS_PER_PAGE);

  useEffect(() => { setCurrentPage(1); }, [clientSearch, stageFilter, categoryFilter, sourceFilter, targetOnly, dupOnly, noValueOnly, noPayDateOnly, noLogFilter, achieveFilter, repFilter, tableDateFilter, tableCustomFrom, tableCustomTo, trialDaysFilter]);

  /* ?novalue=1 (من عدّاد «هام جداً»): نفتح القائمة على فلتر «صفقات متقدمة بدون قيمة» */
  useEffect(() => {
    if (searchParams.get("novalue") !== "1") return;
    setNoValueOnly(true);
    setTableDateFilter(null); // كل الفترات — الصفقة المتقدمة القديمة بدون قيمة تطلع بعد
    setDealsTableOpen(true);
  }, [searchParams]);

  /* Deep-link from قائمة الاستهداف: ?deal=<id> reveals & flashes the row. */
  useEffect(() => {
    const dealId = searchParams.get("deal");
    if (!dealId || handledDealParam.current === dealId) return;
    if (deals.length === 0) return; // wait for deals to load, then retry
    const target = deals.find((d) => d.id === dealId);
    if (!target) return; // not in this sales section — leave param for the other page
    handledDealParam.current = dealId;
    // Clear filters that could hide the row, then narrow to just this deal.
    setStageFilter(null);
    setAchieveFilter(null);
    setRepFilter(null);
    setTrialDaysFilter(null);
    setSearchAllTime(true);
    setClientSearch(target.client_code || target.client_phone || target.client_name);
    setDealsTableOpen(true);
    setHighlightDealId(dealId);
    const scrollTimer = setTimeout(() => {
      document.getElementById(`deal-row-${dealId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 350);
    const clearTimer = setTimeout(() => setHighlightDealId(null), 4000);
    // ?edit=1 (من «هام جداً للمتابعة اليومية»): نفتح نافذة تعديل الصفقة مباشرة عشان يحدّث الحالة
    if (searchParams.get("edit") === "1") openEditModal(target);
    return () => { clearTimeout(scrollTimer); clearTimeout(clearTimer); };
  }, [searchParams, deals]);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchDeals(salesType),
      fetchMarketers(),
      fetchPackages(),
      fetchEmployees(),
      fetchEmployeeTasks(),
    ])
      .then(([dealsData, marketersData, packagesData, employeesData, tasksData]) => {
        setDeals(dealsData);
        setMarketers(marketersData);
        setPackages(packagesData);
        setEmployees(employeesData);
        setExistingTasks(tasksData);
        // Run follow-up check
        const actions = checkDealsForFollowUp(dealsData, tasksData);
        setFollowUpActions(actions);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [orgId, salesType]);

  /* ─── Quote Commitment ─── */
  const [commitments, setCommitments] = useState<{ user_name: string; created_at: string }[]>([]);
  const hasCommitted = commitments.some((c) => c.user_name === myName);

  useEffect(() => {
    if (orgId) {
      fetchQuoteCommitments(orgId, todayStr, salesType).then(setCommitments).catch(console.error);
    }
  }, [orgId, todayStr, salesType]);

  const toggleCommitment = useCallback(async () => {
    if (!orgId || !myName) return;
    try {
      if (hasCommitted) {
        await removeQuoteCommitment(orgId, myName, todayStr, salesType);
        setCommitments((prev) => prev.filter((c) => c.user_name !== myName));
      } else {
        await addQuoteCommitment(orgId, myName, todayStr, salesType);
        setCommitments((prev) => [...prev, { user_name: myName, created_at: new Date().toISOString() }]);
      }
    } catch (e) { console.error(e); }
  }, [orgId, myName, todayStr, salesType, hasCommitted]);

  /* ─── Computed values ─── */
  const totalDeals = repFilteredDeals.length;
  const totalValue = repFilteredDeals.reduce((s, d) => s + dv(d), 0);
  // متوسط قيمة المبيع = متوسط الصفقات المكتملة فقط (المفتوحة والخاسرة قيمتها متوقعة/صفر وتشوّه المتوسط)
  // البند 9: المبيع = مكتملة ولها تاريخ دفع (المكتملة بلا تاريخ دفع ما تنحسب)
  const completedForAvg = repFilteredDeals.filter((d) => !!dealPaymentDay(d));
  const salesValue = completedForAvg.reduce((s, d) => s + dv(d), 0);
  const avgDealValue = completedForAvg.length > 0 ? Math.round(completedForAvg.reduce((s, d) => s + dv(d), 0) / completedForAvg.length) : 0;

  const stageCounts = repFilteredDeals.reduce<Record<string, { count: number; value: number }>>((acc, d) => {
    if (!acc[d.stage]) acc[d.stage] = { count: 0, value: 0 };
    acc[d.stage].count++;
    acc[d.stage].value += dv(d);
    return acc;
  }, {});

  const sourceCounts = repFilteredDeals.reduce<Record<string, number>>((acc, d) => {
    if (d.source) acc[d.source] = (acc[d.source] || 0) + 1;
    return acc;
  }, {});

  /* KPI calculations */
  const avgCycleDays = totalDeals > 0 ? Math.round(repFilteredDeals.reduce((s, d) => s + d.cycle_days, 0) / totalDeals) : 0;
  // قيمة الأنبوب = الصفقات المفتوحة فقط (بدون المكتملة والخاسرة)
  const pipelineValue = repFilteredDeals.filter((d) => isOpenDealStage(d.stage)).reduce((s, d) => s + dv(d), 0);

  /* Rep performance */
  // Build price map from packages
  const pkgPriceMap = new Map<string, number>();
  packages.forEach((p) => pkgPriceMap.set(p.name.toLowerCase().trim(), p.original_price));

  /* البند 1: الباقات من صفحة الباقات (النشطة) + القائمة الثابتة القديمة + باقة الصفقة الحالية لو غير موجودة */
  const planOptions = Array.from(new Set([
    ...packages.filter((p) => p.is_active).map((p) => p.name.trim()),
    ...PLANS,
    ...(form.plan ? [form.plan] : []),
  ].filter(Boolean)));
  const needsValueStage = needsValue(form.stage);
  function selectPlan(name: string) {
    const price = pkgPriceMap.get(name.toLowerCase().trim());
    const prevPrice = form.plan ? pkgPriceMap.get(form.plan.toLowerCase().trim()) : undefined;
    // نقترح السعر لو القيمة فاضية أو كانت مأخوذة من الباقة السابقة — وإلا نحترم القيمة اللي كتبها الموظف
    const autoValue = price && (!form.deal_value || form.deal_value === prevPrice) ? price : form.deal_value;
    setForm({ ...form, plan: name, deal_value: autoValue });
    if (valueError && missingValueFields({ stage: form.stage, plan: name, deal_value: autoValue }).length === 0) setValueError(null);
  }

  /* تنبيه «بيانات ناقصة»: الموظف يشوف صفقاته، والمدير ملخص الفريق */
  const myDataIssues = deals
    .filter((d) => isAdmin || (d.assigned_rep_name || "").trim() === (authUser?.name || "").trim())
    .flatMap((d) => dealIssues(d, isSupportSalesMerged(orgId)));
  const getOrigPrice = (plan: string | undefined): number | null => {
    if (!plan) return null;
    const n = plan.toLowerCase().trim();
    if (pkgPriceMap.has(n)) return pkgPriceMap.get(n)!;
    for (const [key, val] of pkgPriceMap) {
      if (n.includes(key) || key.includes(n)) return val;
    }
    return null;
  };

  // Normalize plan name variants to canonical names
  const normalizePlanName = (plan: string): string => {
    const n = plan.toLowerCase().trim().replace(/^ال/, "");
    if (n === "اساسية" || n === "أساسية" || n === "الاساسية" || n === "الأساسية" || n === "اساسيه" || n === "أساسيه") return "الاساسية";
    if (n === "vip" || n === "في آي بي" || n === "في اي بي") return "VIP";
    if (n === "vip plus" || n === "vip بلس") return "VIP Plus";
    if (n === "ذهبية" || n === "ذهبيه" || n === "الذهبية") return "الذهبية";
    if (n === "بلس" || n === "البلس" || n === "plus") return "بلس";
    if (n === "كاشير" || n === "الكاشير") return "الكاشير";
    if (n === "تصاميم" || n === "تصميم") return "تصاميم";
    if (n === "ترقية" || n === "ترقيه") return "ترقية";
    // Return original if no match
    return plan.trim();
  };

  const teamPerfDeals = (() => {
    const now = new Date();
    if (teamPerfFilter === "اليوم") {
      const start = new Date(now); start.setHours(0, 0, 0, 0);
      return repFilteredDeals.filter((d) => dealSaleDate(d) >= start);
    }
    if (teamPerfFilter === "الأسبوع") {
      const start = new Date(now); start.setDate(start.getDate() - 6); start.setHours(0, 0, 0, 0);
      return repFilteredDeals.filter((d) => dealSaleDate(d) >= start);
    }
    if (teamPerfFilter === "الشهر") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return repFilteredDeals.filter((d) => dealSaleDate(d) >= start);
    }
    if (teamPerfFilter === "الشهر الماضي") {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 1);
      return repFilteredDeals.filter((d) => { const dt = dealSaleDate(d); return dt >= start && dt < end; });
    }
    return repFilteredDeals;
  })();

  const repDrillDownDeals = repDrillDown
    ? teamPerfDeals.filter((d) =>
        d.assigned_rep_name === repDrillDown.repName &&
        (repDrillDown.mode === "all" || d.stage === "مكتملة")
      )
    : [];

  const repPerformance = (() => {
    const repMap: Record<string, { deals: number; closed: number; value: number; cycleDays: number; plans: Record<string, number>; fullPrice: number; discounted: number; discountTotal: number }> = {};
    teamPerfDeals.forEach((d) => {
      const rep = d.assigned_rep_name || "غير محدد";
      if (!repMap[rep]) repMap[rep] = { deals: 0, closed: 0, value: 0, cycleDays: 0, plans: {}, fullPrice: 0, discounted: 0, discountTotal: 0 };
      repMap[rep].deals++;
      repMap[rep].cycleDays += d.cycle_days;
      // البند 9: «مُغلق» و«المبيعات» = مكتملة ولها تاريخ دفع (نفس رقم المتابعة اليومية)
      if (dealPaymentDay(d)) {
        repMap[rep].closed++;
        repMap[rep].value += dv(d);
        const origP = getOrigPrice(d.plan);
        if (origP !== null) {
          if (d.deal_value >= origP) {
            repMap[rep].fullPrice++;
          } else {
            repMap[rep].discounted++;
            repMap[rep].discountTotal += origP - d.deal_value;
          }
        }
      }
      if (d.plan) {
        const normalizedPlan = normalizePlanName(d.plan);
        repMap[rep].plans[normalizedPlan] = (repMap[rep].plans[normalizedPlan] || 0) + 1;
      }
    });
    return Object.entries(repMap)
      .map(([name, data]) => ({
        name,
        deals: data.deals,
        closed: data.closed,
        value: data.value,
        plans: data.plans,
        winRate: data.deals > 0 ? Math.round((data.closed / data.deals) * 100) : 0,
        avgCycle: data.deals > 0 ? Math.round(data.cycleDays / data.deals) : 0,
        fullPrice: data.fullPrice,
        discounted: data.discounted,
        discountTotal: data.discountTotal,
        fullPriceRate: (data.fullPrice + data.discounted) > 0 ? Math.round((data.fullPrice / (data.fullPrice + data.discounted)) * 100) : 0,
      }))
      .sort((a, b) => b.value - a.value);
  })();

  // Averages for relative comparisons in recommendations
  const avgCycle = repPerformance.length > 0 ? Math.round(repPerformance.reduce((s, r) => s + r.avgCycle, 0) / repPerformance.length) : 0;

  function getRepTips(rep: typeof repPerformance[number]): { text: string; color: string }[] {
    const tips: { text: string; color: string }[] = [];

    // Discounts
    if (rep.fullPriceRate < 40 && (rep.fullPrice + rep.discounted) >= 3) {
      tips.push({ text: "أكثر من 60% من الصفقات بخصم — التدريب على البيع بالسعر الكامل", color: "text-amber-400 bg-amber-500/10 border-amber-500/20" });
    } else if (rep.fullPriceRate >= 80 && (rep.fullPrice + rep.discounted) >= 3) {
      tips.push({ text: "ممتاز في البيع بالسعر الكامل", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20" });
    }

    // Cycle time
    if (rep.avgCycle > avgCycle * 1.5 && rep.avgCycle > 10) {
      tips.push({ text: `دورة بيع طويلة (${rep.avgCycle} يوم مقابل ${avgCycle} متوسط) — تسريع المتابعة`, color: "text-amber-400 bg-amber-500/10 border-amber-500/20" });
    } else if (rep.avgCycle > 0 && rep.avgCycle < avgCycle * 0.7 && rep.closed >= 5) {
      tips.push({ text: "دورة بيع سريعة — نقطة قوة واضحة", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20" });
    }

    // Plan mix — mostly basic
    const totalPlans = Object.values(rep.plans).reduce((s, n) => s + n, 0);
    const basicCount = rep.plans["الاساسية"] || 0;
    const vipCount = (rep.plans["VIP"] || 0) + (rep.plans["VIP Plus"] || 0) + (rep.plans["الذهبية"] || 0);
    if (totalPlans >= 5 && basicCount / totalPlans > 0.6) {
      tips.push({ text: "أغلب الباقات أساسية — التركيز على بيع VIP والذهبية لرفع متوسط الإيراد", color: "text-cyan bg-cyan/10 border-cyan/20" });
    } else if (totalPlans >= 5 && vipCount / totalPlans > 0.4) {
      tips.push({ text: "تنوّع ممتاز في الباقات المتقدمة", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20" });
    }

    // Volume
    if (rep.deals < 10 && rep.deals > 0) {
      tips.push({ text: "عدد صفقات منخفض — زيادة التواصل اليومي واستقطاب عملاء جدد", color: "text-amber-400 bg-amber-500/10 border-amber-500/20" });
    }

    // Star performer
    if (rep.winRate >= 40 && rep.fullPriceRate >= 60 && rep.deals >= 20) {
      tips.push({ text: "أداء متميز — يُنصح بتدريب الفريق على أساليبه", color: "text-violet-400 bg-violet-500/10 border-violet-500/20" });
    }

    if (tips.length === 0) {
      tips.push({ text: "أداء جيد — استمر بنفس الوتيرة", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20" });
    }

    return tips;
  }

  /* Lost deals analysis — كل المراحل الخاسرة؛ القديمة بدون سبب تنفصل في بند «بدون سبب (قبل التحديث)» */
  const lostDeals = repFilteredDeals.filter((d) => isLostStage(d.stage));
  const lostReasons = lostDeals.reduce<Record<string, { count: number; value: number }>>((acc, d) => {
    const reason = reasonLabel(d.loss_reason, d.created_at);
    if (!acc[reason]) acc[reason] = { count: 0, value: 0 };
    acc[reason].count++;
    acc[reason].value += dv(d);
    return acc;
  }, {});
  const totalLostValue = lostDeals.reduce((s, d) => s + dv(d), 0);
  /** توزيع الخسارة حسب بُعد (الموظف / المصدر) مع أكثر سبب فيه */
  const lostBreakdown = (keyOf: (d: Deal) => string) => {
    const m = new Map<string, { count: number; reasons: Record<string, number> }>();
    for (const d of lostDeals) {
      const k = keyOf(d);
      const row = m.get(k) ?? { count: 0, reasons: {} };
      row.count++;
      const r = reasonLabel(d.loss_reason, d.created_at);
      row.reasons[r] = (row.reasons[r] ?? 0) + 1;
      m.set(k, row);
    }
    return [...m.entries()]
      .map(([name, v]) => {
        const top = Object.entries(v.reasons).sort((a, b) => b[1] - a[1])[0];
        return { name, count: v.count, pct: lostDeals.length ? Math.round((v.count / lostDeals.length) * 100) : 0, topReason: top?.[0] ?? "", topPct: top ? Math.round((top[1] / v.count) * 100) : 0 };
      })
      .sort((a, b) => b.count - a.count);
  };
  const lostByRep = lostBreakdown((d) => d.assigned_rep_name?.trim() || "بدون موظف");
  const lostBySource = lostBreakdown((d) => d.source?.trim() || "بدون مصدر");

  /* Source ROI data */
  const sourceData = SOURCES.map((src) => {
    const srcDeals = monthDeals.filter((d) => d.source === src);
    const srcWon = srcDeals.filter((d) => d.stage === "مكتملة");
    return {
      source: src,
      count: srcDeals.length,
      value: srcDeals.reduce((s, d) => s + dv(d), 0),
      won: srcWon.length,
      winRate: srcDeals.length > 0 ? Math.round((srcWon.length / srcDeals.length) * 100) : 0,
    };
  }).filter((s) => s.count > 0);

  /* Funnel data */
  const funnelStages = ["قيد التواصل", "تفاوض", "تجهيز", "انتظار الدفع", "مكتملة"];
  const funnelData = funnelStages.map((stage) => ({
    stage,
    count: stageCounts[stage]?.count || 0,
    value: stageCounts[stage]?.value || 0,
  }));

  // نجلب قائمة الجوالات عند فتح الصفحة وكل ما انفتح/انقفل نموذج الصفقة (تشمل ما سجّله الزملاء في القسم الآخر)
  useEffect(() => {
    let cancelled = false;
    fetchDealPhones()
      .then((rows) => { if (!cancelled) setAllDealPhones(rows); })
      .catch(() => {});
    fetchRenewalPhones()
      .then((rows) => { if (!cancelled) setAllRenewalPhones(rows); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [modalOpen]);

  /** تجديدات مسجلة بنفس الجوال (التجديد المنشأ تلقائياً من هذه الصفقة نفسها ما يُحسب تكراراً عند التعديل) */
  const renewalPhoneDuplicates = useMemo(() => {
    const key = phoneKey(form.client_phone);
    if (!key) return [];
    if (editingId && phoneKey(deals.find((d) => d.id === editingId)?.client_phone) === key) return [];
    return (allRenewalPhones ?? []).filter((r) => phoneKey(r.customer_phone) === key);
  }, [allRenewalPhones, form.client_phone, editingId, deals]);

  const phoneDuplicates = useMemo(
    () => otherDealsWithPhone(form.client_phone, editingId),
    [otherDealsWithPhone, form.client_phone, editingId],
  );
  const totalPhoneDuplicates = phoneDuplicates.length + renewalPhoneDuplicates.length;

  /** رابط فتح الصفقة في قسمها (المكتب/الدعم) */
  const dealHref = useCallback((d: DealPhoneRow) => {
    const path = d.sales_type === "support" && !isSupportSalesMerged(orgId) ? "/support-sales" : "/sales";
    return `${path}?deal=${d.id}`;
  }, [orgId]);

  function openDuplicateDeal() {
    setModalOpen(false);
    setDupConfirmOpen(false);
    // نسمح بفتح نفس الصفقة مرة ثانية لو ضغطها من جديد
    handledDealParam.current = null;
  }

  /* ─── Handlers ─── */
  function openAddModal() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, assigned_rep_name: authUser?.name || "" });
    setCampaignError(false);
    setValueError(null);
    setModalOpen(true);
  }

  function openEditModal(deal: Deal) {
    setEditingId(deal.id);
    setForm({
      client_name: deal.client_name,
      client_phone: deal.client_phone || "",
      deal_value: deal.deal_value,
      assigned_rep_name: deal.assigned_rep_name || "",
      source: deal.source || "حملة اعلانية",
      campaign_month: deal.campaign_month || "",
      stage: deal.stage,
      plan: deal.plan || "",
      deal_date: deal.deal_date || todayLocal(),
      probability: deal.probability,
      marketer_name: deal.marketer_name || "",
      category: deal.category || "",
      notes: deal.notes || "",
      last_contact: deal.last_contact || deal.deal_date || todayLocal(),
      callback_date: deal.callback_date ? deal.callback_date.slice(0, 16) : "",
      close_date: deal.close_date ? deal.close_date.slice(0, 10) : "",
      loss_reason: deal.loss_reason || "",
      loss_note: deal.loss_note || "",
    });
    setCampaignError(false);
    setValueError(null);
    setModalOpen(true);
  }

  /** حقول سبب الخسارة للحفظ: تُحفظ للمراحل الخاسرة فقط — والقديم (بدون اختيار) يبقى مثل ما هو */
  function lossFields(): { loss_reason?: string; loss_note?: string | null } {
    if (!isLostStage(form.stage)) return {};
    if (!form.loss_reason) return {};
    // loss_note يُرسل فقط مع «أخرى» (أو لمسح نص قديم عند تغيير السبب)
    if (form.loss_reason === OTHER_REASON) return { loss_reason: form.loss_reason, loss_note: form.loss_note.trim() || null };
    const old = editingId ? deals.find((d) => d.id === editingId) : undefined;
    return old?.loss_note ? { loss_reason: form.loss_reason, loss_note: null } : { loss_reason: form.loss_reason };
  }

  function changeStage(val: string) {
    setForm((f) => ({ ...f, stage: val }));
    if (valueError) setValueError(null);
    if (nameError && !nameRequired(val)) setNameError(null);
    // النقل لمرحلة خاسرة: نافذة اختيار السبب مباشرة
    if (isLostStage(val)) { setLossError(null); setLossDialogOpen(true); }
  }

  async function handleSave(skipDupCheck = false) {
    if (!form.client_name.trim()) return;
    // البند 3: اسم المحل لازم يكون حروف (مو رقم جوال) — للسجلات الجديدة فقط
    // الرقم كاسم مسموح قبل «تفاوض» وفي المراحل الخاسرة (الاستهداف الخاطئ ما له محل)
    if (!hasNameLetters(form.client_name) && nameRequired(form.stage) && rulesApply(editingId ? deals.find((d) => d.id === editingId)?.created_at : null)) {
      setNameError(NAME_RULE_MESSAGE);
      document.getElementById("client_name")?.focus();
      return;
    }
    setNameError(null);
    // الرقم مسجل مسبقاً: نطلب تأكيد قبل الإضافة (أو قبل تغيير الرقم عند التعديل)
    const phoneChanged = !editingId || phoneKey(deals.find((d) => d.id === editingId)?.client_phone) !== phoneKey(form.client_phone);
    if (!skipDupCheck && phoneChanged && totalPhoneDuplicates > 0) {
      setDupConfirmOpen(true);
      return;
    }
    setDupConfirmOpen(false);
    // شهر الحملة إلزامي لمصدر «حملة اعلانية» — للصفقة الجديدة وعند التعديل
    const needsCampaign = CAMPAIGN_SOURCES.includes(form.source);
    if (needsCampaign && !form.campaign_month) {
      setCampaignError(true);
      document.getElementById("deal-campaign-month")?.focus();
      return;
    }
    setCampaignError(false);
    // البند 1: من «تفاوض» وما بعدها الباقة والقيمة إجبارية — للصفقات الجديدة فقط (القديمة تنحفظ ويطلع لها تنبيه)
    const editingDeal = editingId ? deals.find((d) => d.id === editingId) : undefined;
    const missingValue = missingValueFields(form);
    if (missingValue.length > 0 && rulesApply(editingDeal?.created_at)) {
      setValueError(valueRuleMessage(missingValue, form.stage));
      document.getElementById(missingValue.includes("الباقة") ? "deal-plan" : "deal_value")?.focus();
      return;
    }
    setValueError(null);
    // البند 2: سبب الخسارة إجباري للصفقات الجديدة في المراحل الخاسرة
    if (isLostStage(form.stage) && rulesApply(editingDeal?.created_at)) {
      const err = reasonError(form.loss_reason, form.loss_note);
      if (err) {
        setLossError(err);
        setLossDialogOpen(true);
        return;
      }
    }
    setLossError(null);
    const campaignMonth = needsCampaign ? form.campaign_month : null;
    setSaving(true);
    try {
      const dealDate = form.deal_date;
      const month = new Date(dealDate).getMonth() + 1;
      const year = new Date(dealDate).getFullYear();

      const marketerName = form.source === "تسويق بالعمولة" ? form.marketer_name : undefined;

      if (editingId) {
        const oldDeal = deals.find((d) => d.id === editingId);
        const isNewlyCompleted = oldDeal?.stage !== "مكتملة" && form.stage === "مكتملة";
        const updated = await updateDeal(editingId, {
          client_name: form.client_name,
          client_phone: form.client_phone,
          deal_value: form.deal_value,
          assigned_rep_name: form.assigned_rep_name,
          source: form.source,
          campaign_month: campaignMonth,
          stage: form.stage,
          plan: form.plan || undefined,
          deal_date: form.deal_date,
          probability: form.probability,
          marketer_name: marketerName || undefined,
          category: form.category?.trim() || undefined,
          notes: form.notes || undefined,
          last_contact: form.last_contact || undefined,
          callback_date: form.stage === "اعادة الاتصال في وقت اخر" && form.callback_date ? new Date(form.callback_date).toISOString() : undefined,
          close_date: form.close_date ? dateToTimestamp(form.close_date) : (isNewlyCompleted ? saudiTimestamp() : oldDeal?.close_date || undefined),
          ...lossFields(),
          month,
          year,
        });
        setDeals((prev) => prev.map((d) => (d.id === editingId ? updated : d)));

        /* Auto-track changes */
        if (oldDeal) {
          const author = authUser?.name || "النظام";
          const changes: string[] = [];
          if (oldDeal.stage !== form.stage) changes.push(`المرحلة: ${oldDeal.stage} ← ${form.stage}`);
          if (oldDeal.deal_value !== form.deal_value) changes.push(`القيمة: ${oldDeal.deal_value} ← ${form.deal_value} ر.س`);
          if (oldDeal.probability !== form.probability) changes.push(`الاحتمالية: ${oldDeal.probability}% ← ${form.probability}%`);
          if ((oldDeal.assigned_rep_name || "") !== form.assigned_rep_name) changes.push(`الموكل له: ${oldDeal.assigned_rep_name || "—"} ← ${form.assigned_rep_name || "—"}`);
          if ((oldDeal.plan || "") !== (form.plan || "")) changes.push(`الباقة: ${oldDeal.plan || "—"} ← ${form.plan || "—"}`);
          if ((oldDeal.source || "") !== form.source) changes.push(`المصدر: ${oldDeal.source || "—"} ← ${form.source}`);
          if (isLostStage(form.stage) && (oldDeal.loss_reason || "") !== (form.loss_reason || "")) changes.push(`سبب الخسارة: ${oldDeal.loss_reason || "—"} ← ${form.loss_reason || "—"}${form.loss_reason === OTHER_REASON && form.loss_note ? ` (${form.loss_note.trim()})` : ""}`);
          if ((oldDeal.campaign_month || "") !== (campaignMonth || "")) changes.push(`شهر الحملة: ${campaignMonthLabel(oldDeal.campaign_month) || "—"} ← ${campaignMonthLabel(campaignMonth) || "—"}`);
          if (changes.length > 0) {
            createFollowUpNote("deal", editingId, `📝 تحديث تلقائي:\n${changes.join("\n")}`, author).catch(console.error);
          }

          /* Auto-create renewal when deal transitions to "مكتملة" */
          if (oldDeal.stage !== "مكتملة" && form.stage === "مكتملة") {
            triggerSaleCelebration({
              id: `deal-${editingId}`,
              repName: form.assigned_rep_name || author,
              clientName: form.client_name,
              value: form.deal_value,
              type: salesType === "support" ? "support" : "office",
            });
            const msg = CLOSE_MSGS[Math.floor(Math.random() * CLOSE_MSGS.length)];
            setCloseBanner({ name: form.client_name, value: form.deal_value, msg });
            setTimeout(() => setCloseBanner(null), 7000);
            if (form.plan) {
              autoCreateRenewalFromDeal(editingId, form.client_name, form.client_phone, form.plan, form.deal_value, form.assigned_rep_name, salesType, author);
            }
          }
        }
      } else {
        const created = await createDeal({
          client_name: form.client_name,
          client_phone: form.client_phone,
          deal_value: form.deal_value,
          assigned_rep_name: form.assigned_rep_name,
          added_by_name: authUser?.name || undefined,
          source: form.source,
          campaign_month: campaignMonth,
          stage: form.stage,
          plan: form.plan || undefined,
          deal_date: form.deal_date,
          probability: form.probability,
          marketer_name: marketerName,
          category: form.category?.trim() || undefined,
          notes: form.notes || undefined,
          last_contact: form.last_contact || undefined,
          callback_date: form.stage === "اعادة الاتصال في وقت اخر" && form.callback_date ? new Date(form.callback_date).toISOString() : undefined,
          close_date: form.close_date ? dateToTimestamp(form.close_date) : (form.stage === "مكتملة" ? saudiTimestamp() : undefined),
          ...lossFields(),
          cycle_days: 0,
          month,
          year,
          sales_type: salesType,
        });
        setDeals((prev) => [created, ...prev]);

        /* Auto-create KPI stages for support deals (and merged sales in نحجز) */
        if (!isOffice || mergedSales) {
          createDealKpiStages(created.id).catch(console.error);
        }

        /* Celebrate + auto-create renewal if created as completed */
        if (form.stage === "مكتملة") {
          triggerSaleCelebration({
            id: `deal-${created.id}`,
            repName: form.assigned_rep_name || authUser?.name || "أحد الفريق",
            clientName: form.client_name,
            value: form.deal_value,
            type: salesType === "support" ? "support" : "office",
          });
          const msg = CLOSE_MSGS[Math.floor(Math.random() * CLOSE_MSGS.length)];
          setCloseBanner({ name: form.client_name, value: form.deal_value, msg });
          setTimeout(() => setCloseBanner(null), 7000);
          if (form.plan) {
            autoCreateRenewalFromDeal(created.id, form.client_name, form.client_phone, form.plan, form.deal_value, form.assigned_rep_name, salesType, authUser?.name || "النظام");
          }
        }
      }
      setModalOpen(false);
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(id: string) {
    setDeleteId(id);
    setDeleteOpen(true);
  }

  async function handleDelete() {
    if (deleteId) {
      try {
        await deleteDeal(deleteId);
        setDeals((prev) => prev.filter((d) => d.id !== deleteId));
      } catch (err) {
        console.error(err);
      }
    }
    setDeleteOpen(false);
    setDeleteId(null);
  }

  /* ─── Auto Follow-up Handlers ─── */
  const visibleFollowUps = followUpActions.filter((a) => !dismissedFollowUps.has(a.deal.id));

  function dismissFollowUp(dealId: string) {
    setDismissedFollowUps((prev) => {
      const next = new Set(prev);
      next.add(dealId);
      localStorage.setItem(`followup_dismissed_${todayLocal()}`, JSON.stringify([...next]));
      return next;
    });
  }

  async function handleCreateFollowUpTask(action: FollowUpAction) {
    setCreatingFollowUpTask(action.deal.id);
    try {
      const taskData = buildFollowUpTask(action, authUser?.id, authUser?.name || "النظام");
      await createEmployeeTask(taskData);
      // Remove from list after creating
      setFollowUpActions((prev) => prev.filter((a) => a.deal.id !== action.deal.id));
      // Refresh tasks
      const updatedTasks = await fetchEmployeeTasks();
      setExistingTasks(updatedTasks);
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingFollowUpTask(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* ─── هام جداً للمتابعة اليومية — حالات هذا القسم فقط ─── */}
      <MyDayLink />
      <UrgentFollowupBanner salesType={salesType} />
      {!loading && <DataIssuesNotice issues={myDataIssues} admin={isAdmin} />}

      {/* ─── Page Header ─── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${isOffice ? "bg-cyan-dim" : "bg-orange-500/15"}`}>
            <TrendingUp className={`w-4 h-4 ${isOffice ? "text-cyan" : "text-orange-400"}`} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-foreground">{pageTitle}</h1>
            <p className="text-xs text-muted-foreground">{pageDesc}</p>
            {(() => {
              const quotes = [
                // ── إغلاق الصفقات ──
                { text: "الإغلاق لا يبدأ في النهاية، بل من أول ثانية تبني فيها الثقة", author: "بريان تريسي" },
                { text: "لا تسأل العميل هل يريد الشراء — اسأله متى يريد أن يبدأ", author: "توم هوبكنز" },
                { text: "أقوى تقنية إغلاق هي أن تجعل العميل يشعر أنه اتخذ القرار بنفسه", author: "دانيال بينك" },
                { text: "الصفقة تُغلق عندما يرى العميل نفسه في المستقبل مع منتجك", author: "جيل كونراث" },
                { text: "لا تغلق بالضغط، أغلق بالقيمة — العميل يشتري عندما يفهم العائد", author: "نيل راكهام" },
                { text: "سر الإغلاق: اجعل تكلفة عدم الشراء أوضح من تكلفة الشراء", author: "غرانت كاردون" },
                { text: "أفضل وقت لطلب الإغلاق هو عندما يبدأ العميل يسأل عن التفاصيل", author: "زيغ زيغلار" },
                { text: "الإغلاق ليس نهاية المحادثة — إنه بداية الشراكة", author: "جيفري غيتومر" },
                { text: "اسأل عن الطلب. كثير من المبيعات تضيع لأن البائع لم يطلب ببساطة", author: "جاك كانفيلد" },
                { text: "حين تقدم حلاً حقيقياً لمشكلة حقيقية، الإغلاق يحدث تلقائياً", author: "مارك هنتر" },
                { text: "لا تخف من الصمت بعد طرح السعر — من يتكلم أولاً يخسر", author: "ستيلي إيفتي" },
                { text: "العميل لا يشتري المنتج، يشتري الثقة فيك أنت", author: "ديفيد ساندلر" },

                // ── التعامل مع الرفض ──
                { text: "كل 'لا' تسمعها هي خطوة أقرب لـ 'نعم' — الرفض جزء من اللعبة", author: "مارك فيكتور هانسن" },
                { text: "البيع الحقيقي يبدأ عندما يقول العميل لا", author: "إلمر ليترمان" },
                { text: "الرفض ليس شخصياً — العميل يرفض العرض وليس أنت", author: "جيل كونراث" },
                { text: "الفرق بين الناجح والفاشل: الناجح سمع 'لا' أكثر واستمر", author: "أندريا والتز" },
                { text: "عندما يقول العميل 'غالي'، فهو يقول 'لم أفهم القيمة بعد'", author: "كريس فوس" },
                { text: "لا تأخذ الرفض كنهاية — خذه كفرصة لفهم العميل أعمق", author: "بو بينيت" },
                { text: "كل اعتراض هو سؤال مقنّع — أجب عن السؤال وستكسب العميل", author: "توم هوبكنز" },
                { text: "الرفض هو أفضل معلم في المبيعات — كل 'لا' تعلمك شيئاً جديداً", author: "أوج ماندينو" },
                { text: "لا تجادل الاعتراض — اعترف به أولاً ثم أعد صياغة القيمة", author: "ديفيد ساندلر" },
                { text: "90% من المبيعات تتم بعد المحاولة الخامسة، لكن أغلب البائعين يتوقفون بعد الأولى", author: "هربرت ترو" },
                { text: "العميل المتردد ليس رافضاً — هو يحتاج سبباً أقوى ليوافق", author: "نيل راكهام" },
                { text: "حوّل 'لا أحتاج' إلى 'لم أكن أعرف أني أحتاج' بقصة نجاح مشابهة", author: "مايك واينبرغ" },

                // ── قصص ودروس المبيعات ──
                { text: "جو جيرارد باع 13,001 سيارة في حياته — سره: كل عميل يعرف 250 شخص، عامله كبوابة", author: "جو جيرارد" },
                { text: "سارة بلاكلي بدأت Spanx بـ 5000 دولار فقط — نجحت لأنها باعت الحل وليس المنتج", author: "سارة بلاكلي" },
                { text: "هوارد شولتز أُرفض من 242 بنكاً قبل أن يموّل ستاربكس — المثابرة تصنع الإمبراطوريات", author: "هوارد شولتز" },
                { text: "مارك بينيوف بنى Salesforce من الصفر بفكرة واحدة: البرمجيات كخدمة — البساطة تفوز", author: "مارك بينيوف" },
                { text: "كولونيل ساندرز أُرفضت وصفته 1009 مرات قبل أن تقبلها مطعم — لا تتوقف", author: "كولونيل ساندرز" },
                { text: "ستيف جوبز لم يبع تقنية — باع تجربة حياة أفضل وأبسط", author: "ستيف جوبز" },
                { text: "والت ديزني أُفلس 7 مرات وطُرد لأنه 'يفتقر للإبداع' — الرؤية أقوى من الرفض", author: "والت ديزني" },
                { text: "إيلون ماسك خاطر بآخر أمواله على SpaceX وTesla — الإيمان بمنتجك هو أقوى أداة بيع", author: "إيلون ماسك" },

                // ── فن البيع والتفاوض ──
                { text: "لا تبيع بالمنطق فقط — العميل يقرر بالعاطفة ويبرر بالمنطق", author: "أنطونيو داماسيو" },
                { text: "أقوى كلمة في المبيعات ليست 'اشترِ' بل 'لأنّ' — الناس تحتاج سبباً", author: "روبرت تشالديني" },
                { text: "اسأل أسئلة ذكية بدل أن تقدم عروضاً — من يسأل يقود المحادثة", author: "نيل راكهام" },
                { text: "في التفاوض، لا تتنازل مجاناً — كل تنازل يجب أن يقابله شيء", author: "كريس فوس" },
                { text: "العميل لا يهتم بميزات منتجك — يهتم بكيف ستتغير حياته بعد الشراء", author: "سايمون سينك" },
                { text: "بِع كما لو أنك تنصح صديقاً — الصدق أقوى تقنية بيع في العالم", author: "زيغ زيغلار" },
                { text: "استمع ضعف ما تتكلم — أذناك اثنتان وفمك واحد لسبب", author: "دايل كارنيجي" },
                { text: "لا تتكلم عن نفسك — تكلم عن عميلك ومشاكله وأحلامه", author: "دونالد ميلر" },
                { text: "أقوى عرض تقدمي هو شهادة عميل سابق ناجح", author: "روبرت تشالديني" },
                { text: "السعر اعتراض فقط حين لا يرى العميل قيمة كافية", author: "غرانت كاردون" },

                // ── المثابرة والتحفيز ──
                { text: "المبيعات ليست مهنة للضعفاء — هي ميدان للمحاربين الذين لا يستسلمون", author: "غرانت كاردون" },
                { text: "في كل صباح لديك خيار: أن تكون متوسطاً أو استثنائياً. اختر", author: "هال إلرود" },
                { text: "النجاح عادة وليس حدثاً — كرر العادات الصحيحة يومياً", author: "أرسطو" },
                { text: "لا تقارن نفسك بالآخرين — قارن نفسك بمن كنت أمس", author: "جوردان بيترسون" },
                { text: "أنجح البائعين ليسوا الأذكى — هم الأكثر انضباطاً", author: "جيب بلونت" },
                { text: "الفرق بين البائع العادي والنجم: النجم يتابع، العادي ينتظر", author: "مايك واينبرغ" },
                { text: "كل يوم بدون مكالمة بيع هو يوم ضائع — الأرقام لا تكذب", author: "فابيان فريدريكسون" },
                { text: "الخوف من الرفض يكلفك أكثر من الرفض نفسه — تحرك", author: "تيم فيريس" },

                // ── بناء العلاقات ──
                { text: "الناس يشترون من أشخاص يعرفونهم ويحبونهم ويثقون بهم", author: "بوب بيرغ" },
                { text: "أنت لا تغلق صفقة، أنت تفتح علاقة طويلة الأمد", author: "بو بينيت" },
                { text: "اجعل عميلك بطل القصة وليس شركتك — هو البطل وأنت المرشد", author: "دونالد ميلر" },
                { text: "أغلى استثمار في المبيعات هو الوقت الذي تقضيه في فهم عميلك", author: "ستيفن شيفمان" },
                { text: "العلاقة التي تبنيها اليوم هي الصفقة التي تغلقها غداً", author: "هارفي ماكاي" },
                { text: "كل تواصل مع عميل هو فرصة لبناء ولاء مدى الحياة", author: "جيف بيزوس" },
                { text: "لا تبع وتمشي — تابع واخدم، والعميل سيبيع لك بنفسه", author: "جو جيرارد" },
                { text: "أفضل مصدر لعملاء جدد هو عملاؤك الحاليون — اطلب التوصية", author: "بوب بيرغ" },

                // ── عقلية البائع المحترف ──
                { text: "البائع المحترف لا يبيع — يساعد الناس على اتخاذ قرارات أفضل", author: "ماثيو ديكسون" },
                { text: "توقف عن البيع وابدأ في حل المشاكل — المبيعات ستتبعك", author: "مارك روبرج" },
                { text: "المبيعات ليست إقناعاً — هي فن اكتشاف ما يحتاجه العميل فعلاً", author: "نيل راكهام" },
                { text: "ليس المهم أن تكون الأرخص — المهم أن تكون الأفضل قيمة", author: "وارن بافيت" },
                { text: "العميل يتذكر الخدمة أطول بكثير مما يتذكر السعر", author: "لورين فليس" },
                { text: "اعرف منتجك كخبير واعرف عميلك كصديق — هذه هي المعادلة", author: "بريان تريسي" },
                { text: "المبيعات مرآة — كلما أعطيت أكثر، عاد إليك أكثر", author: "زيغ زيغلار" },
                { text: "لا يوجد منتج سيء، يوجد بائع لم يجد الزاوية الصحيحة للعرض", author: "أوج ماندينو" },
                { text: "أقوى سلاح في ترسانتك هو الاستعداد — حضّر قبل كل مكالمة", author: "أنتوني يانارينو" },
                { text: "اجعل هدفك أن يقول العميل 'أنا محظوظ إني تعاملت معك'", author: "شيب هايكن" },
                { text: "البائع المتميز يتعلم من كل صفقة خسرها أكثر مما يحتفل بما ربحها", author: "مارك هنتر" },
                { text: "لا تكن مندوب مبيعات — كن مستشاراً موثوقاً يلجأ إليه العميل", author: "ماثيو ديكسون" },
              ];
              const hourIndex = Math.floor(Date.now() / 3600000) % quotes.length;
              const q = quotes[hourIndex];
              return (
                <>
                  <div className="mt-2 flex items-center gap-2 px-3 py-2 rounded-lg bg-gradient-to-l from-amber/[0.08] via-cc-purple/[0.05] to-transparent border border-amber/15">
                    <span className="text-lg">🔥</span>
                    <div className="flex-1">
                      <p className="text-[13px] font-medium text-amber italic leading-tight">"{q.text}"</p>
                      <p className="text-[12px] text-cc-purple mt-0.5 font-semibold">📖 {q.author}</p>
                    </div>
                    <button
                      onClick={toggleCommitment}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-semibold transition-all ${
                        hasCommitted
                          ? "bg-green-500/15 text-green-600 border border-green-500/30"
                          : "bg-muted/50 text-muted-foreground border border-border hover:bg-amber/10 hover:text-amber hover:border-amber/30"
                      }`}
                    >
                      <ThumbsUp className={`w-3 h-3 ${hasCommitted ? "fill-green-500" : ""}`} />
                      {hasCommitted ? "ملتزم" : "ألتزم"}
                      {commitments.length > 0 && (
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber/20 text-amber text-[11px] font-bold">
                          {commitments.length}
                        </span>
                      )}
                    </button>
                  </div>
                  {commitments.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1 px-3">
                      {commitments.map((c) => (
                        <span key={c.user_name} className="text-[11px] px-1.5 py-0.5 rounded-full bg-green-500/10 text-green-600 border border-green-500/20">
                          {c.user_name}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/sales-guide">
            <Button variant="outline" className="gap-1.5">
              <BookOpen className="w-4 h-4" />
              دليل المبيعات
            </Button>
          </Link>
          <Button onClick={openAddModal} className="gap-1.5">
            <Plus className="w-4 h-4" />
            إضافة مبيع
          </Button>
        </div>
      </div>

      {/* ─── Tab Bar ─── */}
      <div className="flex items-center gap-1 p-1 bg-card border border-border rounded-2xl w-fit">
        {(["يومي", "تحليلات"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => switchTab(tab)}
            className={`flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-semibold transition-all ${
              activeTab === tab
                ? tab === "يومي"
                  ? "bg-cyan/15 text-cyan border border-cyan/30"
                  : "bg-cc-purple/15 text-cc-purple border border-cc-purple/30"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab === "يومي" ? "⭐ يومي" : "📊 تحليلات"}
          </button>
        ))}
      </div>

      {activeTab === "يومي" && (
        <div className="space-y-6">
      {/* ─── Daily Employee KPI Strip ─── */}
      {!loading && (() => {
        const todayClosedDeals = deals.filter(d => {
          if (d.stage !== "مكتملة") return false;
          const ts = d.close_date || d.updated_at;
          if (!ts) return false;
          try { return dateToLocal(new Date(ts)) === todayStr; } catch { return false; }
        });
        const todayClosedCount = todayClosedDeals.length;
        const todayRevenue = todayClosedDeals.reduce((s, d) => s + dv(d), 0);
        const pct = kpiGoal > 0 ? Math.min(100, Math.round((todayClosedCount / kpiGoal) * 100)) : 0;
        const goalReached = todayClosedCount >= kpiGoal && kpiGoal > 0;

        /* greeting based on current hour */
        const currentHour = new Date().getHours();
        const greetingTime = currentHour < 12 ? "صباح الإنجاز" : currentHour < 17 ? "مساء الطموح" : "مساء النجاح";
        const employeeName = authUser?.name ? authUser.name.split(" ")[0] : "أخي";

        /* motivational messages — cycling per minute so they change without page reload */
        const WELCOME_MSGS = [
          { icon: "🎯", text: `هدفك اليوم ${kpiGoal} صفقة — كل مكالمة تقربك خطوة` },
          { icon: "🔥", text: "الأبطال لا ينتظرون الظروف — يصنعونها بأيديهم" },
          { icon: "💡", text: "يوم جديد = فرصة جديدة. ابدأ بأول اتصال الآن!" },
          { icon: "⚡", text: "الفرق بين الممتاز والعادي: الممتاز يبدأ قبل ما يستعد" },
          { icon: "🚀", text: "النجاح عادة يومية — ابدأ يومك بقرار واحد: سأغلق اليوم" },
          { icon: "💪", text: "كل رفض يقربك من قبول — لا تتوقف بعد أول 'لا'" },
          { icon: "🌟", text: "أفضل وقت لتسجيل أول صفقة اليوم هو الآن" },
        ];
        const welcomeMsg = WELCOME_MSGS[Math.floor(Date.now() / 60000) % WELCOME_MSGS.length];

        /* 2-hour warning: show if less than 2 hours until 5 PM and zero completions today */
        const twoHourAlert = !countdown.timeUp && countdown.h < 2 && todayClosedCount === 0;
        const ALERT_MSGS = [
          "لديك أقل من ساعتين — اتصل الآن بأكثر عميل مهيّأ لديك",
          "الساعة تدق! ركّز على صفقة واحدة فقط وأغلقها",
          "قبل نهاية اليوم — حدّد عميلاً واحداً وأعطه كل تركيزك",
          "الوقت ينفد! تواصل مع أقرب عميل لك للإغلاق",
        ];
        const alertMsg = ALERT_MSGS[new Date().getMinutes() % ALERT_MSGS.length];

        const KPI_GOAL_MSGS = [
          "🏆 أتممت هدفك اليومي! أنت نجم الفريق",
          "🔥 وصلت لهدفك! هذا ما يميّز الكبار",
          "⚡ الهدف محقّق! واصل بنفس الزخم",
          "💪 أنجزت هدفك! الفريق يفخر بك",
          "🚀 عظيم! بلغت هدفك اليومي — هل تضيف المزيد؟",
        ];
        const kpiMsg = KPI_GOAL_MSGS[todayClosedCount % KPI_GOAL_MSGS.length];

        return (
          <div className="space-y-3">
            {/* Welcome banner */}
            <div className={`rounded-2xl border px-5 py-4 bg-gradient-to-l ${goalReached ? "from-cc-green/15 via-amber/5 to-transparent border-cc-green/30" : "from-cc-purple/10 via-cyan/5 to-transparent border-cc-purple/20"}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center text-lg font-extrabold shrink-0 ${goalReached ? "bg-cc-green/20 text-cc-green" : "bg-cc-purple/20 text-cc-purple"}`}>
                    {employeeName.charAt(0)}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-foreground">
                      {greetingTime}، {employeeName}! {goalReached ? "🏆" : "👋"}
                    </p>
                    {goalReached ? (
                      <p className="text-[13px] text-cc-green font-semibold mt-0.5">{kpiMsg}</p>
                    ) : (
                      <p className="text-[13px] text-muted-foreground mt-0.5">
                        <span className="text-amber font-bold">{welcomeMsg.icon}</span>{" "}
                        {welcomeMsg.text}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-left shrink-0 hidden sm:block">
                  <p className="text-[11px] text-muted-foreground">الوقت المتبقي</p>
                  <p className={`text-sm font-mono font-bold ${countdown.h < 1 ? "text-cc-red" : countdown.h < 2 ? "text-amber" : "text-foreground"}`}>
                    {countdown.timeUp ? "انتهى الدوام" : `${countdown.h}:${String(countdown.m).padStart(2, "0")}:${String(countdown.s).padStart(2, "0")}`}
                  </p>
                </div>
              </div>
            </div>

            {/* 2-hour end-of-day alert */}
            {twoHourAlert && (
              <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-cc-red/10 border border-cc-red/30">
                <AlertTriangle className="w-5 h-5 text-cc-red shrink-0 animate-bounce" />
                <div className="flex-1">
                  <p className="text-[13px] font-bold text-cc-red">تنبيه — أقل من ساعتين على نهاية الدوام</p>
                  <p className="text-[12px] text-muted-foreground mt-0.5">{alertMsg}</p>
                </div>
                <span className="text-cc-red font-mono font-bold text-sm shrink-0">
                  {countdown.h}:{String(countdown.m).padStart(2, "0")}
                </span>
              </div>
            )}

            {/* KPI numbers strip */}
            <div className={`rounded-2xl border px-5 py-4 ${goalReached ? "bg-cc-green/[0.04] border-cc-green/20" : "cc-card border-border"}`}>
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-cc-purple" />
                  <span className="text-sm font-bold text-foreground">هدف اليوم</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] text-muted-foreground">الهدف:</span>
                  {kpiGoalEditing ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        value={kpiGoalInput}
                        onChange={e => setKpiGoalInput(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") saveKpiGoal(); if (e.key === "Escape") setKpiGoalEditing(false); }}
                        autoFocus
                        className="w-14 text-center text-[13px] bg-card border border-amber/40 rounded-lg px-2 py-0.5 text-foreground"
                      />
                      <button onClick={saveKpiGoal} className="text-[12px] px-2 py-0.5 rounded-lg bg-cc-green/15 text-cc-green border border-cc-green/30 hover:bg-cc-green/25">حفظ</button>
                      <button onClick={() => setKpiGoalEditing(false)} className="text-[12px] px-2 py-0.5 rounded-lg bg-muted/50 text-muted-foreground border border-border">إلغاء</button>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setKpiGoalInput(String(kpiGoal)); setKpiGoalEditing(true); }}
                      className="flex items-center gap-1 text-[13px] font-bold text-amber hover:underline"
                    >
                      {kpiGoal} صفقة
                      <Pencil className="w-3 h-3 opacity-60" />
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 mb-3">
                <div className="rounded-xl bg-card border border-border px-4 py-3 text-center">
                  <p className="text-[11px] text-muted-foreground mb-1">الهدف اليومي</p>
                  <p className="text-2xl font-extrabold text-amber">{kpiGoal}</p>
                  <p className="text-[11px] text-muted-foreground">صفقة</p>
                </div>
                <div className={`rounded-xl border px-4 py-3 text-center ${goalReached ? "bg-cc-green/10 border-cc-green/30" : "bg-card border-border"}`}>
                  <p className="text-[11px] text-muted-foreground mb-1">مكتمل اليوم</p>
                  <p className={`text-2xl font-extrabold ${goalReached ? "text-cc-green" : "text-foreground"}`}>{todayClosedCount}</p>
                  <p className="text-[11px] text-muted-foreground">صفقة</p>
                </div>
                <div className="rounded-xl bg-card border border-border px-4 py-3 text-center">
                  <p className="text-[11px] text-muted-foreground mb-1">إيراد اليوم</p>
                  <p className="text-2xl font-extrabold text-cc-green">{formatMoney(todayRevenue)}</p>
                  <p className="text-[11px] text-muted-foreground">ر.س</p>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-muted-foreground">التقدم نحو الهدف</span>
                  <span className={`font-bold ${goalReached ? "text-cc-green" : pct >= 50 ? "text-amber" : "text-muted-foreground"}`}>{pct}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${goalReached ? "bg-cc-green" : pct >= 50 ? "bg-amber" : "bg-cyan"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {goalReached
                    ? `أحسنت! أكملت ${todayClosedCount} من ${kpiGoal} صفقة`
                    : todayClosedCount === 0
                      ? `ابدأ بأول صفقة اليوم — الهدف ${kpiGoal} صفقة`
                      : `${kpiGoal - todayClosedCount} صفقة متبقية لإتمام هدف اليوم`}
                </p>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── طابور «مطلوب مني اتصال» ─── */}
      <MyCallRequests />

      {/* ─── Stage Summary Cards ─── */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
        {loading
          ? Array.from({ length: 6 }).map((_, i) => <StatCardSkeleton key={i} />)
          : STAGE_SUMMARY.map((s) => {
              const data = stageCounts[s.stage] || { count: 0, value: 0 };
              const pct = totalDeals > 0 ? Math.round((data.count / totalDeals) * 100) : 0;
              return (
                <StatCard
                  key={s.stage}
                  value={String(data.count)}
                  label={s.stage}
                  color={s.color}
                  progress={pct}
                  icon={s.icon}
                  subtext={formatMoney(data.value)}
                  hint={s.hint}
                  onClick={() => setStageFilter(stageFilter === s.stage ? null : s.stage)}
                  active={stageFilter === s.stage}
                />
              );
            })}
      </div>

      {/* ─── Deal-close motivational banner ─── */}
      {closeBanner && (
        <div className="relative flex items-center gap-4 px-5 py-4 rounded-2xl bg-gradient-to-l from-amber/20 via-cc-green/10 to-cyan/10 border border-amber/30 animate-pulse-once overflow-hidden">
          <div className="text-4xl">🎊</div>
          <div className="flex-1">
            <p className="text-base font-extrabold text-amber">{closeBanner.msg}</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              تم إغلاق صفقة <span className="font-bold text-foreground">{closeBanner.name}</span> بقيمة <span className="font-bold text-cc-green">{formatMoneyFull(closeBanner.value)}</span>
            </p>
          </div>
          <div className="text-4xl">🎊</div>
          <button onClick={() => setCloseBanner(null)} className="absolute top-2 left-3 text-muted-foreground hover:text-foreground text-xs">✕</button>
        </div>
      )}

      {/* ─── Daily Focus / Stage Boxes ─── */}
      {!loading && (() => {
        const trialDeals = dateFilteredDeals.filter(d => d.stage === "تجريبي");
        const oldTrials = trialDeals.filter(d => Math.floor((Date.now() - new Date(d.deal_date || d.created_at).getTime()) / 86400000) >= 7);

        // مبيعات الدعم: كل المراحل. المكتبية: الصناديق الثلاثة الأساسية.
        const configs = isOffice ? OFFICE_STAGE_BOXES : SUPPORT_STAGE_BOXES;
        const boxes = configs.map(cfg => {
          const stageDeals = dateFilteredDeals.filter(d => d.stage === cfg.key);
          const value = stageDeals.reduce((s, d) => s + dv(d), 0);
          let sublabel = cfg.sublabel;
          let badge: number | null = null;
          if (cfg.key === "تجريبي") {
            sublabel = oldTrials.length > 0 ? `${oldTrials.length} منهم +7 أيام ⚠️` : cfg.sublabel;
            badge = oldTrials.length > 0 ? oldTrials.length : null;
          }
          return { key: cfg.key, icon: cfg.icon, label: cfg.label, sublabel, badge, count: stageDeals.length, value, color: STAGE_BOX_COLORS[cfg.color] };
        })
        // في الدعم: نخفي المراحل الفارغة (العدد 0). المكتبية تبقى ثابتة.
        .filter(b => isOffice || b.count > 0);

        if (boxes.length === 0) return null;

        const gridCols = isOffice ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4";

        return (
          <div className={`grid ${gridCols} gap-3`}>
            {boxes.map(b => (
              <button
                key={b.key}
                onClick={() => {
                  setStageFilter(stageFilter === b.key ? null : b.key);
                  setTimeout(() => document.getElementById("sales-table")?.scrollIntoView({ behavior: "smooth" }), 50);
                }}
                className={`rounded-2xl p-4 text-right transition-all border ${
                  stageFilter === b.key ? b.color.active : `cc-card border-transparent ${b.color.card}`
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-2xl font-extrabold ${b.color.num}`}>{b.count}</span>
                  <div className="flex items-center gap-1">
                    {b.badge !== null && (
                      <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-cc-red/15 text-cc-red border border-cc-red/20">
                        {b.badge}
                      </span>
                    )}
                    <span className="text-xl">{b.icon}</span>
                  </div>
                </div>
                <p className="text-sm font-bold text-foreground">{b.label}</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">{b.sublabel}</p>
                {b.value > 0 && (
                  <p className={`text-[12px] font-bold mt-1.5 ${b.color.num}`}>{formatMoney(b.value)}</p>
                )}
              </button>
            ))}
          </div>
        );
      })()}

      {/* ─── Deals Table ─── */}
      <div id="sales-table" className="cc-card rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={toggleDealsTable}
          aria-expanded={dealsTableOpen}
          aria-controls="sales-table-body"
          className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.03] transition-colors text-right"
        >
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-foreground">قائمة الصفقات</h3>
            <span className="text-[12px] text-muted-foreground">({listDeals.length})</span>
            {listDeals.length > 0 && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-cc-green/15 text-cc-green border border-cc-green/30">
                فعلية {listActualCount}
              </span>
            )}
          </div>
          <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${dealsTableOpen ? "" : "-rotate-90"}`} />
        </button>
        {(listDeals.length > 0 || dupOnly || noValueOnly || noPayDateOnly) && (
          <div className="px-4 pb-3 space-y-1.5 text-[11px]">
            {(noPayDateCount > 0 || noPayDateOnly) && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setNoPayDateOnly((v) => !v)}
                  title="الصفقة المكتملة بدون تاريخ دفع ما تنحسب في المبيعات — افتحها وحدد تاريخ الدفع"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold border transition-colors ${
                    noPayDateOnly
                      ? "bg-rose-400 text-rose-950 border-rose-500 ring-1 ring-rose-400/50"
                      : "bg-rose-400/10 text-rose-600 dark:text-rose-400 border-rose-500/40 hover:bg-rose-400/20"
                  }`}
                >
                  💳 مكتملة بدون تاريخ دفع {noPayDateCount}
                </button>
                {noPayDateOnly && (
                  <button type="button" onClick={() => setNoPayDateOnly(false)} className="text-[11px] text-cyan hover:underline">
                    ✕ عرض الكل
                  </button>
                )}
              </div>
            )}
            {(noValueCount > 0 || noValueOnly) && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setNoValueOnly((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold border transition-colors ${
                    noValueOnly
                      ? "bg-amber-400 text-amber-950 border-amber-500 ring-1 ring-amber-400/50"
                      : "bg-amber-400/10 text-amber-600 dark:text-amber-400 border-amber-500/40 hover:bg-amber-400/20"
                  }`}
                >
                  📝 صفقات متقدمة بدون قيمة {noValueCount}
                </button>
                {noValueOnly && (
                  <button type="button" onClick={() => setNoValueOnly(false)} className="text-[11px] text-cyan hover:underline">
                    ✕ عرض الكل
                  </button>
                )}
              </div>
            )}
            {(duplicateCount > 0 || dupOnly) && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setDupOnly((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold border transition-colors ${
                    dupOnly
                      ? "bg-amber-400 text-amber-950 border-amber-500 ring-1 ring-amber-400/50"
                      : "bg-amber-400/10 text-amber-600 dark:text-amber-400 border-amber-500/40 hover:bg-amber-400/20"
                  }`}
                >
                  <AlertTriangle className="w-3 h-3" />
                  مكرر {duplicateCount}
                </button>
                {dupOnly && (
                  <button type="button" onClick={() => setDupOnly(false)} className="text-[11px] text-cyan hover:underline">
                    ✕ عرض الكل
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => toggleBreakdownFilter(BREAKDOWN_ACTUAL)}
                className={`px-1.5 py-0.5 rounded-md font-semibold text-cc-green shrink-0 border transition-colors ${
                  breakdownFilter === BREAKDOWN_ACTUAL ? "bg-cc-green/15 border-cc-green/40 ring-1 ring-cc-green/30" : "border-transparent hover:bg-cc-green/[0.08]"
                }`}
              >
                ✅ فعلية {dealsBreakdown.actualCount}:
              </button>
              {dealsBreakdown.actual.map(([st, c]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => toggleBreakdownFilter(st)}
                  className={`px-1.5 py-0.5 rounded-md border transition-colors ${
                    breakdownFilter === st ? "bg-cyan/15 border-cyan/40 ring-1 ring-cyan/30 text-foreground" : "bg-white/[0.04] border-border text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"
                  }`}
                >
                  {st} <span className={`font-bold ${STAGE_TEXT_COLOR[STAGE_BADGE_COLOR[st] || "cyan"]}`}>{c}</span>
                </button>
              ))}
            </div>
            {dealsBreakdown.nonActualCount > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => toggleBreakdownFilter(BREAKDOWN_NON_ACTUAL)}
                  className={`px-1.5 py-0.5 rounded-md font-semibold text-muted-foreground shrink-0 border transition-colors ${
                    breakdownFilter === BREAKDOWN_NON_ACTUAL ? "bg-white/[0.08] border-white/20 ring-1 ring-white/15 text-foreground" : "border-transparent hover:bg-white/[0.06]"
                  }`}
                >
                  📞 محاولات اتصال {dealsBreakdown.nonActualCount}:
                </button>
                {dealsBreakdown.nonActual.map(([st, c]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => toggleBreakdownFilter(st)}
                    className={`px-1.5 py-0.5 rounded-md border transition-colors ${
                      breakdownFilter === st ? "bg-cyan/15 border-cyan/40 ring-1 ring-cyan/30 text-foreground" : "bg-white/[0.02] border-border/60 text-muted-foreground/80 hover:bg-white/[0.06] hover:text-foreground"
                    }`}
                  >
                    {st} <span className="font-bold">{c}</span>
                  </button>
                ))}
              </div>
            )}
            {repBreakdown.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 font-semibold text-cc-blue shrink-0">👤 الموكل له:</span>
                {repBreakdown.map(([rep, r]) => (
                  <button
                    key={rep}
                    type="button"
                    onClick={() => toggleBreakdownRep(rep)}
                    className={`px-1.5 py-0.5 rounded-md border transition-colors ${
                      breakdownRep === rep ? "bg-cc-blue/15 border-cc-blue/40 ring-1 ring-cc-blue/30 text-foreground" : "bg-white/[0.04] border-border text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"
                    }`}
                  >
                    {rep} <span className="font-bold text-foreground">{r.total}</span>
                    <span className="text-muted-foreground/70"> · فعلية </span>
                    <span className="font-bold text-cc-green">{r.actual}</span>
                  </button>
                ))}
              </div>
            )}
            {adderBreakdown.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 font-semibold text-cc-purple shrink-0">➕ من أضاف:</span>
                {adderBreakdown.map(([name, r]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleBreakdownAdder(name)}
                    className={`px-1.5 py-0.5 rounded-md border transition-colors ${
                      breakdownAdder === name ? "bg-cc-purple/15 border-cc-purple/40 ring-1 ring-cc-purple/30 text-foreground" : "bg-white/[0.04] border-border text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"
                    }`}
                  >
                    {name} <span className="font-bold text-foreground">{r.total}</span>
                    <span className="text-muted-foreground/70"> · فعلية </span>
                    <span className="font-bold text-cc-green">{r.actual}</span>
                  </button>
                ))}
              </div>
            )}
            {(breakdownFilter || breakdownRep || breakdownAdder) && (
              <button
                type="button"
                onClick={() => { setBreakdownFilter(null); setBreakdownRep(null); setBreakdownAdder(null); }}
                className="text-[11px] text-cyan hover:underline"
              >
                ✕ إلغاء التحديد — عرض الكل ({listDeals.length})
              </button>
            )}
          </div>
        )}
        {dealsTableOpen && (
        <div id="sales-table-body" className="overflow-x-auto border-t border-border">
        {/* Date filter */}
        <div className="px-4 pt-3 pb-0 flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-muted-foreground shrink-0">الفترة:</span>
          {(["الجميع", "اليوم", "أمس", "الأسبوع", "الشهر", "الشهر الماضي", "مخصص"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setTableDateFilter(f === "الجميع" || tableDateFilter === f ? null : f)}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold transition-colors border ${
                (f === "الجميع" ? !tableDateFilter : tableDateFilter === f)
                  ? "bg-cyan/15 text-cyan border-cyan/30"
                  : "text-muted-foreground border-transparent hover:text-foreground hover:bg-white/[0.06]"
              }`}
            >
              {f}
            </button>
          ))}
          {tableDateFilter === "مخصص" && (
            <div className="flex items-center gap-1.5">
              <input type="date" value={tableCustomFrom} onChange={e => setTableCustomFrom(e.target.value)}
                className="text-[12px] bg-card border border-border rounded-lg px-2 py-1 text-foreground" />
              <span className="text-xs text-muted-foreground">—</span>
              <input type="date" value={tableCustomTo} onChange={e => setTableCustomTo(e.target.value)}
                className="text-[12px] bg-card border border-border rounded-lg px-2 py-1 text-foreground" />
            </div>
          )}
        </div>
        <div className="p-4 pb-0 flex items-center gap-3 flex-wrap">
          <Input
            value={clientSearch}
            onChange={(e) => setClientSearch(e.target.value)}
            placeholder="ابحث باسم العميل أو رقم الجوال..."
            className="max-w-xs"
          />
          <button
            onClick={() => setSearchAllTime((v) => !v)}
            title={searchAllTime ? "البحث في كل الفترات — انقر لتقييده بالفترة المحددة" : "انقر للبحث في كل الفترات"}
            className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg border font-semibold transition-all whitespace-nowrap ${
              searchAllTime
                ? "bg-amber-500/20 border-amber-400/50 text-amber-400 ring-1 ring-amber-400/30"
                : "border-border text-muted-foreground hover:text-foreground hover:bg-white/[0.06]"
            }`}
          >
            🔍 كل الفترات
          </button>
          {/* Trial age quick-filters */}
          <button
            onClick={() => setTrialDaysFilter(trialDaysFilter === 7 ? null : 7)}
            className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg border font-semibold transition-all whitespace-nowrap ${
              trialDaysFilter === 7
                ? "bg-cc-blue/20 border-cc-blue/50 text-cc-blue ring-1 ring-cc-blue/30"
                : "bg-cc-blue/[0.06] border-cc-blue/20 text-cc-blue/70 hover:border-cc-blue/40 hover:text-cc-blue"
            }`}
            title="عرض التجريبي الذي مضى عليه أكثر من 7 أيام"
          >
            <FlaskConical className="w-3 h-3" />
            تجريبي +7ي
          </button>
          <button
            onClick={() => setTrialDaysFilter(trialDaysFilter === 14 ? null : 14)}
            className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg border font-semibold transition-all whitespace-nowrap ${
              trialDaysFilter === 14
                ? "bg-amber/20 border-amber/50 text-amber ring-1 ring-amber/30"
                : "bg-amber/[0.06] border-amber/25 text-amber/70 hover:border-amber/45 hover:text-amber"
            }`}
            title="عرض التجريبي الذي مضى عليه أكثر من 14 يوم"
          >
            <FlaskConical className="w-3 h-3" />
            تجريبي +14ي
          </button>
          <button
            onClick={() => setTrialDaysFilter(trialDaysFilter === 30 ? null : 30)}
            className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg border font-semibold transition-all whitespace-nowrap ${
              trialDaysFilter === 30
                ? "bg-cc-red/20 border-cc-red/60 text-cc-red ring-1 ring-cc-red/30"
                : "bg-cc-red/[0.08] border-cc-red/35 text-cc-red/80 hover:border-cc-red/55 hover:text-cc-red"
            }`}
            title="عرض التجريبي الذي مضى عليه أكثر من 30 يوم"
          >
            <FlaskConical className="w-3 h-3" />
            تجريبي +30ي
          </button>
          {/* صفقات جاري التعامل معها بلا ملاحظة مكتوبة في السجل — التحديثات التلقائية لا تُحتسب */}
          {([
            { key: "never", label: "📝 بدون تحديث أبداً", title: "ما فيها أي ملاحظة مكتوبة في السجل" },
            { key: 3, label: "📝 بدون تحديث +3ي", title: "ما انكتب عنها شي في السجل آخر 3 أيام" },
            { key: 7, label: "📝 بدون تحديث +7ي", title: "ما انكتب عنها شي في السجل آخر 7 أيام" },
          ] as const).map((opt) => (
            <button
              key={opt.key}
              onClick={() => setNoLogFilter(noLogFilter === opt.key ? null : opt.key)}
              className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg border font-semibold transition-all whitespace-nowrap ${
                noLogFilter === opt.key
                  ? "bg-cc-purple/20 border-cc-purple/50 text-cc-purple ring-1 ring-cc-purple/30"
                  : "bg-cc-purple/[0.06] border-cc-purple/20 text-cc-purple/70 hover:border-cc-purple/40 hover:text-cc-purple"
              }`}
              title={`صفقات جاري التعامل معها (غير مكتملة أو مرفوضة) — ${opt.title}`}
            >
              {opt.label}
              {noLogFilter === opt.key && noLogCount !== null && <span className="font-bold">({noLogCount})</span>}
            </button>
          ))}
          {/* صفقات فيها منشن اتصال لفريق الاتصال */}
          <button
            onClick={() => setCallMentionOnly(!callMentionOnly)}
            className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg border font-semibold transition-all whitespace-nowrap ${
              callMentionOnly
                ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-400 ring-1 ring-emerald-500/30"
                : "bg-emerald-500/[0.06] border-emerald-500/20 text-emerald-400/70 hover:border-emerald-500/40 hover:text-emerald-400"
            }`}
            title="الصفقات اللي فيها منشن لمنال أو تغريد أو عواطف أو هنا أو علي أو مريم"
          >
            📞 منشن اتصال
            {callMentionOnly && callMentionIds && <span className="font-bold">({baseListDeals.length})</span>}
          </button>
          {filteredDeals.length > 0 && filteredDeals.every((d) => dailyTargetIds.has(d.id)) ? (
            <button onClick={deselectAll} className="text-[12px] px-2.5 py-1.5 rounded-lg border border-cc-red/30 text-cc-red hover:bg-cc-red/10 transition-colors whitespace-nowrap">
              <SquareCheck className="w-3 h-3 inline-block ml-1" />إلغاء تحديد الكل
            </button>
          ) : (
            <button onClick={selectAllVisible} className="text-[12px] px-2.5 py-1.5 rounded-lg border border-cyan/30 text-cyan hover:bg-cyan/10 transition-colors whitespace-nowrap">
              <SquareCheck className="w-3 h-3 inline-block ml-1" />تحديد الكل
            </button>
          )}
        </div>
        {/* ─── Stage / Category / Target filters ─── */}
        <div className="p-4 pt-3 pb-0 flex items-center gap-2 flex-wrap">
          {/* Stage filter */}
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <select
              value={stageFilter ?? ""}
              onChange={(e) => setStageFilter(e.target.value || null)}
              className="text-[12px] bg-card border border-border rounded-lg px-2 py-1.5 text-foreground focus:outline-none focus:border-cyan/50"
            >
              <option value="">كل المراحل</option>
              {STAGES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          {/* Category filter */}
          <div className="flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <select
              value={categoryFilter ?? ""}
              onChange={(e) => setCategoryFilter(e.target.value || null)}
              disabled={categoryOptions.length === 0}
              className="text-[12px] bg-card border border-border rounded-lg px-2 py-1.5 text-foreground focus:outline-none focus:border-cyan/50 disabled:opacity-50 disabled:cursor-not-allowed"
              title={categoryOptions.length === 0 ? "لا توجد تصنيفات مضافة بعد" : undefined}
            >
              <option value="">كل التصنيفات</option>
              {categoryOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          {/* Source filter */}
          <div className="flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <select
              value={sourceFilter ?? ""}
              onChange={(e) => setSourceFilter(e.target.value || null)}
              className="text-[12px] bg-card border border-border rounded-lg px-2 py-1.5 text-foreground focus:outline-none focus:border-cyan/50"
            >
              <option value="">كل المصادر</option>
              {sourceOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          {/* Target-only toggle */}
          <button
            onClick={() => setTargetOnly((v) => !v)}
            className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg border font-semibold transition-all whitespace-nowrap ${
              targetOnly
                ? "bg-cyan/20 border-cyan/50 text-cyan ring-1 ring-cyan/30"
                : "border-border text-muted-foreground hover:text-foreground hover:bg-white/[0.06]"
            }`}
            title="عرض صفقات قائمة الاستهداف فقط"
          >
            <Target className="w-3.5 h-3.5" />
            الهدف
          </button>
          {(stageFilter || categoryFilter || sourceFilter || targetOnly) && (
            <button
              onClick={() => { setStageFilter(null); setCategoryFilter(null); setSourceFilter(null); setTargetOnly(false); }}
              className="text-[12px] px-2.5 py-1.5 rounded-lg border border-transparent text-muted-foreground hover:text-foreground hover:bg-white/[0.06] transition-colors whitespace-nowrap"
            >
              ✕ مسح الفلاتر
            </button>
          )}
        </div>
        <Table id="sales-table-rows" className="scroll-mt-20">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-center">هدف</TableHead>
              <TableHead className="w-20">الكود</TableHead>
              <TableHead>العميل</TableHead>
              <TableHead>رقم الجوال</TableHead>
              <TableHead>المصدر</TableHead>
              <TableHead>التصنيف</TableHead>
              <TableHead>الباقة</TableHead>
              <TableHead>المرحلة</TableHead>
              <TableHead>النبضة</TableHead>
              <TableHead>القيمة</TableHead>
              <TableHead>الموكل له</TableHead>
              <TableHead>التاريخ</TableHead>
              <TableHead>تاريخ الدفع</TableHead>
              <TableHead>آخر تواصل</TableHead>
              <TableHead>أيام بدون تواصل</TableHead>
              <TableHead>ملاحظات</TableHead>
              <TableHead className="text-center">إجراءات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 6 }).map((_, index) => (
                <TableRow key={index}>
                  <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                  <TableCell><Skeleton className="h-6 w-16 rounded-full" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                  <TableCell>
                    <div className="flex items-center justify-center gap-1">
                      <Skeleton className="h-7 w-7 rounded-md" />
                      <Skeleton className="h-7 w-7 rounded-md" />
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : filteredDeals.length === 0 ? (
              <TableRow>
                <TableCell colSpan={17} className="text-center text-muted-foreground py-8">
                  {targetOnly ? "لا توجد صفقات في قائمة الاستهداف ضمن هذه الفلاتر" : categoryFilter ? `لا توجد مبيعات ضمن التصنيف "${categoryFilter}"` : sourceFilter ? `لا توجد مبيعات من المصدر "${sourceFilter}"` : stageFilter ? `لا توجد مبيعات في مرحلة "${stageFilter}"` : trialDaysFilter ? `لا يوجد تجريبي مضى عليه أكثر من ${trialDaysFilter} يوم` : "لا توجد مبيعات"}
                </TableCell>
              </TableRow>
            ) : (
              paginatedDeals.map((deal) => {
                const isTarget = dailyTargetIds.has(deal.id);
                const isTargetDone = isTarget && deal.stage === "مكتملة";
                const inTargeting = targetedDealIds.has(deal.id);
                const isHighlighted = highlightDealId === deal.id;
                const isDuplicate = otherDealsWithPhone(deal.client_phone, deal.id).length > 0;
                return (
                <TableRow
                  key={deal.id}
                  id={`deal-row-${deal.id}`}
                  className={`${isDuplicate ? "bg-amber-400/[0.12] hover:bg-amber-400/[0.18] shadow-[inset_-4px_0_0_0_rgb(245,158,11)]" : isTarget ? (isTargetDone ? "bg-cc-green/[0.04]" : "bg-cyan/[0.04]") : ""} ${
                    isHighlighted ? "ring-2 ring-inset ring-fuchsia-500/70 bg-fuchsia-500/[0.06] animate-pulse" : ""
                  }`}
                >
                  <TableCell className="text-center">
                    <button
                      onClick={() => toggleDailyTarget(deal)}
                      title={inTargeting ? "مُضاف إلى قائمة الاستهداف — انقر للإزالة" : "أضف إلى قائمة الاستهداف"}
                      className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${
                        isTargetDone ? "border-cc-green bg-cc-green text-white"
                        : isTarget ? "border-cyan bg-cyan/20 text-cyan"
                        : inTargeting ? "border-fuchsia-500/60 bg-fuchsia-500/10 text-fuchsia-400"
                        : "border-muted-foreground/30 hover:border-cyan/50"
                      }`}
                    >
                      {isTarget ? (
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      ) : inTargeting ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-400" />
                      ) : null}
                    </button>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs font-mono">
                    {deal.client_code || "—"}
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    <button
                      onClick={() => { setProfileQuery(deal.client_phone || deal.client_name); setProfileOpen(true); }}
                      className="hover:text-primary hover:underline transition-colors text-right"
                    >
                      {deal.client_name}
                    </button>
                    {isDuplicate && (
                      <span className="mr-1.5 inline-flex items-center gap-0.5 text-[11px] px-1.5 py-0.5 rounded bg-amber-400 text-amber-950 font-bold">
                        <AlertTriangle className="w-3 h-3" />مكرر
                      </span>
                    )}
                    {isTarget && !isTargetDone && (
                      <span className="mr-1.5 inline-block text-[11px] px-1.5 py-0.5 rounded bg-cyan/10 text-cyan font-medium">هدف اليوم</span>
                    )}
                    {isTargetDone && (
                      <span className="mr-1.5 inline-block text-[11px] px-1.5 py-0.5 rounded bg-cc-green/15 text-cc-green font-medium">تم الإنجاز</span>
                    )}
                    {inTargeting && !isTarget && (
                      <span className="mr-1.5 inline-block text-[11px] px-1.5 py-0.5 rounded bg-fuchsia-500/10 text-fuchsia-400 font-medium">في الاستهداف</span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs" dir="ltr">
                    <button
                      onClick={() => { if (deal.client_phone) { setProfileQuery(deal.client_phone); setProfileOpen(true); } }}
                      className={deal.client_phone ? "hover:text-primary hover:underline transition-colors" : ""}
                    >
                      {deal.client_phone ? formatPhone(deal.client_phone) : "—"}
                    </button>
                    {(() => {
                      const others = otherDealsWithPhone(deal.client_phone, deal.id);
                      if (others.length === 0) return null;
                      return (
                        <div className="mt-1 flex flex-wrap items-center gap-1" dir="rtl">
                          <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold">
                            <AlertTriangle className="w-3 h-3" />مكرر
                          </span>
                          {others.slice(0, 3).map((o) => (
                            <Link
                              key={o.id}
                              href={dealHref(o)}
                              onClick={() => { handledDealParam.current = null; }}
                              title={`${o.client_name}${o.stage ? ` — ${o.stage}` : ""}${o.sales_type === "support" ? " — مبيعات الدعم" : " — مبيعات المكتب"}`}
                              className="text-[10px] font-mono text-amber-600 dark:text-amber-400 underline hover:text-primary"
                            >
                              {o.client_code || "صفقة"}
                            </Link>
                          ))}
                          {others.length > 3 && <span className="text-[10px] text-muted-foreground">+{others.length - 3}</span>}
                        </div>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {deal.source || "—"}
                    {deal.campaign_month && <span className="block text-[10px] text-cyan">{campaignMonthLabel(deal.campaign_month)}</span>}
                  </TableCell>
                  <TableCell>
                    {deal.category ? (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-fuchsia-500/10 text-fuchsia-400 border border-fuchsia-500/20 whitespace-nowrap">
                        <Tag className="w-3 h-3" />{deal.category}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">{deal.plan || "—"}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <ColorBadge
                        text={deal.stage}
                        color={STAGE_BADGE_COLOR[deal.stage] || "blue"}
                      />
                      {deal.stage === "اعادة الاتصال في وقت اخر" && deal.callback_date && (
                        <span className={`text-[12px] px-1.5 py-0.5 rounded-full inline-flex items-center gap-1 w-fit ${
                          new Date(deal.callback_date).getTime() < Date.now()
                            ? "bg-red-500/15 text-red-400"
                            : new Date(deal.callback_date).getTime() - Date.now() < 3600000
                            ? "bg-amber-500/15 text-amber-400"
                            : "bg-sky-500/15 text-sky-400"
                        }`}>
                          📅 {new Date(deal.callback_date).toLocaleDateString("ar-SA")} — {new Date(deal.callback_date).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {(() => {
                      const h = getDealHealthScore(deal);
                      return (
                        <span className={`flex items-center gap-1 text-xs font-medium ${h.color}`} title={h.label}>
                          <span className="text-base leading-none">{h.icon}</span>
                          <span className="hidden sm:inline">{h.label}</span>
                        </span>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="font-bold text-cyan text-xs">
                    {formatMoneyFull(deal.deal_value)}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {deal.assigned_rep_name || "—"}
                    {deal.added_by_name && deal.added_by_name !== deal.assigned_rep_name && (
                      <div className="text-[10px] text-muted-foreground/70">أضافه: {deal.added_by_name}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {deal.deal_date ? formatDate(deal.deal_date) : "—"}
                  </TableCell>
                  <TableCell className="text-xs">
                    {deal.close_date ? (
                      <span className="text-cc-green">{formatDate(deal.close_date)}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {deal.last_contact ? formatDate(deal.last_contact) : "—"}
                  </TableCell>
                  <TableCell className="text-xs">
                    {(() => {
                      const ref = deal.last_contact || deal.deal_date;
                      if (!ref) return "—";
                      const days = Math.floor((Date.now() - new Date(ref).getTime()) / 86400000);
                      return (
                        <span className={days > 7 ? "text-cc-red font-medium" : days > 3 ? "text-amber" : "text-cc-green"}>
                          {days} يوم
                        </span>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs max-w-[120px] truncate" title={deal.notes || ""}>
                    {deal.notes || "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-center gap-1">
                      <div className="relative">
                        <FollowUpLogButton entityType="deal" entityId={deal.id} entityName={deal.client_name} />
                        <WatchlistPinButton entityType="deal" entityId={deal.id} entityName={deal.client_name} section="/sales" />
                        {deal.stage !== "مكتملة" && deal.stage !== "مرفوض مع سبب" && (() => {
                          const daysSince = Math.floor((Date.now() - new Date(deal.updated_at).getTime()) / 86400000);
                          if (daysSince < 3) return null;
                          return (
                            <span className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[11px] font-bold px-1 ${
                              daysSince >= 7 ? "bg-red-500 text-white" : "bg-amber-500 text-white"
                            }`} title={`${daysSince} يوم بدون تحديث`}>
                              {daysSince}
                            </span>
                          );
                        })()}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => { setAssignType(undefined); setAssignDeal(deal); }}
                        title="تعيين لموظف"
                        className="text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => { setAssignType("call"); setAssignDeal(deal); }}
                        title="اطلب اتصال من موظف"
                        className="text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                      </Button>
                      <MeetingPlanButton dealId={deal.id} />
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => openEditModal(deal)}
                        title="تعديل"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="destructive"
                        size="icon-xs"
                        onClick={() => confirmDelete(deal.id)}
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ); })
            )}
          </TableBody>
        </Table>
        {/* Pagination */}
        {filteredDeals.length > DEALS_PER_PAGE && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border">
            <span className="text-xs text-muted-foreground">
              عرض {((currentPage - 1) * DEALS_PER_PAGE) + 1}–{Math.min(currentPage * DEALS_PER_PAGE, filteredDeals.length)} من {filteredDeals.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-border hover:bg-white/[0.06] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                السابق
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(p => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                .reduce<(number | string)[]>((acc, p, i, arr) => {
                  if (i > 0 && (arr[i - 1] as number) < p - 1) acc.push("...");
                  acc.push(p);
                  return acc;
                }, [])
                .map((p, i) =>
                  typeof p === "string" ? (
                    <span key={`dot-${i}`} className="px-1.5 text-xs text-muted-foreground">…</span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => setCurrentPage(p)}
                      className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${
                        currentPage === p
                          ? "bg-cyan/15 text-cyan border border-cyan/30"
                          : "border border-border hover:bg-white/[0.06] text-muted-foreground"
                      }`}
                    >
                      {p}
                    </button>
                  )
                )}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-border hover:bg-white/[0.06] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                التالي
              </button>
            </div>
          </div>
        )}
        </div>
        )}
      </div>
        </div>
      )}

      {activeTab === "تحليلات" && (
        <div className="space-y-6">

      {/* ─── Manager: Rep KPI Overview ─── */}
      {isAdmin && !loading && (() => {
        /* build rep list from deals + goals + presence */
        const repNames = [...new Set([
          ...deals.map(d => d.assigned_rep_name).filter(Boolean) as string[],
          ...repGoals.map(g => g.rep_name),
          ...repPresence.map(p => p.user_name),
        ])];
        if (repNames.length === 0) return null;

        const goalMap = Object.fromEntries(repGoals.map(g => [g.rep_name, g.goal_count]));
        const presenceMap = Object.fromEntries(repPresence.map(p => [p.user_name, p]));

        return (
          <div className="cc-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-border flex items-center gap-2">
              <Target className="w-4 h-4 text-cc-purple" />
              <h3 className="text-sm font-bold text-foreground">نظرة المدير — أداء الفريق اليوم</h3>
              <span className="text-[12px] text-muted-foreground mr-auto">يتحدث كل 30 ثانية</span>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {repNames.map(rep => {
                const presence = presenceMap[rep];
                const goal = goalMap[rep] ?? null;

                /* online status */
                const lastSeen = presence ? new Date(presence.last_seen_at) : null;
                const minsAgo = lastSeen ? Math.floor((Date.now() - lastSeen.getTime()) / 60000) : null;
                const online = minsAgo !== null && minsAgo < 5;
                const away   = minsAgo !== null && minsAgo < 30 && !online;
                const statusDot = online ? "bg-cc-green" : away ? "bg-amber" : "bg-muted-foreground/40";
                const statusLabel = online ? "متواجد" : away ? "غائب قليلاً" : "غير متاح";
                const statusColor = online ? "text-cc-green" : away ? "text-amber" : "text-muted-foreground";

                /* day start */
                const firstSeen = presence?.first_seen_at
                  ? new Date(presence.first_seen_at).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit", hour12: true })
                  : null;

                /* today's completed deals */
                const todayClosed = deals.filter(d =>
                  d.assigned_rep_name === rep &&
                  d.stage === "مكتملة" &&
                  (() => { const ts = d.close_date || d.updated_at; if (!ts) return false; try { return dateToLocal(new Date(ts)) === todayStr; } catch { return false; } })()
                );
                const closedCount = todayClosed.length;
                const revenue = todayClosed.reduce((s, d) => s + dv(d), 0);
                const pct = goal ? Math.min(100, Math.round((closedCount / goal) * 100)) : 0;
                const goalReached = goal !== null && closedCount >= goal;

                /* active stage buckets */
                const repActive = deals.filter(d => d.assigned_rep_name === rep && !["مكتملة","مرفوض مع سبب","كنسل التجربة","غير مهتم","غير متجاوب"].includes(d.stage));
                const buckets: Record<string,number> = {};
                repActive.forEach(d => { buckets[d.stage] = (buckets[d.stage] || 0) + 1; });

                const avatarColors = ["bg-cyan/20 text-cyan","bg-cc-green/20 text-cc-green","bg-amber/20 text-amber","bg-cc-purple/20 text-cc-purple","bg-cc-blue/20 text-cc-blue","bg-pink-500/20 text-pink-400"];
                const avatarColor = avatarColors[repNames.indexOf(rep) % avatarColors.length];

                return (
                  <div key={rep} className={`rounded-xl border p-4 transition-all ${goalReached ? "border-cc-green/30 bg-cc-green/[0.04]" : "border-border bg-card/50"}`}>
                    {/* Header row */}
                    <div className="flex items-center gap-3 mb-3">
                      <div className="relative shrink-0">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${avatarColor}`}>
                          {rep.charAt(0)}
                        </div>
                        <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-card ${statusDot}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">{rep}</p>
                        <div className="flex items-center gap-2">
                          <span className={`text-[11px] font-medium ${statusColor}`}>{statusLabel}</span>
                          {firstSeen && (
                            <span className="text-[11px] text-muted-foreground">· بدأ {firstSeen}</span>
                          )}
                        </div>
                      </div>
                      {goalReached && <span className="text-lg">🏆</span>}
                    </div>

                    {/* Goal progress */}
                    <div className="mb-3">
                      <div className="flex items-center justify-between text-[12px] mb-1">
                        <span className="text-muted-foreground">
                          الهدف: <span className="font-bold text-amber">{goal ?? "—"}</span>
                          {goal && <span className="text-muted-foreground"> صفقة</span>}
                        </span>
                        <span className={`font-bold ${goalReached ? "text-cc-green" : pct >= 50 ? "text-amber" : "text-muted-foreground"}`}>
                          {closedCount}/{goal ?? "?"} {goal ? `(${pct}%)` : ""}
                        </span>
                      </div>
                      {goal ? (
                        <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${goalReached ? "bg-cc-green" : pct >= 50 ? "bg-amber" : "bg-cyan"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground italic">لم يحدد هدفاً بعد</p>
                      )}
                    </div>

                    {/* Stats row */}
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <div className="rounded-lg bg-card border border-border px-3 py-2 text-center">
                        <p className={`text-lg font-extrabold ${goalReached ? "text-cc-green" : "text-foreground"}`}>{closedCount}</p>
                        <p className="text-[11px] text-muted-foreground">مكتمل اليوم</p>
                      </div>
                      <div className="rounded-lg bg-card border border-border px-3 py-2 text-center">
                        <p className="text-lg font-extrabold text-cc-green">{formatMoney(revenue)}</p>
                        <p className="text-[11px] text-muted-foreground">إيراد اليوم</p>
                      </div>
                    </div>

                    {/* Active stage buckets */}
                    {Object.keys(buckets).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(buckets).map(([stage, count]) => (
                          <span key={stage} className="text-[11px] px-1.5 py-0.5 rounded-full bg-white/[0.05] border border-border text-muted-foreground">
                            {stage} <span className="font-bold text-foreground">{count}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ─── Financial Summary Row ─── */}
      {!loading && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="cc-card rounded-[14px] p-5 text-center">
            <p className="text-2xl font-extrabold text-cyan">{formatMoney(salesValue)}</p>
            <p className="text-xs text-muted-foreground mt-1">قيمة المبيعات (بتاريخ الدفع){moneyCutoff ? " (آخر 3 شهور)" : ""}</p>
            <p className="text-[11px] text-muted-foreground/70 mt-0.5">كل الصفقات بالقائمة: {formatMoney(totalValue)} · {totalDeals} صفقة</p>
          </div>
          <div className="cc-card rounded-2xl p-5 text-center" style={{ borderColor: "rgba(16,185,129,0.3)" }}>
            <p className="text-2xl font-extrabold text-cc-green">{completedForAvg.length}</p>
            <p className="text-xs text-muted-foreground mt-1">عدد المبيعات (مدفوعة)</p>
          </div>
          <div className="cc-card rounded-2xl p-5 text-center" style={{ borderColor: "rgba(139,92,246,0.3)" }}>
            <p className="text-2xl font-extrabold text-cc-purple">{formatMoney(avgDealValue)}</p>
            <p className="text-xs text-muted-foreground mt-1">متوسط قيمة المبيع</p>
          </div>
        </div>
      )}

      {/* ─── Employee Filter ─── */}
      {!loading && (
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <User className="w-4 h-4" />
            <span className="font-medium">الموظف:</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setRepFilter(null)}
              className={`px-3 py-1.5 rounded-xl text-xs transition-all border ${
                !repFilter ? "bg-cyan/15 text-cyan font-medium border-cyan/30" : "text-muted-foreground hover:text-foreground border-border"
              }`}
            >
              الكل
            </button>
            {[...new Set(monthDeals.map(d => d.assigned_rep_name).filter(Boolean))].map((name) => (
              <button
                key={name}
                onClick={() => setRepFilter(repFilter === name ? null : name!)}
                className={`px-3 py-1.5 rounded-xl text-xs transition-all border ${
                  repFilter === name ? "bg-cyan/15 text-cyan font-medium border-cyan/30" : "text-muted-foreground hover:text-foreground border-border"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ─── Achievement Summary ─── */}
      {!loading && (
        <AchievementSummary
          items={achievementItems}
          allPlans={[...PLANS]}
          hideSuccessRate
          labels={{
            completed: "صفقة مكتملة",
            revenue: "إيرادات محققة",
            contacted: "تم التواصل",
            successRate: "نسبة النجاح",
            lostRevenue: "إيرادات مفقودة",
            topRep: "صفقة",
          }}
          onFilterChange={(filter, ids) => {
            setAchieveFilter(filter);
            setAchieveFilterIds(ids);
            if (filter) setStageFilter(null);
          }}
          activeFilter={achieveFilter}
          filteredCount={filteredDeals.length}
          tableAnchorId="sales-table"
        />
      )}

      {/* ─── Source Distribution Cards ─── */}
      <div className="flex flex-wrap gap-3 justify-center">
        {loading
          ? Array.from({ length: 8 }).map((_, i) => <StatCardSkeleton key={i} />)
          : SOURCES.map((src) => {
              const count = sourceCounts[src] || 0;
              const pct = totalDeals > 0 ? Math.round((count / totalDeals) * 100) : 0;
              const rawColor = SOURCE_COLORS[src] || "cyan";
              const isTop = count > 0 && count === Math.max(...SOURCES.map((s) => sourceCounts[s] || 0));
              return (
                <div
                  key={src}
                  className={`cc-card rounded-2xl p-4 text-center min-w-[120px] flex-1 max-w-[160px] border transition-all duration-300 ${
                    isTop ? `border-${rawColor}/40 bg-${rawColor}/[0.06] shadow-lg shadow-${rawColor}/10` : "border-border/30"
                  }`}
                >
                  <p className={`text-2xl font-extrabold ${count > 0 ? `text-${rawColor}` : "text-muted-foreground/50"}`}>{count}</p>
                  <p className="text-[13px] text-muted-foreground mt-1 leading-tight">{src}</p>
                  <div className="flex justify-center mt-2.5 mb-1">
                    <div className={`w-2.5 h-2.5 rounded-full ${count > 0 ? `bg-${rawColor}` : "bg-muted-foreground/20"}`} />
                  </div>
                  <p className={`text-[13px] font-semibold ${count > 0 ? `text-${rawColor}` : "text-muted-foreground/40"}`}>{pct}%</p>
                </div>
              );
            })}
      </div>

      {/* ─── Follow-up Section ─── */}
      {!loading && nonCompletedDeals.length > 0 && (
        <div className="cc-card rounded-[14px] border border-amber/20 bg-gradient-to-l from-amber/[0.04] to-transparent">
          <button
            onClick={() => setShowFollowUp(!showFollowUp)}
            className="w-full p-4 flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber/10 flex items-center justify-center">
                <Phone className="w-4 h-4 text-amber" />
              </div>
              <div className="text-right">
                <h3 className="text-sm font-bold text-foreground">متابعة العملاء</h3>
                <span className="text-[12px] text-muted-foreground">{nonCompletedDeals.length} عميل غير مكتمل — {followUpIds.size > 0 ? `${followUpIds.size} محدد` : "اختر للمتابعة"}</span>
              </div>
            </div>
            <svg className={`w-4 h-4 text-muted-foreground transition-transform ${showFollowUp ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {showFollowUp && (
            <div className="px-4 pb-4 space-y-3">
              {/* Actions bar */}
              <div className="flex items-center gap-2 flex-wrap">
                <button onClick={selectAllFollowUp} className="text-[12px] px-2.5 py-1.5 rounded-lg border border-amber/30 text-amber hover:bg-amber/10 transition-colors">
                  <SquareCheck className="w-3 h-3 inline-block ml-1" />تحديد الكل
                </button>
                {followUpIds.size > 0 && (
                  <>
                    <button onClick={shareFollowUpReport} className="text-[12px] px-2.5 py-1.5 rounded-lg border border-cc-purple/30 text-cc-purple hover:bg-cc-purple/10 transition-colors">
                      <Share2 className="w-3 h-3 inline-block ml-1" />مشاركة مع الفريق
                    </button>
                    <button onClick={clearFollowUp} className="text-[12px] text-muted-foreground hover:text-cc-red transition-colors">مسح التحديد</button>
                    <span className="text-[12px] text-muted-foreground mr-auto">
                      {followUpIds.size} عميل | {formatMoney(deals.filter((d) => followUpIds.has(d.id)).reduce((s, d) => s + dv(d), 0))}
                    </span>
                  </>
                )}
              </div>

              {/* Client cards */}
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {nonCompletedDeals.map((deal) => {
                  const isSelected = followUpIds.has(deal.id);
                  const rec = getRecommendation(deal);
                  const daysSince = deal.deal_date ? Math.floor((Date.now() - new Date(deal.deal_date).getTime()) / 86400000) : 0;

                  return (
                    <div
                      key={deal.id}
                      onClick={() => toggleFollowUp(deal.id)}
                      className={`flex gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                        isSelected ? "border-amber/40 bg-amber/[0.06]" : "border-border/30 bg-card/30 hover:border-border/60"
                      }`}
                    >
                      {/* Checkbox */}
                      <div className={`w-5 h-5 mt-0.5 rounded border-2 flex-shrink-0 flex items-center justify-center transition-all ${
                        isSelected ? "border-amber bg-amber/20 text-amber" : "border-muted-foreground/30"
                      }`}>
                        {isSelected && (
                          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            onClick={() => { setProfileQuery(deal.client_phone || deal.client_name); setProfileOpen(true); }}
                            className="text-sm font-bold text-foreground hover:text-primary hover:underline transition-colors text-right"
                          >{deal.client_name}</button>
                          {otherDealsWithPhone(deal.client_phone, deal.id).length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] px-1.5 py-0.5 rounded bg-amber-400 text-amber-950 font-bold">
                              <AlertTriangle className="w-3 h-3" />مكرر
                            </span>
                          )}
                          <ColorBadge color={STAGE_BADGE_COLOR[deal.stage] || "cyan"} text={deal.stage} />
                          <span className="text-xs font-bold text-cyan">{formatMoney(deal.deal_value)}</span>
                          {daysSince > 0 && (
                            <span className={`text-[12px] ${daysSince > 14 ? "text-cc-red" : daysSince > 7 ? "text-amber" : "text-muted-foreground"}`}>
                              منذ {daysSince} يوم
                            </span>
                          )}
                          {deal.assigned_rep_name && <span className="text-[12px] text-muted-foreground">{deal.assigned_rep_name}</span>}
                        </div>
                        {/* Recommendation */}
                        <div className={`flex items-start gap-1.5 mt-1.5 ${rec.color}`}>
                          <span className="text-xs leading-none">{rec.icon}</span>
                          <span className="text-[13px] leading-relaxed">{rec.text}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Daily Sales Target ─── */}
      {dailyTargetIds.size > 0 && !loading && (() => {
        const targetDeals = deals.filter((d) => dailyTargetIds.has(d.id));
        const closed = targetDeals.filter((d) => d.stage === "مكتملة").length;
        const total = targetDeals.length;
        const remaining = total - closed;
        const rate = total > 0 ? Math.round((closed / total) * 100) : 0;
        const allDone = remaining === 0 && total > 0;
        const closedValue = targetDeals.filter((d) => d.stage === "مكتملة").reduce((s, d) => s + dv(d), 0);

        const { h: hoursLeft, m: minutesLeft, s: secondsLeft, timeUp } = countdown;

        const motivationMsg = allDone
          ? "ممتاز! أنجزت كل أهداف اليوم 🏆"
          : timeUp ? "انتهى وقت العمل! أكمل ما تبقى"
          : rate >= 80 ? "أنت قريب جداً! 💪"
          : rate >= 50 ? `باقي ${remaining} فقط، استمر! 🔥`
          : rate > 0 ? "بداية جيدة، واصل التقدم ⚡"
          : `${total} عميل بانتظارك، ابدأ الآن! 🚀`;

        return (
          <div className={`cc-card rounded-[14px] p-4 border transition-all duration-500 ${
            allDone ? "border-cc-green/30 bg-gradient-to-l from-cc-green/[0.06] to-transparent" : "border-cyan/20 bg-gradient-to-l from-cyan/[0.04] to-transparent"
          }`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${allDone ? "bg-cc-green/15" : "bg-cyan/10"}`}>
                  <Target className={`w-4 h-4 ${allDone ? "text-cc-green" : "text-cyan"}`} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">هدف {pageTitle} اليومي</h3>
                  <span className="text-[12px] text-muted-foreground">
                    {new Date().toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", day: "numeric", month: "short" })}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`hidden sm:inline text-xs font-medium px-2.5 py-1 rounded-full ${
                  allDone ? "bg-cc-green/15 text-cc-green" : rate >= 50 ? "bg-amber/15 text-amber" : "bg-cyan/10 text-cyan"
                }`}>
                  {motivationMsg}
                </span>
                <button onClick={shareSalesReport} className="flex items-center gap-1 text-[12px] px-2 py-1.5 rounded-lg border border-cc-purple/30 text-cc-purple hover:bg-cc-purple/10 transition-colors" title="مشاركة">
                  <Share2 className="w-3 h-3" />مشاركة
                </button>
                <button onClick={exportSalesReport} className="flex items-center gap-1 text-[12px] px-2 py-1.5 rounded-lg border border-cyan/30 text-cyan hover:bg-cyan/10 transition-colors" title="تصدير">
                  <Download className="w-3 h-3" />تصدير
                </button>
                <button onClick={deselectAll} className="text-[12px] text-muted-foreground hover:text-cc-red transition-colors">مسح</button>
              </div>
            </div>

            <div className="relative mb-3">
              <div className="h-3 rounded-full bg-muted/40 overflow-hidden flex">
                {targetDeals.map((d) => (
                  <div key={d.id} className={`h-full transition-all duration-700 ${d.stage === "مكتملة" ? "bg-cc-green" : "bg-muted/60"}`} style={{ width: `${100 / total}%` }} title={`${d.client_name} — ${d.stage}`} />
                ))}
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[12px] text-muted-foreground">{closed} / {total}</span>
                <span className={`text-xs font-extrabold ${allDone ? "text-cc-green" : rate >= 50 ? "text-amber" : "text-cyan"}`}>{rate}%</span>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-3">
              <div className="text-center p-2.5 rounded-lg bg-card/50 border border-border/30">
                <p className="text-lg mb-0.5">{allDone ? "🏆" : timeUp ? "⏰" : hoursLeft < 2 ? "😰" : "🎯"}</p>
                <p className="text-xl font-extrabold text-cyan">{total}</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">الهدف</p>
              </div>
              <div className="text-center p-2.5 rounded-lg bg-card/50 border border-border/30">
                <p className="text-lg mb-0.5">{closed > 0 ? "✅" : "⭕"}</p>
                <p className="text-xl font-extrabold text-cc-green">{closed}</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">مكتمل</p>
              </div>
              <div className="text-center p-2.5 rounded-lg bg-card/50 border border-border/30">
                <p className="text-lg mb-0.5">{remaining === 0 ? "🎉" : remaining <= 2 ? "💪" : "⏳"}</p>
                <p className={`text-xl font-extrabold ${remaining > 0 ? "text-amber" : "text-cc-green"}`}>{remaining}</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">متبقي</p>
              </div>
              <div className="text-center p-2.5 rounded-lg bg-card/50 border border-border/30">
                <p className="text-lg mb-0.5">💰</p>
                <p className="text-xl font-extrabold text-cc-purple">{formatMoney(closedValue)}</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">قيمة المغلقة</p>
              </div>
              <div className={`text-center p-2.5 rounded-lg border ${
                allDone ? "bg-cc-green/10 border-cc-green/30" : timeUp ? "bg-red-500/10 border-red-500/30" : hoursLeft < 2 ? "bg-amber/10 border-amber/30" : "bg-card/50 border-border/30"
              }`}>
                <p className="text-lg mb-0.5">{allDone ? "🎊" : timeUp ? "🔴" : hoursLeft < 2 ? "🟡" : "🟢"}</p>
                <p className={`text-xl font-extrabold ${
                  allDone ? "text-cc-green" : timeUp ? "text-cc-red" : hoursLeft < 2 ? "text-amber" : "text-cyan"
                }`}>
                  {allDone ? "تم!" : timeUp ? "انتهى" : `${hoursLeft}:${String(minutesLeft).padStart(2, "0")}:${String(secondsLeft).padStart(2, "0")}`}
                </p>
                <p className="text-[12px] text-muted-foreground mt-0.5">{allDone ? "أنجزت الهدف" : "الوقت المتبقي"}</p>
              </div>
            </div>

            {/* Top 3 performers */}
            {(() => {
              const closedDeals = targetDeals.filter((d) => d.stage === "مكتملة" && d.assigned_rep_name);
              if (closedDeals.length === 0) return null;
              const repCount: Record<string, { count: number; value: number }> = {};
              closedDeals.forEach((d) => {
                const name = d.assigned_rep_name!;
                if (!repCount[name]) repCount[name] = { count: 0, value: 0 };
                repCount[name].count++;
                repCount[name].value += dv(d);
              });
              const sorted = Object.entries(repCount).sort((a, b) => b[1].count - a[1].count || b[1].value - a[1].value);
              const top3 = sorted.slice(0, 3);
              const medals = ["🥇", "🥈", "🥉"];
              const borderColors = ["border-amber/25", "border-muted-foreground/20", "border-orange-700/20"];
              const bgGrads = ["from-amber/[0.08]", "from-muted-foreground/[0.04]", "from-orange-700/[0.05]"];
              const textColors = ["text-amber", "text-muted-foreground", "text-orange-600"];

              return (
                <div className="mt-3 grid gap-2">
                  {top3.map(([name, stats], i) => (
                    <div key={name} className={`flex items-center gap-3 p-3 rounded-lg bg-gradient-to-l ${bgGrads[i]} to-transparent border ${borderColors[i]}`}>
                      <div className="w-9 h-9 rounded-full bg-card/80 flex items-center justify-center text-lg">{medals[i]}</div>
                      <div className="flex-1">
                        {i === 0 && <p className="text-[12px] text-muted-foreground">الموظف الأكثر إنجازاً اليوم 🔥</p>}
                        <p className={`text-sm font-bold text-foreground`}>{name}</p>
                      </div>
                      <div className="text-left">
                        <p className={`text-xs font-bold ${textColors[i]}`}>{stats.count} صفقة</p>
                        <p className="text-[12px] text-muted-foreground">{stats.value.toLocaleString()} ر.س</p>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        );
      })()}

      {/* ─── Sales Team Performance ─── */}
      {!loading && (
        <div className="cc-card rounded-2xl overflow-hidden">
          <div className="p-5 pb-3 flex items-center justify-between gap-3 flex-wrap">
            <h3 className="text-sm font-bold text-foreground">أداء فريق المبيعات</h3>
            <div className="flex items-center gap-1">
              {(["اليوم", "الأسبوع", "الشهر", "الشهر الماضي", "الكل"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setTeamPerfFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold transition-colors border ${
                    teamPerfFilter === f
                      ? "bg-cyan/15 text-cyan border-cyan/30"
                      : "text-muted-foreground border-transparent hover:text-foreground hover:bg-white/[0.06]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          {repPerformance.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground py-8">لا يوجد بيانات للفترة المحددة</p>
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-3 px-5 text-right font-medium">المندوب</th>
                  <th className="py-3 px-4 text-center font-medium">الصفقات</th>
                  <th className="py-3 px-4 text-center font-medium">مُغلق</th>
                  <th className="py-3 px-4 text-right font-medium">الباقات</th>
                  <th className="py-3 px-4 text-center font-medium">بالأصلي</th>
                  <th className="py-3 px-4 text-center font-medium">بخصم</th>
                  <th className="py-3 px-4 text-right font-medium min-w-[100px]">نسبة الأصلي</th>
                  <th className="py-3 px-4 text-center font-medium">متوسط الدورة</th>
                  <th className="py-3 px-4 text-right font-medium" title="صفقات مكتملة بتاريخ دفع داخل الفترة">المبيعات (بتاريخ الدفع)</th>
                  <th className="py-3 px-4 text-center font-medium">الترتيب</th>
                </tr>
              </thead>
              <tbody>
                {repPerformance.map((rep, idx) => {
                  const initial = rep.name.charAt(0);
                  const avatarColors = [
                    "bg-cyan/20 text-cyan",
                    "bg-cc-green/20 text-cc-green",
                    "bg-amber/20 text-amber",
                    "bg-cc-purple/20 text-cc-purple",
                    "bg-cc-blue/20 text-cc-blue",
                    "bg-pink/20 text-pink",
                  ];
                  const avatarColor = avatarColors[idx % avatarColors.length];
                  const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : "—";

                  return (
                    <React.Fragment key={rep.name}>
                    <tr className="border-b border-border/50 hover:bg-white/[0.02] transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold ring-1 ring-white/10 ${avatarColor}`}>
                            {initial}
                          </div>
                          <span className="font-medium text-foreground text-sm">{rep.name}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button onClick={() => setRepDrillDown({ repName: rep.name, mode: "all" })} className="text-muted-foreground hover:text-cyan hover:underline transition-colors font-medium">
                          {rep.deals}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button onClick={() => rep.closed > 0 && setRepDrillDown({ repName: rep.name, mode: "closed" })} className={`transition-colors font-medium ${rep.closed > 0 ? "text-cc-green hover:text-cc-green/80 hover:underline" : "text-muted-foreground/40 cursor-default"}`}>
                          {rep.closed}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex flex-wrap gap-1 justify-end">
                          {Object.entries(rep.plans).map(([plan, count]) => (
                            <span key={plan} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/5 text-[12px] text-muted-foreground">
                              {plan} <span className="text-cyan font-bold">{count}</span>
                            </span>
                          ))}
                          {Object.keys(rep.plans).length === 0 && <span className="text-muted-foreground/50">—</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center text-emerald-400 font-medium">{rep.fullPrice}</td>
                      <td className="py-3.5 px-4 text-center text-amber-400">{rep.discounted}</td>
                      <td className="py-3.5 px-4">
                        {(rep.fullPrice + rep.discounted) > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <div className="flex-1 h-1.5 bg-muted/20 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full transition-all ${rep.fullPriceRate >= 70 ? "bg-emerald-400" : rep.fullPriceRate >= 40 ? "bg-amber-400" : "bg-red-400"}`} style={{ width: `${rep.fullPriceRate}%` }} />
                            </div>
                            <span className={`text-xs font-bold ${rep.fullPriceRate >= 70 ? "text-emerald-400" : rep.fullPriceRate >= 40 ? "text-amber-400" : "text-red-400"}`}>{rep.fullPriceRate}%</span>
                          </div>
                        ) : <span className="text-muted-foreground/50">—</span>}
                      </td>
                      <td className="py-3.5 px-4 text-center text-muted-foreground">
                        <span dir="ltr">+{rep.avgCycle}</span> ي
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-cyan">{formatMoney(rep.value)}</td>
                      <td className="py-3.5 px-4 text-center text-lg">{medal}</td>
                    </tr>
                    {/* Recommendations row */}
                    <tr className="border-b border-border/30">
                      <td colSpan={10} className="px-5 py-2 pb-3">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          <span className="text-[12px] text-muted-foreground/70 ml-1">توصيات:</span>
                          {getRepTips(rep).map((tip, i) => (
                            <span key={i} className={`text-[12px] px-2 py-0.5 rounded-full border ${tip.color}`}>
                              {tip.text}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {/* ─── Star Employee + Leaderboard ─── */}
      {!loading && repOnlyDeals.length > 0 && (
        <div className="space-y-3">
          {/* فلتر الفترة */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-muted-foreground shrink-0">الفترة:</span>
            {([
              { label: "يوم", key: "اليوم" },
              { label: "أسبوع", key: "الأسبوع" },
              { label: "الشهر الحالي", key: "الشهر" },
              { label: "الشهر الماضي", key: "الشهر الماضي" },
              { label: "مخصص", key: "مخصص" },
            ] as const).map((f) => (
              <button
                key={f.key}
                onClick={() => setStarFilter(f.key)}
                className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold transition-colors border ${
                  starFilter === f.key
                    ? "bg-cyan/15 text-cyan border-cyan/30"
                    : "text-muted-foreground border-transparent hover:text-foreground hover:bg-white/[0.06]"
                }`}
              >
                {f.label}
              </button>
            ))}
            {starFilter === "مخصص" && (
              <div className="flex items-center gap-1.5">
                <input type="date" value={starCustomFrom} onChange={e => setStarCustomFrom(e.target.value)}
                  className="text-[12px] bg-card border border-border rounded-lg px-2 py-1 text-foreground" />
                <span className="text-xs text-muted-foreground">—</span>
                <input type="date" value={starCustomTo} onChange={e => setStarCustomTo(e.target.value)}
                  className="text-[12px] bg-card border border-border rounded-lg px-2 py-1 text-foreground" />
              </div>
            )}
          </div>

          {starLeaderDeals.length === 0 ? (
            <p className="cc-card rounded-2xl text-center text-xs text-muted-foreground py-8">لا يوجد بيانات للفترة المحددة</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <StarEmployeeCard deals={starLeaderDeals} salesType={salesType} />
              <Leaderboard deals={starLeaderDeals} salesType={salesType} />
            </div>
          )}
        </div>
      )}

      {/* ─── KPI Sub-tabs Section ─── */}
      <Tabs defaultValue="kpis" className="space-y-6">
        <TabsList className="bg-card border border-border">
          <TabsTrigger value="kpis">مؤشرات المبيعات</TabsTrigger>
          <TabsTrigger value="kpis-full">مؤشرات الأداء KPIs</TabsTrigger>
          {(!isOffice || mergedSales) && <TabsTrigger value="sales-kpi">{mergedSales ? "KPI المبيعات" : "KPI مبيعات الدعم"}</TabsTrigger>}
          <TabsTrigger value="renewals">التجديدات</TabsTrigger>
          <TabsTrigger value="satisfaction">رضا العملاء</TabsTrigger>
        </TabsList>

        {/* Tab 1: Sales KPIs */}
        <TabsContent value="kpis" className="space-y-6">
          {/* KPI cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <KPICard
              label="متوسط دورة البيع"
              value={`${avgCycleDays} يوم`}
              target={`${kpiTargets.avg_cycle_days} يوم`}
              status={getKpiStatus(kpiTargets.avg_cycle_days, avgCycleDays)}
              icon={<Clock className="w-4 h-4" />}
            />
            <KPICard
              label="قيمة الأنبوب"
              value={formatMoney(pipelineValue)}
              target={formatMoney(kpiTargets.pipeline_value)}
              status={getKpiStatus(pipelineValue, kpiTargets.pipeline_value)}
              icon={<BarChart3 className="w-4 h-4" />}
            />
            <KPICard
              label="متوسط قيمة المبيع"
              value={formatMoney(avgDealValue)}
              target={formatMoney(kpiTargets.avg_deal_value)}
              status={getKpiStatus(avgDealValue, kpiTargets.avg_deal_value)}
              icon={<TrendingUp className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Sales Funnel (Pipeline) */}
            <div className="cc-card rounded-2xl p-5">
              <h3 className="text-sm font-bold text-foreground mb-5">قمع المبيعات (Sales Pipeline)</h3>
              <div className="space-y-4">
                {funnelData.map((f, i) => {
                  const maxValue = Math.max(...funnelData.map((x) => x.value), 1);
                  const widthPct = Math.max((f.value / maxValue) * 100, 15);
                  const barColors = ["bg-cyan", "bg-amber", "bg-cc-purple", "bg-amber", "bg-cc-green"];
                  const badgeColors = ["bg-cyan", "bg-amber/80", "bg-cc-purple", "bg-amber", "bg-cc-green"];
                  const prevValue = i > 0 ? (funnelData[i - 1]?.value || 0) : 0;
                  const changePct = prevValue > 0 ? Math.round(((f.value - prevValue) / prevValue) * 100) : null;
                  return (
                    <div key={f.stage} className="flex items-center gap-3">
                      {/* Stage label */}
                      <span className="text-xs text-muted-foreground w-20 text-right shrink-0">{f.stage}</span>
                      {/* Change percentage */}
                      {changePct !== null ? (
                        <span className="text-[12px] text-muted-foreground w-10 text-left shrink-0" dir="ltr">
                          {changePct > 0 ? `${changePct}%↑` : `${Math.abs(changePct)}%↓`}
                        </span>
                      ) : (
                        <span className="w-10 shrink-0" />
                      )}
                      {/* Value */}
                      <span className="text-xs text-muted-foreground w-12 text-left shrink-0">{formatMoney(f.value)}</span>
                      {/* Bar with badge */}
                      <div className="flex-1 h-9 bg-muted/15 rounded-lg overflow-visible relative flex items-center">
                        <div
                          className={`h-full rounded-lg ${barColors[i]} transition-all`}
                          style={{ width: `${widthPct}%` }}
                        />
                        {f.count > 0 && (
                          <span className={`mr-2 ${badgeColors[i]} text-white text-[13px] font-bold px-3 py-1 rounded-full shrink-0 whitespace-nowrap`}>
                            {f.count} عميل
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Lost Deals Analysis */}
            <div className="cc-card rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-5">
                <span className="text-lg">🔍</span>
                <h3 className="text-sm font-bold text-foreground">تحليل المبيعات الخاسرة</h3>
              </div>
              <div className="space-y-5">
                {(() => {
                  const reasonColors: Record<string, { bar: string; dot: string }> = {
                    "سعر": { bar: "bg-cc-red", dot: "bg-cc-red" },
                    "منافس": { bar: "bg-amber", dot: "bg-amber" },
                    "ميزة ناقصة": { bar: "bg-cc-purple", dot: "bg-cc-purple" },
                    "توقيت": { bar: "bg-cc-blue", dot: "bg-cc-blue" },
                    "أخرى": { bar: "bg-muted-foreground", dot: "bg-muted-foreground" },
                    "السعر مرتفع": { bar: "bg-cc-red", dot: "bg-cc-red" },
                    "لا يحتاج الخدمة حالياً": { bar: "bg-cc-blue", dot: "bg-cc-blue" },
                    "عنده نظام/منيو آخر": { bar: "bg-amber", dot: "bg-amber" },
                    "لا يرد": { bar: "bg-orange-400", dot: "bg-orange-400" },
                    "يريد ميزة غير موجودة": { bar: "bg-cc-purple", dot: "bg-cc-purple" },
                    "بدون سبب (قبل التحديث)": { bar: "bg-muted-foreground/40", dot: "bg-muted-foreground/40" },
                  };
                  const defaultColor = { bar: "bg-cyan", dot: "bg-cyan" };
                  return Object.entries(lostReasons)
                    .sort((a, b) => b[1].count - a[1].count)
                    .map(([reason, data]) => {
                      const pct = Math.round((data.count / lostDeals.length) * 100);
                      const colors = reasonColors[reason] || defaultColor;
                      return (
                        <div key={reason} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className={`w-3 h-3 rounded-sm ${colors.dot}`} />
                              <span className="text-xs text-muted-foreground">{reason}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-cc-red text-xs font-bold">{data.count} مبيع</span>
                              <span className="text-muted-foreground text-xs">{pct}%</span>
                            </div>
                          </div>
                          <div className="h-2.5 bg-muted/20 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${colors.bar} transition-all`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    });
                })()}
              </div>
              {lostDeals.length > 0 && (
                <div className="mt-5 pt-4 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {([["حسب الموظف", lostByRep], ["حسب المصدر", lostBySource]] as const).map(([title, rows]) => (
                    <div key={title}>
                      <p className="text-xs text-muted-foreground mb-2">{title}</p>
                      <div className="space-y-1.5">
                        {rows.slice(0, 6).map((r) => (
                          <div key={r.name} className="text-[12px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-foreground">{r.name}</span>
                              <span className="shrink-0 text-muted-foreground"><span className="font-bold text-cc-red">{r.count}</span> · {r.pct}%</span>
                            </div>
                            {r.topReason && <p className="text-[11px] text-muted-foreground/80 truncate">أكثر سبب: {r.topReason} ({r.topPct}%)</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-5 pt-4 border-t border-border space-y-3">
                <p className="text-xs text-muted-foreground">آخر المبيعات الخاسرة <span className="opacity-70">({lostDeals.length} — {formatMoney(totalLostValue)})</span></p>
                {lostDeals.length === 0 ? (
                  <p className="text-xs text-muted-foreground/60 text-center py-2">لا توجد صفقات خاسرة</p>
                ) : (
                  lostDeals.slice(0, 3).map((d) => (
                    <div key={d.id} className="flex items-center justify-between bg-white/[0.02] rounded-[14px] p-3 border border-cc-red/10">
                      <div>
                        <p className="text-xs font-bold text-foreground">{d.client_name}</p>
                        <p className="text-[12px] text-muted-foreground truncate max-w-[180px]">{d.loss_note || d.notes || ""}</p>
                        {d.loss_reason && (
                          <span className="inline-block mt-1 text-[12px] px-2 py-0.5 rounded-full bg-cc-red/10 text-cc-red">{d.loss_reason}</span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-cc-red whitespace-nowrap">{formatMoney(d.deal_value)}-</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Source ROI */}
          <div className="cc-card rounded-2xl p-5">
            <h3 className="text-sm font-bold text-foreground mb-4">أداء المصادر</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2 text-right font-medium">المصدر</th>
                    <th className="py-2 text-right font-medium">الصفقات</th>
                    <th className="py-2 text-right font-medium">القيمة</th>
                    <th className="py-2 text-right font-medium">فاز</th>
                  </tr>
                </thead>
                <tbody>
                  {sourceData.map((s) => (
                    <tr key={s.source} className="border-b border-border/50">
                      <td className="py-2.5 font-medium text-foreground">
                        <span className={`inline-block w-2 h-2 rounded-full bg-${SOURCE_COLORS[s.source] || "cyan"} ml-2`} />
                        {s.source}
                      </td>
                      <td className="py-2.5 text-muted-foreground">{s.count}</td>
                      <td className="py-2.5 text-cyan font-medium">{formatMoney(s.value)}</td>
                      <td className="py-2.5 text-cc-green font-medium">{s.won}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        {/* Tab: Full KPIs Dashboard */}
        <TabsContent value="kpis-full" className="space-y-6">
          <SalesKPIsView deals={withVisibleAmounts(monthDeals)} lostDeals={withVisibleAmounts(lostDeals)} />
        </TabsContent>

        {/* Tab 2: Renewals link */}
        <TabsContent value="renewals" className="space-y-6">
          <div className="cc-card rounded-2xl p-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-cyan-dim mx-auto flex items-center justify-center">
              <RefreshCw className="w-8 h-8 text-cyan" />
            </div>
            <h3 className="text-lg font-bold text-foreground">التجديدات</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              تابع تجديد العملاء ومعدلات الاحتفاظ وأسباب عدم التجديد من صفحة التجديدات المخصصة
            </p>
            <Link href="/renewals">
              <Button className="gap-2 mt-2">
                الذهاب إلى التجديدات
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </TabsContent>

        {/* Tab 3: Satisfaction link */}
        <TabsContent value="satisfaction" className="space-y-6">
          <div className="cc-card rounded-2xl p-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-green-dim mx-auto flex items-center justify-center">
              <Heart className="w-8 h-8 text-cc-green" />
            </div>
            <h3 className="text-lg font-bold text-foreground">رضا العملاء</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              قياس رضا العملاء عبر CSAT وNPS وآرائهم التفصيلية من صفحة رضا العملاء المخصصة
            </p>
            <Link href="/satisfaction">
              <Button className="gap-2 mt-2">
                الذهاب إلى رضا العملاء
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </TabsContent>

        {/* Tab: KPI مبيعات الدعم — support only (+ المبيعات المدموجة في نحجز) */}
        {(!isOffice || mergedSales) && (
          <TabsContent value="sales-kpi" className="space-y-6">
            <SalesKPIDashboard deals={withVisibleAmounts(deals)} merged={mergedSales} />
          </TabsContent>
        )}
      </Tabs>
        </div>
      )}

      {/* ─── Add / Edit Deal Modal ─── */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "تعديل مبيع" : "إضافة مبيع جديد"}</DialogTitle>
            <DialogDescription>
              {editingId ? "قم بتحديث بيانات المبيع" : "أدخل بيانات المبيع الجديد"}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            {/* Client name */}
            <div className="grid gap-1.5">
              <Label htmlFor="client_name">اسم العميل</Label>
              <Input
                id="client_name"
                value={form.client_name}
                onChange={(e) => { setForm({ ...form, client_name: e.target.value }); if (nameError) setNameError(null); }}
                placeholder="اسم المحل — أو رقم الجوال لو ما عنده محل (قبل التفاوض)"
                className={nameError ? "border-red-500" : ""}
              />
              {nameError ? (
                <p className="text-[11px] text-red-400">{nameError}</p>
              ) : form.client_name.trim() && !hasNameLetters(form.client_name) ? (
                <p className="text-[11px] text-amber-400">
                  {nameRequired(form.stage)
                    ? `مرحلة «${form.stage}» تتطلب اسم المحل بالحروف`
                    : "مقبول الرقم الحين — لما تنقل الصفقة لـ«تفاوض» لازم تكتب اسم المحل"}
                </p>
              ) : null}
            </div>

            {/* Phone + Value row */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="client_phone">رقم الجوال</Label>
                <Input
                  id="client_phone"
                  value={form.client_phone}
                  onChange={(e) => setForm({ ...form, client_phone: e.target.value })}
                  onBlur={(e) => { const p = normalizePhone(e.target.value); if (p !== form.client_phone) setForm((f) => ({ ...f, client_phone: p })); }}
                  placeholder="05xxxxxxxx"
                  dir="ltr"
                  className={`text-right ${totalPhoneDuplicates > 0 ? "border-amber-500 focus-visible:ring-amber-500" : ""}`}
                />
                {renewalPhoneDuplicates.length > 0 && (
                  <div className="rounded-md border border-sky-500/40 bg-sky-500/10 p-2 text-xs text-sky-700 dark:text-sky-300">
                    <div className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      الرقم موجود في التجديدات ({renewalPhoneDuplicates.length}) — عميل حالي
                    </div>
                    <ul className="mt-1 space-y-0.5">
                      {renewalPhoneDuplicates.slice(0, 3).map((r) => (
                        <li key={r.id} className="truncate">
                          • <Link href={`/renewals?profile=${encodeURIComponent(r.customer_phone || r.customer_name)}`} className="font-mono font-bold underline hover:text-primary">{r.client_code || "عرض التجديد"}</Link>
                          {" "}{r.customer_name} — {r.status}{r.assigned_rep ? ` · ${r.assigned_rep}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {phoneDuplicates.length > 0 && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
                    <div className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      هذا الرقم مسجل مسبقاً ({phoneDuplicates.length})
                    </div>
                    <ul className="mt-1 space-y-0.5">
                      {phoneDuplicates.slice(0, 3).map((d) => (
                        <li key={d.id} className="truncate">
                          •{" "}
                          <Link href={dealHref(d)} onClick={openDuplicateDeal} className="font-mono font-bold underline hover:text-primary">
                            {d.client_code || "عرض الصفقة"}
                          </Link>
                          {" "}{d.client_name}
                          {" — "}
                          {d.sales_type === "support" ? "مبيعات الدعم" : "مبيعات المكتب"}
                          {d.stage ? ` · ${d.stage}` : ""}
                          {d.assigned_rep_name ? ` · ${d.assigned_rep_name}` : ""}
                          {d.deal_date ? ` · ${formatDate(d.deal_date)}` : ""}
                        </li>
                      ))}
                      {phoneDuplicates.length > 3 && <li>و {phoneDuplicates.length - 3} أخرى…</li>}
                    </ul>
                  </div>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="deal_value">القيمة (ر.س){needsValueStage && <span className="text-red-400"> *</span>}</Label>
                <Input
                  id="deal_value"
                  type="number"
                  value={form.deal_value || ""}
                  onChange={(e) =>
                    setForm({ ...form, deal_value: Number(e.target.value) || 0 })
                  }
                  placeholder="0"
                  dir="ltr"
                  className="text-right"
                />
              </div>
            </div>

            {/* Rep + Date row */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {/* من يضيف الرقم يوكل المبيعة لمختص المبيعات، ويمكن تعديل الموكل له لاحقاً */}
              <div className="grid gap-1.5">
                <Label htmlFor="assigned_rep_name">الموظف الموكل له المبيعة</Label>
                <Select
                  value={form.assigned_rep_name}
                  onValueChange={(val) => val && setForm({ ...form, assigned_rep_name: val })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="اختر الموظف الموكل له" />
                  </SelectTrigger>
                  <SelectContent>
                    {form.assigned_rep_name && !employees.some((e) => e.name === form.assigned_rep_name) && (
                      <SelectItem value={form.assigned_rep_name}>{form.assigned_rep_name}</SelectItem>
                    )}
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.name}>
                        {e.name}{e.role ? ` — ${e.role}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="deal_date">التاريخ</Label>
                <Input
                  id="deal_date"
                  type="date"
                  value={form.deal_date}
                  onChange={(e) => setForm({ ...form, deal_date: e.target.value })}
                  dir="ltr"
                  className="text-right"
                />
              </div>
            </div>

            {/* Last contact */}
            <div className="grid gap-1.5">
              <Label htmlFor="last_contact">آخر تواصل</Label>
              <Input
                id="last_contact"
                type="date"
                value={form.last_contact}
                onChange={(e) => setForm({ ...form, last_contact: e.target.value })}
                dir="ltr"
                className="text-right"
              />
            </div>

            {/* Payment/Close date */}
            <div className="grid gap-1.5">
              <Label htmlFor="close_date">تاريخ الدفع</Label>
              <Input
                id="close_date"
                type="date"
                value={form.close_date}
                onChange={(e) => setForm({ ...form, close_date: e.target.value })}
                dir="ltr"
                className="text-right"
              />
            </div>

            {/* Source (radio buttons) */}
            <div className="grid gap-1.5">
              <Label>المصدر</Label>
              <div className="flex flex-wrap gap-2">
                {SOURCES.map((src) => (
                  <label
                    key={src}
                    className={`flex items-center gap-1.5 cursor-pointer rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                      form.source === src
                        ? "border-cyan bg-cyan-dim text-cyan"
                        : "border-border text-muted-foreground hover:border-muted-foreground"
                    }`}
                  >
                    <input
                      type="radio"
                      name="source"
                      value={src}
                      checked={form.source === src}
                      onChange={(e) => setForm({ ...form, source: e.target.value })}
                      className="sr-only"
                    />
                    {src}
                  </label>
                ))}
              </div>
            </div>

            {/* شهر الحملة — إلزامي لمصدر «حملة اعلانية» */}
            {CAMPAIGN_SOURCES.includes(form.source) && (
              <div className="grid gap-1.5">
                <Label htmlFor="deal-campaign-month">{form.source === "من ارقام عشوائية" ? "شهر الاستهداف" : "شهر الحملة"} <span className="text-red-400">*</span></Label>
                <select
                  id="deal-campaign-month"
                  value={form.campaign_month}
                  onChange={(e) => { setForm({ ...form, campaign_month: e.target.value }); if (e.target.value) setCampaignError(false); }}
                  className={`h-9 w-full rounded-md border bg-background px-3 text-sm ${campaignError ? "border-red-500" : "border-input"}`}
                >
                  <option value="">{form.source === "من ارقام عشوائية" ? "اختر الشهر الذي استُهدف فيه الرقم" : "اختر الشهر الذي جاء منه العميل"}</option>
                  {campaignMonthOptions().map((m) => <option key={m} value={m}>{campaignMonthLabel(m)}</option>)}
                  {form.campaign_month && !campaignMonthOptions().includes(form.campaign_month) && (
                    <option value={form.campaign_month}>{campaignMonthLabel(form.campaign_month)}</option>
                  )}
                </select>
                <p className={`text-[11px] ${campaignError ? "text-red-400" : "text-muted-foreground"}`}>
                  {campaignError
                    ? `حدّد ${form.source === "من ارقام عشوائية" ? "شهر الاستهداف" : "شهر الحملة"} قبل الحفظ`
                    : form.source === "من ارقام عشوائية" ? "الشهر الذي استُهدف فيه الرقم أول مرة، وليس شهر الدفع" : "شهر الإعلان الذي تواصل منه العميل، وليس شهر الدفع"}
                </p>
              </div>
            )}

            {/* Marketer (shown only when source is تسويق بالعمولة) */}
            {form.source === "تسويق بالعمولة" && (
              <div className="grid gap-1.5">
                <Label>المسوّق</Label>
                <Select
                  value={form.marketer_name}
                  onValueChange={(val) => val && setForm({ ...form, marketer_name: val })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="اختر المسوّق" />
                  </SelectTrigger>
                  <SelectContent>
                    {marketers.filter((m) => m.is_active).map((m) => (
                      <SelectItem key={m.id} value={m.name}>
                        {m.name} ({m.commission_rate}%)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {marketers.filter((m) => m.is_active).length === 0 && (
                  <p className="text-[13px] text-muted-foreground">
                    لا يوجد مسوقين. أضف مسوقين من صفحة المسوقين أولاً.
                  </p>
                )}
              </div>
            )}

            {/* Stage (dropdown) */}
            <div className="grid gap-1.5">
              <Label>المرحلة</Label>
              <Select value={form.stage} onValueChange={(val) => val && changeStage(val)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="اختر المرحلة" />
                </SelectTrigger>
                <SelectContent>
                  {STAGES.map((stg) => (
                    <SelectItem key={stg} value={stg}>
                      {stg}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* البند 2: سبب الخسارة — ملخص الاختيار مع زر تغيير */}
            {isLostStage(form.stage) && (
              <div className="flex items-center gap-2 rounded-md border border-cc-red/30 bg-cc-red/[0.06] px-3 py-2 text-xs">
                <span className="text-muted-foreground">سبب الخسارة{rulesApply(editingId ? deals.find((d) => d.id === editingId)?.created_at : null) && <span className="text-red-400"> *</span>}:</span>
                <span className="font-bold text-foreground">
                  {form.loss_reason ? `${form.loss_reason}${form.loss_reason === OTHER_REASON && form.loss_note ? ` — ${form.loss_note}` : ""}` : "لم يُحدد"}
                </span>
                <button type="button" onClick={() => { setLossError(null); setLossDialogOpen(true); }} className="mr-auto text-cyan hover:underline">
                  {form.loss_reason ? "تغيير" : "اختر السبب"}
                </button>
              </div>
            )}

            {/* Callback date — only when stage is "اعادة الاتصال في وقت اخر" */}
            {form.stage === "اعادة الاتصال في وقت اخر" && (
              <div className="grid gap-1.5">
                <Label htmlFor="callback_date">موعد إعادة الاتصال</Label>
                <Input
                  id="callback_date"
                  type="datetime-local"
                  value={form.callback_date}
                  onChange={(e) => setForm({ ...form, callback_date: e.target.value })}
                  dir="ltr"
                  className="text-right"
                />
                <p className="text-[12px] text-muted-foreground">حدد التاريخ والوقت للاتصال بالعميل مرة أخرى</p>
              </div>
            )}

            {/* Plan (dropdown) — اختيار الباقة يقترح القيمة من سعرها في صفحة الباقات (قابلة للتعديل) */}
            <div className="grid gap-1.5">
              <Label htmlFor="deal-plan">الباقة{needsValueStage && <span className="text-red-400"> *</span>}</Label>
              <Select value={form.plan} onValueChange={(val) => val && selectPlan(val)}>
                <SelectTrigger id="deal-plan" className="w-full">
                  <SelectValue placeholder="اختر الباقة" />
                </SelectTrigger>
                <SelectContent>
                  {planOptions.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}{pkgPriceMap.get(p.toLowerCase().trim()) ? ` — ${formatMoney(pkgPriceMap.get(p.toLowerCase().trim()) || 0)}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {needsValueStage && !valueError && missingValueFields(form).length > 0 && (
                <p className="text-[11px] text-amber-400">
                  {rulesApply(editingId ? deals.find((d) => d.id === editingId)?.created_at : null)
                    ? `مرحلة «${form.stage}» تتطلب الباقة والقيمة المتوقعة قبل الحفظ`
                    : "صفقة قديمة: تقدر تحفظ، بس كمّل الباقة والقيمة عشان تنحسب في الأنبوب"}
                </p>
              )}
            </div>

            {/* Category (optional free text) */}
            <div className="grid gap-1.5">
              <Label htmlFor="category">التصنيف <span className="text-muted-foreground font-normal">(اختياري)</span></Label>
              <Input
                id="category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="مثال: مطاعم، عيادات، متاجر..."
                list="deal-category-suggestions"
              />
              {categoryOptions.length > 0 && (
                <datalist id="deal-category-suggestions">
                  {categoryOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              )}
            </div>

            {/* Notes */}
            <div className="grid gap-1.5">
              <Label htmlFor="notes">الملاحظات</Label>
              <textarea
                id="notes"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="أضف ملاحظات..."
                rows={2}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
              />
            </div>

          </div>

          {valueError && (
            <div className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{valueError}</span>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              إلغاء
            </Button>
            <Button onClick={() => handleSave()} disabled={saving}>
              {saving ? "جاري الحفظ..." : editingId ? "حفظ التعديلات" : "إضافة المبيع"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── البند 2: نافذة سبب الخسارة ─── */}
      <Dialog open={lossDialogOpen} onOpenChange={setLossDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>ليش خسرنا العميل؟</DialogTitle>
            <DialogDescription>
              اختر السبب الأقرب — هذا اللي يبني «تحليل المبيعات الخاسرة». لو اخترت «أخرى» اكتب السبب.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            {LOSS_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => { setForm((f) => ({ ...f, loss_reason: r })); setLossError(null); }}
                className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                  form.loss_reason === r ? "border-cc-red bg-cc-red/15 font-bold text-cc-red" : "border-border text-muted-foreground hover:border-muted-foreground"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          {form.loss_reason === OTHER_REASON && (
            <textarea
              value={form.loss_note}
              onChange={(e) => { setForm((f) => ({ ...f, loss_note: e.target.value })); setLossError(null); }}
              placeholder="اكتب السبب بالتفصيل (إجباري مع «أخرى»)"
              rows={2}
              autoFocus
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
            />
          )}
          {lossError && <p className="text-xs text-red-400">{lossError}</p>}
          <DialogFooter>
            {!rulesApply(editingId ? deals.find((d) => d.id === editingId)?.created_at : null) && (
              <Button variant="outline" onClick={() => setLossDialogOpen(false)}>تخطي (صفقة قديمة)</Button>
            )}
            <Button
              onClick={() => {
                const err = reasonError(form.loss_reason, form.loss_note);
                if (err) { setLossError(err); return; }
                setLossDialogOpen(false);
              }}
            >
              تأكيد السبب
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Duplicate Phone Confirmation Dialog ─── */}
      <Dialog open={dupConfirmOpen} onOpenChange={setDupConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              الرقم مضاف مسبقاً
            </DialogTitle>
            <DialogDescription>
              الرقم <span dir="ltr" className="font-mono">{formatPhone(form.client_phone)}</span> مسجل مسبقاً
              {phoneDuplicates.length > 0 ? ` في ${phoneDuplicates.length} صفقة` : ""}
              {renewalPhoneDuplicates.length > 0 ? `${phoneDuplicates.length > 0 ? " و" : " في "}${renewalPhoneDuplicates.length} تجديد` : ""}
              . راجع السجل ومسؤوله قبل ما {editingId ? "تحفظ" : "تضيف"} — هل تبي تكمل؟
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1 text-sm max-h-48 overflow-y-auto">
            {phoneDuplicates.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-1.5 rounded border border-border/50 px-2 py-1">
                <Link href={dealHref(d)} onClick={openDuplicateDeal} className="font-mono font-bold text-primary underline">
                  {d.client_code || "عرض الصفقة"}
                </Link>
                <span>{d.client_name}</span>
                <span className="text-xs text-muted-foreground">
                  {d.sales_type === "support" ? "مبيعات الدعم" : "مبيعات المكتب"}
                  {d.stage ? ` · ${d.stage}` : ""}
                  {d.assigned_rep_name ? ` · ${d.assigned_rep_name}` : ""}
                  {d.deal_date ? ` · ${formatDate(d.deal_date)}` : ""}
                </span>
              </li>
            ))}
          </ul>
          {renewalPhoneDuplicates.length > 0 && (
            <ul className="space-y-1 text-sm max-h-32 overflow-y-auto">
              {renewalPhoneDuplicates.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-1.5 rounded border border-sky-500/30 px-2 py-1">
                  <span className="font-mono font-bold text-sky-400">{r.client_code || "تجديد"}</span>
                  <span>{r.customer_name}</span>
                  <span className="text-xs text-muted-foreground">التجديدات · {r.status}{r.assigned_rep ? ` · ${r.assigned_rep}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDupConfirmOpen(false)}>
              إلغاء
            </Button>
            <Button onClick={() => handleSave(true)} disabled={saving}>
              نعم، {editingId ? "احفظ" : "أضف"} الصفقة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Delete Confirmation Dialog ─── */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>تأكيد الحذف</DialogTitle>
            <DialogDescription>
              هل أنت متأكد من حذف هذا المبيع؟ لا يمكن التراجع عن هذا الإجراء.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              إلغاء
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              حذف المبيع
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Task Modal */}
      {assignDeal && (
        <AssignTaskModal
          open={!!assignDeal}
          onClose={() => { setAssignDeal(null); setAssignType(undefined); }}
          clientName={assignDeal.client_name}
          clientPhone={assignDeal.client_phone}
          entityType="deal"
          entityId={assignDeal.id}
          defaultTaskType={assignType}
          defaultTitle={assignType === "call" ? `اتصال بالعميل ${assignDeal.client_name}` : `متابعة ${assignDeal.client_name} — ${assignDeal.stage}`}
        />
      )}
      <ClientProfilePanel
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        initialQuery={profileQuery}
        highlightNoteId={profileNoteId}
      />

      {/* ─── Auto Follow-up Reminders (bottom) ─── */}
      {!loading && visibleFollowUps.length > 0 && (
        <div className="cc-card rounded-[14px] border border-cc-red/20 bg-gradient-to-l from-cc-red/[0.04] via-amber/[0.03] to-transparent overflow-hidden">
          <div className="p-4 flex items-center justify-between border-b border-border/30">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-cc-red/10 flex items-center justify-center relative">
                <Bell className="w-4 h-4 text-cc-red" />
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-cc-red text-white text-[11px] font-bold flex items-center justify-center">
                  {visibleFollowUps.length}
                </span>
              </div>
              <div className="text-right">
                <h3 className="text-sm font-bold text-foreground">تنبيهات المتابعة التلقائية</h3>
                <p className="text-[12px] text-muted-foreground">
                  {visibleFollowUps.filter((a) => a.rule.priority === "urgent").length > 0
                    ? `${visibleFollowUps.filter((a) => a.rule.priority === "urgent").length} تصعيد عاجل — `
                    : ""}
                  {visibleFollowUps.length} عميل يحتاج متابعة
                </p>
              </div>
            </div>
          </div>
          <div className="divide-y divide-border/20 max-h-[320px] overflow-y-auto">
            {visibleFollowUps.slice(0, 10).map((action) => {
              const priorityStyles: Record<string, { bg: string; text: string; label: string }> = {
                urgent: { bg: "bg-cc-red/10 border-cc-red/30", text: "text-cc-red", label: "عاجل" },
                high: { bg: "bg-amber/10 border-amber/30", text: "text-amber", label: "مرتفع" },
                medium: { bg: "bg-cc-blue/10 border-cc-blue/30", text: "text-cc-blue", label: "متوسط" },
                low: { bg: "bg-muted/50 border-border", text: "text-muted-foreground", label: "منخفض" },
              };
              const ps = priorityStyles[action.rule.priority] || priorityStyles.medium;
              return (
                <div key={action.deal.id} className="px-4 py-3 flex items-center gap-3 hover:bg-muted/30 transition-colors">
                  <div className={`shrink-0 w-7 h-7 rounded-full ${ps.bg} border flex items-center justify-center`}>
                    {action.rule.priority === "urgent" ? (
                      <AlertTriangle className={`w-3.5 h-3.5 ${ps.text}`} />
                    ) : action.rule.taskType === "call" ? (
                      <PhoneCall className={`w-3.5 h-3.5 ${ps.text}`} />
                    ) : (
                      <Bell className={`w-3.5 h-3.5 ${ps.text}`} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">{action.taskTitle}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={`text-[12px] px-1.5 py-0.5 rounded-full border ${ps.bg} ${ps.text} font-semibold`}>
                        {ps.label}
                      </span>
                      <span className="text-[12px] text-muted-foreground">{action.rule.label}</span>
                      {action.deal.assigned_rep_name && (
                        <span className="text-[12px] text-muted-foreground">• {action.deal.assigned_rep_name}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleCreateFollowUpTask(action)}
                      disabled={creatingFollowUpTask === action.deal.id}
                      className="text-[12px] px-2.5 py-1.5 rounded-lg bg-cc-green/10 text-cc-green border border-cc-green/30 hover:bg-cc-green/20 transition-colors disabled:opacity-50 font-medium"
                    >
                      {creatingFollowUpTask === action.deal.id ? "جاري..." : "إنشاء مهمة"}
                    </button>
                    <button
                      onClick={() => dismissFollowUp(action.deal.id)}
                      className="text-[12px] px-2 py-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                    >
                      تخطي
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {visibleFollowUps.length > 10 && (
            <div className="px-4 py-2 text-center border-t border-border/30">
              <span className="text-[12px] text-muted-foreground">و {visibleFollowUps.length - 10} تنبيه آخر...</span>
            </div>
          )}
        </div>
      )}

      {/* Rep drill-down modal */}
      <Dialog open={!!repDrillDown} onOpenChange={(o) => { if (!o) setRepDrillDown(null); }}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-right">
              {repDrillDown?.mode === "closed" ? "الصفقات المُغلقة" : "كل الصفقات"} — {repDrillDown?.repName}
              <span className="text-sm font-normal text-muted-foreground mr-2">({repDrillDownDeals.length})</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 mt-2">
            {repDrillDownDeals.length === 0 ? (
              <p className="text-center text-muted-foreground py-8 text-sm">لا توجد صفقات</p>
            ) : (
              repDrillDownDeals.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 hover:bg-white/[0.05] transition-colors">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium shrink-0 ${
                      d.stage === "مكتملة" ? "bg-green-500/15 text-cc-green" :
                      d.stage === "مرفوض مع سبب" ? "bg-red-500/15 text-cc-red" :
                      "bg-amber/15 text-amber"
                    }`}>{d.stage}</span>
                    <span className="text-sm font-medium text-foreground truncate">{d.client_name}</span>
                    {d.plan && <span className="text-[11px] text-muted-foreground shrink-0">{d.plan}</span>}
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-right">
                    <span className="text-sm font-bold text-amber">{formatMoney(d.deal_value)}</span>
                    <span className="text-[11px] text-muted-foreground">{formatDate(d.deal_date || d.created_at)}</span>
                    <FollowUpLogButton entityType="deal" entityId={d.id} entityName={d.client_name} />
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCardSkeleton() {
  return (
    <div className="cc-card rounded-[14px] p-4 border-t-2 border-t-muted">
      <div className="flex items-start justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-10" />
          <Skeleton className="h-3 w-20" />
        </div>
        <Skeleton className="w-9 h-9 rounded-lg" />
      </div>
      <div className="mt-3 space-y-2">
        <Skeleton className="h-1.5 w-full rounded-full" />
        <Skeleton className="h-3 w-16" />
      </div>
    </div>
  );
}
