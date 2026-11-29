"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { MyDayLink } from "@/components/my-day/my-day-link";
import type { Renewal, Employee } from "@/types";
import { revenueCutoff, visibleAmount } from "@/lib/revenue-visibility";
import { triggerSaleCelebration } from "@/components/layout/sale-celebration";
import {
  fetchRenewals,
  createRenewal,
  updateRenewal,
  deleteRenewal,
  createFollowUpNote,
  fetchRecentFollowUpNotes,
  fetchQuoteCommitments,
  addQuoteCommitment,
  removeQuoteCommitment,
  fetchEmployees,
  insertManyRenewals,
  saveUploadRecord,
  fetchDealPhones,
  fetchRenewalPhones,
  fetchRenewalIdsWithNotes,
  type DealPhoneRow,
  type RenewalPhoneRow,
} from "@/lib/supabase/db";
import { phoneKey } from "@/lib/client-meetings";
import { AssignTaskModal } from "@/components/tasks/AssignTaskModal";
import { ClientProfilePanel } from "@/components/client-profile-panel";
import { useAuth } from "@/lib/auth-context";
import { useSalesKpiTargets } from "@/lib/sales-kpi-targets";
import { rulesApply, reasonError, OTHER_REASON, hasNameLetters, NAME_RULE_MESSAGE, normalizePhone } from "@/lib/deal-rules";

import {
  RENEWAL_STATUSES,
  RENEWAL_STATUS_COLORS,
  RENEWAL_CANCEL_REASONS,
  PLANS,
  MONTHS_AR,
  getKpiStatus,
  KPI_STATUS_STYLES,
} from "@/lib/utils/constants";
import { formatMoneyFull, formatDate, formatPhone, formatPercent, todayLocal, dateToTimestamp, saudiTimestamp, tableDateBounds } from "@/lib/utils/format";
import { FollowUpLogButton } from "@/components/follow-up-log";
import { WatchlistPinButton } from "@/components/watchlist-pin-button";
import { StatCard } from "@/components/ui/stat-card";
import { DonutChart } from "@/components/ui/donut-chart";
import { LineChart } from "@/components/ui/line-chart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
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
  RefreshCw,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  TrendingDown,
  Plus,
  Pencil,
  Trash2,
  CalendarDays,
  Target,
  SquareCheck,
  Download,
  Upload,
  FileSpreadsheet,
  Share2,
  UserPlus,
  Award,
  Calendar,
  TrendingUp,
  Zap,
  ThumbsUp,
  Bell,
  AlertTriangle,
  User,
  Archive,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
} from "lucide-react";

/* ─── Permanently closed cancel reasons — excluded from main list ─── */
const CLOSED_FOREVER_REASONS = new Set(["اغلاق المحل", "مو حاب يجدد بدون سبب", "الادارة رفضت"]);

function isClosedForever(r: Renewal): boolean {
  return r.status === "ملغي بسبب" && CLOSED_FOREVER_REASONS.has(r.cancel_reason || "");
}

/* ─── Status badge color mapping ─── */
const STATUS_BADGE: Record<string, { text: string; color: string; bg: string }> = {
  "مجدول": { text: "مجدول", color: "text-cc-blue", bg: "bg-blue-dim" },
  "مجدول تجديد": { text: "مجدول تجديد", color: "text-cc-green", bg: "bg-green-dim" },
  "جاري المتابعة": { text: "جاري المتابعة", color: "text-amber", bg: "bg-amber-dim" },
  "انتظار الدفع": { text: "انتظار الدفع", color: "text-cc-purple", bg: "bg-purple-dim" },
  "مكتمل": { text: "مكتمل", color: "text-cc-green", bg: "bg-green-dim" },
  "ملغي بسبب": { text: "ملغي بسبب", color: "text-cc-red", bg: "bg-red-dim" },
  "إيقاف مؤقت": { text: "إيقاف مؤقت", color: "text-amber", bg: "bg-amber-dim" },
  "الرقم غلط": { text: "الرقم غلط", color: "text-cc-red", bg: "bg-red-dim" },
  "مافي تجاوب": { text: "مافي تجاوب", color: "text-cc-red", bg: "bg-red-dim" },
  "مؤجل مؤقتاً": { text: "مؤجل مؤقتاً", color: "text-cc-blue", bg: "bg-blue-dim" },
  "تواصل وقت آخر": { text: "تواصل وقت آخر", color: "text-cc-purple", bg: "bg-purple-dim" },
  "متردد": { text: "متردد", color: "text-amber", bg: "bg-amber-dim" },
};

/* ─── Empty form shape ─── */
const EMPTY_FORM = {
  customer_name: "",
  customer_phone: "",
  plan_name: "",
  plan_price: 0,
  renewal_date: "",
  payment_date: "",
  status: "مجدول",
  cancel_reason: "",
  cancel_note: "",
  assigned_rep: "",
  notes: "",
};

/* ─── Helpers ─── */
function getDaysRemaining(renewalDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const renewal = new Date(renewalDate);
  renewal.setHours(0, 0, 0, 0);
  return Math.ceil((renewal.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getDaysRemainingStyle(days: number) {
  if (days < 0) return { color: "text-cc-red", label: `متأخر ${Math.abs(days)} يوم` };
  if (days === 0) return { color: "text-cc-red", label: "اليوم!" };
  if (days <= 7) return { color: "text-cc-red", label: `${days} يوم` };
  if (days <= 30) return { color: "text-amber", label: `${days} يوم` };
  return { color: "text-cc-green", label: `${days} يوم` };
}

/* ─── Global fuzzy search helpers ─── */
function normalizeAr(s: string) {
  return s.toLowerCase().replace(/\s+/g, "").replace(/[أإآا]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
}
function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0)
  );
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
  return dp[m][n];
}
function fuzzyMatchRenewal(raw: string, r: { customer_name: string; customer_phone?: string; client_code?: string }): boolean {
  const q = normalizeAr(raw);
  if (!q) return true;
  // Phone search: digits only
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 4) {
    if ((r.customer_phone || "").replace(/\D/g, "").includes(digits)) return true;
  }
  // Client code exact contains
  if (r.client_code && normalizeAr(r.client_code).includes(q)) return true;
  const name = normalizeAr(r.customer_name);
  // Exact substring
  if (name.includes(q)) return true;
  // Fuzzy: sliding window with Levenshtein ≤ floor(len/3) (min 1)
  if (q.length >= 3) {
    const maxDist = Math.max(1, Math.floor(q.length / 3));
    const windowLen = Math.min(q.length + maxDist, name.length);
    for (let i = 0; i <= name.length - q.length + maxDist && i + windowLen <= name.length + 1; i++) {
      const sub = name.slice(i, i + q.length);
      if (sub.length > 0 && levenshtein(q, sub) <= maxDist) return true;
    }
  }
  return false;
}

function getPlanRecommendation(planName: string): { text: string; color: string; bg: string } | null {
  const p = (planName || "").toLowerCase();
  if (p.includes("تجريب") || p.includes("trial") || p.includes("مجاني"))
    return { text: "💡 حوّله لباقة مدفوعة", color: "text-cc-purple", bg: "bg-purple-dim" };
  if (p.includes("أساس") || p.includes("اساس") || p.includes("basic") || p.includes("starter") || p.includes("مبتدئ"))
    return { text: "⬆️ اقترح ترقية للباقة المتوسطة", color: "text-cc-blue", bg: "bg-blue-dim" };
  if (p.includes("متوسط") || p.includes("standard") || p.includes("medium") || p.includes("وسط"))
    return { text: "✨ ذكّره بالمميزات غير المستخدمة", color: "text-amber", bg: "bg-amber-dim" };
  if (p.includes("متقدم") || p.includes("premium") || p.includes("pro") || p.includes("enterprise") || p.includes("business") || p.includes("احترافي"))
    return { text: "🎁 اعرض خصم ولاء للاحتفاظ به", color: "text-cc-green", bg: "bg-green-dim" };
  return null;
}

export default function RenewalsPage() {
  const { activeOrgId: orgId, user: authUser } = useAuth();
  // المبالغ المجمّعة: الموظف يشوف آخر 3 شهور فقط (العدد كامل)
  const isSuperAdminUser = !!authUser?.isSuperAdmin;
  const moneyCutoff = useMemo(() => revenueCutoff({ isSuperAdmin: isSuperAdminUser }), [isSuperAdminUser]);
  const rv = useCallback((r: Renewal) => visibleAmount(
    r.plan_price,
    r.status === "مكتمل" ? (r.payment_date || r.updated_at?.slice(0, 10) || r.renewal_date) : r.renewal_date,
    moneyCutoff,
  ), [moneyCutoff]);
  const isAdmin = authUser?.isSuperAdmin || authUser?.roleName === "مدير" || authUser?.roleName === "admin";
  const [renewals, setRenewals] = useState<Renewal[]>([]);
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
  // البند 4: أهداف معدل التجديد/الإلغاء من «مركز مهام اليوم ← الأهداف»
  const kpiTargets = useSalesKpiTargets();
  // البند 2: سبب الإلغاء إجباري للتجديدات الجديدة (و«أخرى» تتطلب نصاً)
  const [cancelError, setCancelError] = useState<string | null>(null);
  // البند 3: اسم المحل حروف + تنبيه تكرار الرقم (صفقات + تجديدات) قبل الحفظ
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneRows, setPhoneRows] = useState<{ deals: DealPhoneRow[]; renewals: RenewalPhoneRow[] } | null>(null);
  const [dupAck, setDupAck] = useState(false);

  /* delete confirmation */
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  /* assign task modal */
  const [assignRenewal, setAssignRenewal] = useState<Renewal | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileQuery, setProfileQuery] = useState("");
  const [profileNoteId, setProfileNoteId] = useState<string | undefined>(undefined);
  const searchParams = useSearchParams();

  useEffect(() => {
    const p = searchParams.get("profile");
    if (p) {
      setProfileQuery(p);
      setProfileNoteId(searchParams.get("noteId") || undefined);
      setProfileOpen(true);
    }
  }, [searchParams]);

  /* Achievement summary period */
  type SummaryPeriod = "today" | "week" | "month" | "quarter" | "custom";
  const [summaryPeriod, setSummaryPeriod] = useState<SummaryPeriod>("month");
  const [customRange, setCustomRange] = useState({ from: "", to: "" });
  type SummaryFilterType = "completed" | "revenue" | "contacted" | "success" | "lost" | null;
  const [summaryFilter, setSummaryFilter] = useState<SummaryFilterType>(null);

  /* daily target selection — persisted per day in localStorage */
  const todayKey = `daily_target_${todayLocal()}`;
  const [dailyTargetIds, setDailyTargetIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const saved = localStorage.getItem(todayKey);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch { return new Set(); }
  });

  function toggleDailyTarget(id: string) {
    setDailyTargetIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      localStorage.setItem(todayKey, JSON.stringify([...next]));
      return next;
    });
  }

  function selectAllVisible() {
    setDailyTargetIds((prev) => {
      const next = new Set(prev);
      filteredRenewals.forEach((r) => next.add(r.id));
      localStorage.setItem(todayKey, JSON.stringify([...next]));
      return next;
    });
  }

  function deselectAll() {
    setDailyTargetIds(new Set());
    localStorage.setItem(todayKey, JSON.stringify([]));
  }

  async function buildDailyReport() {
    const targetRenewals = renewals.filter((r) => dailyTargetIds.has(r.id));
    const completed = targetRenewals.filter((r) => r.status === "مكتمل");
    const remaining = targetRenewals.filter((r) => r.status !== "مكتمل");
    const total = targetRenewals.length;
    const rate = total > 0 ? Math.round((completed.length / total) * 100) : 0;
    const todayStr = new Date().toLocaleDateString("ar-SA-u-ca-gregory", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    // Fetch latest follow-up notes for all target renewals
    const latestNotes: Record<string, string> = {};
    try {
      const allNotes = await fetchRecentFollowUpNotes(100);
      const renewalNotes = allNotes.filter((n) => n.entity_type === "renewal");
      // Get only the latest note per entity (already sorted by created_at desc)
      renewalNotes.forEach((n) => {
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

    let report = `📋 تقرير الهدف اليومي — التجديدات\n`;
    report += `📅 ${todayStr}\n`;
    report += `${"─".repeat(35)}\n\n`;
    report += `${statusIcon} الحالة: ${statusMsg}\n`;
    report += `⏱ الوقت المتبقي: ${timeStr}\n\n`;
    report += `🎯 الهدف: ${total} عميل\n`;
    report += `✅ مكتمل: ${completed.length}\n`;
    report += `⏳ متبقي: ${remaining.length}\n`;
    report += `📊 نسبة الإنجاز: ${rate}%\n\n`;

    if (completed.length > 0) {
      report += `── ✅ المكتملة ──\n`;
      completed.forEach((r, i) => {
        report += `${i + 1}. ${r.customer_name}${r.customer_phone ? ` — ${r.customer_phone}` : ""} — ${r.plan_name} — ${r.plan_price} ر.س\n`;
        if (latestNotes[r.id]) {
          report += `   💬 ${latestNotes[r.id]}\n`;
        }
      });
      report += `\n`;
    }

    if (remaining.length > 0) {
      report += `── ⏳ المتبقية ──\n`;
      remaining.forEach((r, i) => {
        report += `${i + 1}. ${r.customer_name}${r.customer_phone ? ` — ${r.customer_phone}` : ""} — ${r.plan_name} — ${r.status} — ${r.plan_price} ر.س\n`;
        if (latestNotes[r.id]) {
          report += `   💬 ${latestNotes[r.id]}\n`;
        }
      });
    }

    return report;
  }

  async function exportReport() {
    const report = await buildDailyReport();
    const blob = new Blob([report], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `تقرير-الهدف-اليومي-${todayLocal()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function shareReport() {
    const report = await buildDailyReport();
    if (navigator.share) {
      try {
        await navigator.share({
          title: `تقرير الهدف اليومي — ${new Date().toLocaleDateString("ar-SA-u-ca-gregory")}`,
          text: report,
        });
      } catch {
        // User cancelled or share failed — fallback to copy
        await navigator.clipboard.writeText(report);
        alert("تم نسخ التقرير!");
      }
    } else {
      await navigator.clipboard.writeText(report);
      alert("تم نسخ التقرير! يمكنك لصقه في واتساب أو أي تطبيق.");
    }
  }

  /* inline month/year filter — defaults to current month & year */
  const [monthFilter, setMonthFilter] = useState<number>(new Date().getMonth());
  const [yearFilter, setYearFilter] = useState<number>(new Date().getFullYear());

  /* sales type tabs: all / office / support */
  const [salesTypeTab, setSalesTypeTab] = useState<"all" | "office" | "support">("all");
  const typedRenewals = salesTypeTab === "all"
    ? renewals
    : renewals.filter((r) => (r.sales_type || "support") === salesTypeTab);

  /* available years from data */
  const availableYears = useMemo(() => {
    const years = new Set(renewals.map((r) => new Date(r.renewal_date).getFullYear()));
    years.add(new Date().getFullYear());
    return Array.from(years).sort();
  }, [renewals]);

  /* year + month filter */
  const yearFilteredRenewals = typedRenewals.filter((r) => new Date(r.renewal_date).getFullYear() === yearFilter);
  const monthFilteredRenewals = monthFilter === -1
    ? yearFilteredRenewals
    : yearFilteredRenewals.filter((r) => {
        const rd = new Date(r.renewal_date);
        return rd.getMonth() === monthFilter;
      });

  // Separate closed-forever from active renewals
  const closedForeverRenewals = monthFilteredRenewals.filter(isClosedForever);
  const monthRenewals = monthFilteredRenewals.filter((r) => !isClosedForever(r));

  /* card filter */
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [clientSearch, setClientSearch] = useState("");
  const [globalSearch, setGlobalSearch] = useState("");
  const [repFilter, setRepFilter] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [tableDateFilter, setTableDateFilter] = useState<string | null>("الشهر");
  const [tableCustomFrom, setTableCustomFrom] = useState("");
  const [tableCustomTo, setTableCustomTo] = useState("");
  const [silentFilter, setSilentFilter] = useState(false);
  const PENDING_STATUSES = new Set(["مجدول", "مجدول تجديد", "جاري المتابعة", "انتظار الدفع"]);
  const listBase = statusFilter === "ملغي بسبب" ? monthFilteredRenewals : monthRenewals;
  const repFilteredRenewals = repFilter
    ? listBase.filter((r) => r.assigned_rep === repFilter)
    : listBase;
  const statusFilteredRenewals = statusFilter
    ? statusFilter === "pending"
      ? repFilteredRenewals.filter((r) => PENDING_STATUSES.has(r.status))
      : repFilteredRenewals.filter((r) => r.status === statusFilter)
    : repFilteredRenewals;
  const _renewalDateBounds = tableDateBounds(tableDateFilter || "", tableCustomFrom, tableCustomTo);
  const dateFilteredRenewals = _renewalDateBounds
    ? statusFilteredRenewals.filter(r => {
        const s = (r.renewal_date || "").slice(0, 10);
        return s >= _renewalDateBounds[0] && s <= _renewalDateBounds[1];
      })
    : statusFilteredRenewals;
  const applySilentAndSearch = (list: Renewal[]) => {
    const silent = silentFilter
      ? list.filter(r => {
          if (r.status === "مكتمل" || r.status === "ملغي بسبب") return false;
          return Math.floor((Date.now() - new Date(r.updated_at).getTime()) / 86400000) >= 7;
        })
      : list;
    return clientSearch
      ? silent.filter((r) => r.customer_name.toLowerCase().includes(clientSearch.toLowerCase()) || (r.client_code && r.client_code.toLowerCase().includes(clientSearch.toLowerCase())))
      : silent;
  };
  const filteredRenewals_base = applySilentAndSearch(dateFilteredRenewals);
  // Focus boxes (overdue/today/week/month) ignore the table period filter
  const focusBase_unsummarized = applySilentAndSearch(statusFilteredRenewals);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchRenewals(), fetchEmployees()])
      .then(async ([renewalsData, employeesData]) => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const toActivate = renewalsData.filter((r) => {
          if (r.status !== "مجدول تجديد") return false;
          const days = Math.ceil((new Date(r.renewal_date).getTime() - today.getTime()) / 86400000);
          return days <= 7;
        });
        if (toActivate.length > 0) {
          await Promise.all(
            toActivate.map((r) => updateRenewal(r.id, { status: "مجدول" }))
          );
          const activatedIds = new Set(toActivate.map((r) => r.id));
          renewalsData = renewalsData.map((r) =>
            activatedIds.has(r.id) ? { ...r, status: "مجدول" } : r
          );
        }
        setRenewals(renewalsData);
        setEmployees(employeesData);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [orgId]);

  /* ─── Latest follow-up notes per renewal (for conversation history preview) ─── */
  const [latestNotes, setLatestNotes] = useState<Record<string, string>>({});
  const [notifDismissed, setNotifDismissed] = useState(false);

  useEffect(() => {
    fetchRecentFollowUpNotes(300)
      .then((notes) => {
        const map: Record<string, string> = {};
        notes.filter(n => n.entity_type === "renewal").forEach(n => {
          if (!map[n.entity_id]) map[n.entity_id] = n.note;
        });
        setLatestNotes(map);
      })
      .catch(console.error);
  }, [renewals]);

  /* ─── Quote Commitment ─── */
  const todayStr = todayLocal();
  const [commitments, setCommitments] = useState<{ user_name: string; created_at: string }[]>([]);
  const myName = authUser?.name || authUser?.email || "";
  const hasCommitted = commitments.some((c) => c.user_name === myName);

  useEffect(() => {
    if (orgId) {
      fetchQuoteCommitments(orgId, todayStr, "renewals").then(setCommitments).catch(console.error);
    }
  }, [orgId, todayStr]);

  const toggleCommitment = useCallback(async () => {
    if (!orgId || !myName) return;
    try {
      if (hasCommitted) {
        await removeQuoteCommitment(orgId, myName, todayStr, "renewals");
        setCommitments((prev) => prev.filter((c) => c.user_name !== myName));
      } else {
        await addQuoteCommitment(orgId, myName, todayStr, "renewals");
        setCommitments((prev) => [...prev, { user_name: myName, created_at: new Date().toISOString() }]);
      }
    } catch (e) { console.error(e); }
  }, [orgId, myName, todayStr, hasCommitted]);

  /* ─── Computed analytics ─── */
  const analyticsBase = repFilter ? monthFilteredRenewals.filter(r => r.assigned_rep === repFilter) : monthFilteredRenewals;
  const analytics = useMemo(() => {
    const total = analyticsBase.length;
    const renewed = analyticsBase.filter((r) => r.status === "مكتمل").length;
    const cancelled = analyticsBase.filter((r) => r.status === "ملغي بسبب").length;
    const scheduled = analyticsBase.filter((r) => r.status === "مجدول" || r.status === "مجدول تجديد").length;
    const following = analyticsBase.filter((r) => r.status === "جاري المتابعة").length;
    const waiting = analyticsBase.filter((r) => r.status === "انتظار الدفع").length;
    const renewalRate = total > 0 ? Math.round((renewed / total) * 100) : 0;
    const churnRate = total > 0 ? Math.round((cancelled / total) * 100) : 0;
    const revenueLoss = analyticsBase
      .filter((r) => r.status === "ملغي بسبب")
      .reduce((sum, r) => sum + rv(r), 0);
    const totalRevenue = analyticsBase
      .filter((r) => r.status === "مكتمل")
      .reduce((sum, r) => sum + rv(r), 0);

    // Cancellation reasons breakdown
    const cancelReasons = analyticsBase
      .filter((r) => r.status === "ملغي بسبب" && r.cancel_reason)
      .reduce<Record<string, number>>((acc, r) => {
        acc[r.cancel_reason!] = (acc[r.cancel_reason!] || 0) + 1;
        return acc;
      }, {});

    const cancelReasonsArr = Object.entries(cancelReasons)
      .map(([reason, count]) => ({
        reason,
        count,
        percentage: cancelled > 0 ? Math.round((count / cancelled) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    // Monthly trend (last 6 months)
    const now = new Date();
    const monthlyTrend = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      const month = d.getMonth();
      const year = d.getFullYear();
      const mRenewals = renewals.filter((r) => {
        const rd = new Date(r.renewal_date);
        return rd.getMonth() === month && rd.getFullYear() === year;
      });
      const mTotal = mRenewals.length;
      const mRenewed = mRenewals.filter((r) => r.status === "مكتمل").length;
      const mCancelled = mRenewals.filter((r) => r.status === "ملغي بسبب").length;
      return {
        label: MONTHS_AR[month].slice(0, 3),
        value: mTotal > 0 ? Math.round((mRenewed / mTotal) * 100) : 0,
        target: mTotal > 0 ? Math.round((mCancelled / mTotal) * 100) : 0,
      };
    });

    return {
      total,
      renewed,
      cancelled,
      scheduled,
      following,
      waiting,
      renewalRate,
      churnRate,
      revenueLoss,
      totalRevenue,
      cancelReasonsArr,
      monthlyTrend,
    };
  }, [renewals, analyticsBase, rv]);

  /* ─── Achievement Summary (filtered by period) ─── */
  const summaryBounds = useMemo(() => {
    const now = new Date();
    let startDate: Date;
    let endDate = new Date(now);
    endDate.setHours(23, 59, 59, 999);

    if (summaryPeriod === "today") {
      startDate = new Date(now);
      startDate.setHours(0, 0, 0, 0);
    } else if (summaryPeriod === "week") {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - now.getDay());
      startDate.setHours(0, 0, 0, 0);
      // End of week (Saturday)
      endDate = new Date(startDate);
      endDate.setDate(startDate.getDate() + 6);
      endDate.setHours(23, 59, 59, 999);
    } else if (summaryPeriod === "month") {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      endDate.setHours(23, 59, 59, 999);
    } else if (summaryPeriod === "quarter") {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      startDate = new Date(now.getFullYear(), qMonth, 1);
      endDate = new Date(now.getFullYear(), qMonth + 3, 0);
      endDate.setHours(23, 59, 59, 999);
    } else {
      // custom
      startDate = customRange.from ? new Date(customRange.from) : new Date(now.getFullYear(), now.getMonth(), 1);
      if (customRange.to) endDate = new Date(customRange.to + "T23:59:59");
    }

    return { startDate, endDate };
  }, [summaryPeriod, customRange]);

  // البند 8: «تم التواصل» = أي ملاحظة في سجل المتابعة على تجديد خلال الفترة (مو الحالة الحالية)
  const [contactedRenewalIds, setContactedRenewalIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    let alive = true;
    const { startDate, endDate } = summaryBounds;
    fetchRenewalIdsWithNotes(startDate.toISOString(), endDate.toISOString())
      .then((ids) => { if (alive) setContactedRenewalIds(ids); })
      .catch(() => { if (alive) setContactedRenewalIds(null); });
    return () => { alive = false; };
  }, [summaryBounds, renewals.length]);

  const achievementSummary = useMemo(() => {
    const { startDate, endDate } = summaryBounds;
    // Filter renewals by period:
    // - Completed: use payment_date (actual payment) or updated_at as fallback
    // - Contacted (جاري المتابعة / انتظار الدفع): use updated_at (when team contacted)
    // - Others: use renewal_date (target due date)
    const pad2 = (n: number) => String(n).padStart(2, "0");
    const fmtDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const startStr = fmtDate(startDate);
    const endStr = fmtDate(endDate);
    const periodRenewals = renewals.filter(r => {
      const effectiveDate = r.status === "مكتمل"
        ? (r.payment_date || r.updated_at?.slice(0, 10) || r.renewal_date)
        : (r.status === "جاري المتابعة" || r.status === "انتظار الدفع")
          ? (r.updated_at?.slice(0, 10) || r.renewal_date)
          : r.renewal_date;
      return effectiveDate >= startStr && effectiveDate <= endStr;
    });

    const completed = periodRenewals.filter(r => r.status === "مكتمل");
    const cancelled = periodRenewals.filter(r => r.status === "ملغي بسبب");
    // تواصل = له ملاحظة في سجل المتابعة خلال الفترة (أي تجديد، حتى لو موعده خارج الفترة).
    // لين تتحمّل الملاحظات نرجع للطريقة القديمة (حالة «جاري المتابعة/انتظار الدفع»).
    const contacted = contactedRenewalIds
      ? renewals.filter(r => contactedRenewalIds.has(r.id))
      : periodRenewals.filter(r => r.status === "جاري المتابعة" || r.status === "انتظار الدفع");
    const completedRevenue = completed.reduce((s, r) => s + rv(r), 0);
    const lostRevenue = cancelled.reduce((s, r) => s + rv(r), 0);
    const avgDealValue = completed.length > 0 ? Math.round(completedRevenue / completed.length) : 0;
    const successRate = periodRenewals.length > 0 ? Math.round((completed.length / periodRenewals.length) * 100) : 0;

    // Top performer (assigned_rep with most completions)
    const repMap: Record<string, number> = {};
    completed.forEach(r => { if (r.assigned_rep) repMap[r.assigned_rep] = (repMap[r.assigned_rep] || 0) + 1; });
    const topRep = Object.entries(repMap).sort((a, b) => b[1] - a[1])[0];

    // Plan/package breakdown for completed renewals
    const planMap: Record<string, { count: number; revenue: number }> = {};
    completed.forEach(r => {
      const plan = r.plan_name || "بدون باقة";
      if (!planMap[plan]) planMap[plan] = { count: 0, revenue: 0 };
      planMap[plan].count += 1;
      planMap[plan].revenue += rv(r);
    });
    const planBreakdown = Object.entries(planMap)
      .map(([plan, data]) => ({ plan, ...data }))
      .sort((a, b) => b.count - a.count);

    // Generate recommendations
    const recommendations: string[] = [];
    if (completed.length > 0) {
      const completedPlanNames = new Set(Object.keys(planMap));
      const missingPlans = [...PLANS].filter(p => !completedPlanNames.has(p));
      if (missingPlans.length > 0) {
        recommendations.push(`💡 لم يتحقق أي تجديد في: ${missingPlans.join("، ")} — ركّز على التواصل مع عملاء هذه الباقات`);
      }
      const maxCount = Math.max(...planBreakdown.map(p => p.count));
      const weakPlans = planBreakdown.filter(p => p.count > 0 && p.count <= maxCount * 0.3);
      if (weakPlans.length > 0 && missingPlans.length === 0) {
        recommendations.push(`📊 باقات تحتاج تركيز أكثر: ${weakPlans.map(p => p.plan).join("، ")}`);
      }
    } else if (periodRenewals.length > 0) {
      recommendations.push(`⚠️ لا يوجد تجديد مكتمل في هذه الفترة — حاول إغلاق تجديد واحد على الأقل`);
    }

    return {
      periodRenewals: periodRenewals.length,
      completed: completed.length,
      cancelled: cancelled.length,
      contacted: contacted.length,
      completedRevenue,
      lostRevenue,
      avgDealValue,
      successRate,
      topRep: topRep ? { name: topRep[0], count: topRep[1] } : null,
      planBreakdown,
      recommendations,
      // Store IDs for filtering
      completedIds: new Set(completed.map(r => r.id)),
      cancelledIds: new Set(cancelled.map(r => r.id)),
      contactedIds: new Set(contacted.map(r => r.id)),
      allPeriodIds: new Set(periodRenewals.map(r => r.id)),
    };
  }, [renewals, summaryBounds, contactedRenewalIds, rv]);

  // Apply summary filter if active (overrides base filter to show matching renewals)
  const filteredRenewals_summary = summaryFilter
    ? (() => {
        const ids = summaryFilter === "completed" || summaryFilter === "revenue" || summaryFilter === "success"
          ? achievementSummary.completedIds
          : summaryFilter === "lost" ? achievementSummary.cancelledIds
          : summaryFilter === "contacted" ? achievementSummary.contactedIds
          : achievementSummary.allPeriodIds;
        const result = renewals.filter(r => ids.has(r.id));
        return clientSearch ? result.filter(r => r.customer_name.toLowerCase().includes(clientSearch.toLowerCase()) || (r.client_code && r.client_code.toLowerCase().includes(clientSearch.toLowerCase()))) : result;
      })()
    : filteredRenewals_base;

  /* ─── Focus filter (daily task boxes) ─── */
  const [focusFilter, setFocusFilter] = useState<"overdue" | "today" | "week" | "month" | null>(null);

  const _activeRenewals = (summaryFilter ? filteredRenewals_summary : focusBase_unsummarized).filter(r => r.status !== "مكتمل" && r.status !== "ملغي بسبب");
  const focusOverdue = _activeRenewals.filter(r => (r.renewal_date || "") < todayStr);
  const focusToday   = _activeRenewals.filter(r => (r.renewal_date || "").slice(0, 10) === todayStr);
  const in7Days = (() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10); })();
  const focusWeek    = _activeRenewals.filter(r => { const rd = (r.renewal_date || "").slice(0, 10); return rd > todayStr && rd <= in7Days; });
  const focusMonth   = _activeRenewals.filter(r => {
    const rd = new Date(r.renewal_date);
    const now = new Date();
    return rd.getFullYear() === now.getFullYear() && rd.getMonth() === now.getMonth();
  });

  const filteredRenewals = focusFilter === "overdue" ? focusOverdue
    : focusFilter === "today" ? focusToday
    : focusFilter === "week" ? focusWeek
    : focusFilter === "month" ? focusMonth
    : filteredRenewals_summary;

  /* ─── Global search (bypasses month/year/status filters) ─── */
  const globalSearchActive = globalSearch.trim().length > 0;
  const globalSearchResults = globalSearchActive
    ? renewals.filter((r) => fuzzyMatchRenewal(globalSearch.trim(), r))
    : null;

  const finalRenewals = globalSearchResults ?? filteredRenewals;

  // Priority sort: overdue → today → this week → rest (applied when no explicit sort active)
  const prioritySorted = [...finalRenewals].sort((a, b) => {
    const getPriority = (r: typeof a) => {
      if (r.status === "مكتمل" || r.status === "ملغي بسبب") return 4;
      const rd = (r.renewal_date || "").slice(0, 10);
      if (rd < todayStr) return 0;
      if (rd === todayStr) return 1;
      if (rd <= in7Days) return 2;
      return 3;
    };
    const pa = getPriority(a), pb = getPriority(b);
    if (pa !== pb) return pa - pb;
    return (a.renewal_date || "").localeCompare(b.renewal_date || "");
  });

  /* ─── Donut data ─── */
  const donutSegments = [
    { label: "مكتمل", value: analytics.renewed, color: "#10B981" },
    { label: "ملغي بسبب", value: analytics.cancelled, color: "#EF4444" },
    { label: "مجدول", value: analytics.scheduled, color: "#3B82F6" },
    { label: "جاري المتابعة", value: analytics.following, color: "#F59E0B" },
    { label: "انتظار الدفع", value: analytics.waiting, color: "#A855F7" },
  ];

  /* ─── KPI Statuses ─── */
  const renewalStatus = getKpiStatus(analytics.renewalRate, kpiTargets.renewal_rate);
  const churnStatus = getKpiStatus(kpiTargets.churn_max, analytics.churnRate); // inverted

  /* ─── Handlers ─── */
  function openAddModal() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, assigned_rep: authUser?.name || "" });
    setCancelError(null);
    setModalOpen(true);
  }

  function openEditModal(renewal: Renewal) {
    setEditingId(renewal.id);
    setCancelError(null);
    setForm({
      customer_name: renewal.customer_name,
      customer_phone: renewal.customer_phone || "",
      plan_name: renewal.plan_name,
      plan_price: renewal.plan_price,
      renewal_date: renewal.renewal_date,
      payment_date: renewal.payment_date ? renewal.payment_date.slice(0, 10) : "",
      status: renewal.status,
      cancel_reason: renewal.cancel_reason || "",
      cancel_note: renewal.cancel_note || "",
      assigned_rep: renewal.assigned_rep || "",
      notes: renewal.notes || "",
    });
    setModalOpen(true);
  }

  /** السجلات الأخرى بنفس الجوال — صفقات (المكتب/الدعم) وتجديدات */
  const phoneDupes = useMemo(() => {
    const key = phoneKey(form.customer_phone);
    if (!key || !phoneRows) return { deals: [] as DealPhoneRow[], renewals: [] as RenewalPhoneRow[] };
    const self = editingId ? renewals.find((r) => r.id === editingId) : undefined;
    if (self && phoneKey(self.customer_phone) === key) return { deals: [], renewals: [] };
    return {
      deals: phoneRows.deals.filter((d) => phoneKey(d.client_phone) === key),
      renewals: phoneRows.renewals.filter((r) => phoneKey(r.customer_phone) === key && r.id !== editingId),
    };
  }, [form.customer_phone, phoneRows, editingId, renewals]);
  const phoneDupCount = phoneDupes.deals.length + phoneDupes.renewals.length;
  useEffect(() => {
    if (!modalOpen) return;
    let alive = true;
    Promise.all([fetchDealPhones(), fetchRenewalPhones()])
      .then(([deals, rens]) => { if (alive) setPhoneRows({ deals, renewals: rens }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [modalOpen]);
  useEffect(() => { setDupAck(false); }, [form.customer_phone]);

  async function handleSave() {
    if (!form.customer_name.trim() || !form.plan_name.trim() || !form.renewal_date) return;
    const editingRenewalForName = editingId ? renewals.find((r) => r.id === editingId) : undefined;
    if (!hasNameLetters(form.customer_name) && rulesApply(editingRenewalForName?.created_at)) {
      setNameError(NAME_RULE_MESSAGE);
      return;
    }
    setNameError(null);
    // الرقم مسجل مسبقاً: أول ضغطة تعرض السجلات ومسؤوليها، والثانية تأكيد صريح
    if (phoneDupCount > 0 && !dupAck) {
      setDupAck(true);
      return;
    }
    if (form.status === "ملغي بسبب") {
      const editingRenewal = editingId ? renewals.find((r) => r.id === editingId) : undefined;
      const err = reasonError(form.cancel_reason, form.cancel_note);
      if (err && rulesApply(editingRenewal?.created_at)) {
        setCancelError(err.replace("الخسارة", "الإلغاء"));
        return;
      }
    }
    setCancelError(null);
    setSaving(true);
    try {
      const isCompleting = form.status === "مكتمل";
      const payload = {
        customer_name: form.customer_name,
        customer_phone: form.customer_phone || undefined,
        plan_name: form.plan_name,
        plan_price: form.plan_price,
        renewal_date: form.renewal_date,
        payment_date: form.payment_date ? dateToTimestamp(form.payment_date) : (isCompleting ? saudiTimestamp() : null),
        status: form.status,
        cancel_reason: form.status === "ملغي بسبب" ? form.cancel_reason || undefined : undefined,
        // cancel_note يُرسل فقط مع «أخرى» (أو لمسح نص قديم)
        ...(form.status === "ملغي بسبب" && form.cancel_reason === OTHER_REASON
          ? { cancel_note: form.cancel_note.trim() || null }
          : editingId && renewals.find((r) => r.id === editingId)?.cancel_note ? { cancel_note: null } : {}),
        assigned_rep: form.assigned_rep || undefined,
        notes: form.notes || undefined,
      };

      if (editingId) {
        const oldRenewal = renewals.find((r) => r.id === editingId);
        const updated = await updateRenewal(editingId, payload);
        setRenewals((prev) => prev.map((r) => (r.id === editingId ? updated : r)));

        /* Auto-track changes */
        if (oldRenewal) {
          const author = authUser?.name || "النظام";
          const changes: string[] = [];
          if (oldRenewal.status !== form.status) changes.push(`الحالة: ${oldRenewal.status} ← ${form.status}`);
          if (oldRenewal.plan_name !== form.plan_name) changes.push(`الباقة: ${oldRenewal.plan_name} ← ${form.plan_name}`);
          if (oldRenewal.plan_price !== form.plan_price) changes.push(`السعر: ${oldRenewal.plan_price} ← ${form.plan_price} ر.س`);
          if ((oldRenewal.assigned_rep || "") !== (form.assigned_rep || "")) changes.push(`المسؤول: ${oldRenewal.assigned_rep || "—"} ← ${form.assigned_rep || "—"}`);
          if (oldRenewal.renewal_date !== form.renewal_date) changes.push(`موعد التجديد: ${oldRenewal.renewal_date} ← ${form.renewal_date}`);
          if ((oldRenewal.payment_date || "") !== (form.payment_date || "")) changes.push(`تاريخ الدفع: ${oldRenewal.payment_date || "—"} ← ${form.payment_date || "—"}`);
          if (changes.length > 0) {
            createFollowUpNote("renewal", editingId, `📝 تحديث تلقائي:\n${changes.join("\n")}`, author).catch(console.error);
          }
          if (oldRenewal.status !== "مكتمل" && form.status === "مكتمل") {
            triggerSaleCelebration({
              id: `renewal-${editingId}`,
              repName: form.assigned_rep || author,
              clientName: form.customer_name,
              value: form.plan_price,
              type: "renewal",
            });
          }
        }
      } else {
        const created = await createRenewal(payload as Omit<Renewal, "id" | "org_id" | "created_at" | "updated_at">);
        setRenewals((prev) => [...prev, created].sort(
          (a, b) => new Date(a.renewal_date).getTime() - new Date(b.renewal_date).getTime()
        ));
        if (form.status === "مكتمل") {
          triggerSaleCelebration({
            id: `renewal-${created.id}`,
            repName: form.assigned_rep || authUser?.name || "أحد الفريق",
            clientName: form.customer_name,
            value: form.plan_price,
            type: "renewal",
          });
        }
      }
      setModalOpen(false);
    } catch (err) {
      console.error(err);
      alert("حدث خطأ أثناء الحفظ. حاول مرة أخرى.");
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
        await deleteRenewal(deleteId);
        setRenewals((prev) => prev.filter((r) => r.id !== deleteId));
      } catch (err) {
        console.error(err);
      }
    }
    setDeleteOpen(false);
    setDeleteId(null);
  }

  /* ─── Pagination ─── */
  const PAGE_SIZE = 25;
  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(prioritySorted.length / PAGE_SIZE));
  const paginatedRenewals = prioritySorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => { setCurrentPage(1); }, [statusFilter, clientSearch, globalSearch, salesTypeTab, summaryFilter, monthFilter, tableDateFilter, tableCustomFrom, tableCustomTo, focusFilter, silentFilter]);

  /* ─── Excel template download ─── */
  const [uploadStatus, setUploadStatus] = useState<"idle" | "importing" | "done" | "error">("idle");
  const [uploadResult, setUploadResult] = useState<{ imported: number; skipped: number } | null>(null);

  const downloadRenewalsTemplate = useCallback(async () => {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const headers = ["اسم العميل", "رقم التواصل", "الباقة", "تاريخ الانتهاء", "الحالة", "المسؤول", "ملاحظات"];
    const statuses = RENEWAL_STATUSES;
    const plans = PLANS;
    const empNames = employees.filter(e => e.status !== "إجازة").map(e => e.name);
    const sample = [
      ["مثال: محمد أحمد", "05xxxxxxxx", plans[0] || "الاساسية", todayLocal(), statuses[0] || "مجدول", empNames[0] || "", ""],
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, ...sample]);
    ws["!cols"] = headers.map(() => ({ wch: 20 }));
    XLSX.utils.book_append_sheet(wb, ws, "التجديدات");

    // Reference sheet for statuses + plans
    const refHeaders = ["الحالات المتاحة", "الباقات المتاحة", "الموظفين"];
    const maxLen = Math.max(statuses.length, plans.length, empNames.length);
    const refRows = Array.from({ length: maxLen }, (_, i) => [
      statuses[i] || "", plans[i] || "", empNames[i] || "",
    ]);
    const refWs = XLSX.utils.aoa_to_sheet([refHeaders, ...refRows]);
    refWs["!cols"] = refHeaders.map(() => ({ wch: 22 }));
    XLSX.utils.book_append_sheet(wb, refWs, "مرجع القيم");

    const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `قالب-التجديدات-${todayLocal()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }, [employees]);

  const handleRenewalsUpload = useCallback(async (file: File) => {
    if (!file.name.match(/\.(xlsx|xls|csv)$/i)) return;
    setUploadStatus("importing");
    setUploadResult(null);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
      const ws = workbook.Sheets[workbook.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) as unknown[][];

      const HEADER_KEYWORDS = ["اسم", "عميل", "جوال", "هاتف", "phone", "تاريخ", "باقة", "خطة", "حالة", "مسؤول", "name", "plan", "status"];
      const isHeaderRow = (row: unknown[]) =>
        row.some(c => HEADER_KEYWORDS.some(k => String(c).trim().toLowerCase().includes(k)));
      const headerRowIdx = isHeaderRow(json[0] as unknown[]) ? 0 : isHeaderRow(json[1] as unknown[]) ? 1 : 0;
      const headers = (json[headerRowIdx] as unknown[]).map(h => String(h).trim().toLowerCase());
      const rows = json.slice(headerRowIdx + 1).filter(r => (r as unknown[]).some(c => c !== "" && c != null));

      const colPatterns: Record<string, string[]> = {
        customer_name: ["اسم العميل", "العميل", "الاسم", "اسم"],
        customer_phone: ["رقم التواصل", "جوال", "الجوال", "رقم الجوال", "هاتف", "phone"],
        plan_name: ["الباقة", "الخطة", "اسم الخطة", "plan"],
        renewal_date: ["تاريخ الانتهاء", "تاريخ التجديد", "موعد التجديد", "تاريخ"],
        status: ["الحالة", "حالة", "status"],
        assigned_rep: ["المسؤول", "مندوب", "موظف"],
        notes: ["ملاحظات", "notes"],
      };

      const colMap: Record<string, number> = {};
      for (const [field, keywords] of Object.entries(colPatterns)) {
        for (let i = 0; i < headers.length; i++) {
          if (keywords.some(k => headers[i].includes(k.toLowerCase()))) {
            colMap[field] = i;
            break;
          }
        }
      }

      const cell = (row: unknown[], f: string) => {
        const idx = colMap[f];
        if (idx === undefined || idx < 0 || row[idx] == null || row[idx] === "") return "";
        const raw = row[idx];
        // Phone numbers stored as floats lose the leading zero — convert to int string
        if (f === "customer_phone" && typeof raw === "number") {
          return String(Math.round(raw));
        }
        return String(raw).trim();
      };

      const toDate = (val: unknown): string | undefined => {
        if (!val && val !== 0) return undefined;
        if (typeof val === "number") {
          const d = new Date(Math.round((val - 25569) * 86400 * 1000));
          if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
        }
        const s = String(val).trim();
        if (!s) return undefined;
        const d = new Date(s);
        return isNaN(d.getTime()) ? undefined : d.toISOString().split("T")[0];
      };

      const existingKeys = new Set(renewals.map(r =>
        (r.customer_name || "").toLowerCase() + "|" + (r.customer_phone || "").replace(/\s/g, "") + "|" + (r.renewal_date || "")
      ));

      const batch: Omit<Renewal, "id" | "org_id" | "created_at" | "updated_at">[] = [];
      let skipped = 0;

      for (const rawRow of rows) {
        const row = rawRow as unknown[];
        const name = cell(row, "customer_name");
        if (!name) continue;

        const phone = cell(row, "customer_phone") || undefined;
        const renewalDate = toDate(colMap.renewal_date !== undefined ? row[colMap.renewal_date] : undefined) ?? todayLocal();

        const key = name.toLowerCase() + "|" + (phone || "").replace(/\s/g, "") + "|" + renewalDate;
        if (existingKeys.has(key)) { skipped++; continue; }
        existingKeys.add(key);

        const price = colMap.plan_name !== undefined ? row[colMap.plan_name] : undefined;
        batch.push({
          customer_name: name,
          customer_phone: phone,
          plan_name: cell(row, "plan_name") || "الاساسية",
          plan_price: 0,
          renewal_date: renewalDate,
          status: cell(row, "status") || "مجدول",
          assigned_rep: cell(row, "assigned_rep") || undefined,
          notes: cell(row, "notes") || undefined,
        });
      }

      let imported = 0;
      if (batch.length > 0) {
        imported = await insertManyRenewals(batch);
      }

      await saveUploadRecord({
        filename: file.name,
        sheets_count: 1,
        deals_imported: 0,
        tickets_imported: 0,
        renewals_imported: imported,
        status: "done",
      }).catch(() => {});

      const [r] = await Promise.all([fetchRenewals()]);
      setRenewals(r);
      setUploadResult({ imported, skipped });
      setUploadStatus("done");
      setTimeout(() => setUploadStatus("idle"), 5000);
    } catch (err) {
      console.error("Renewals upload error:", err);
      setUploadStatus("error");
      setTimeout(() => setUploadStatus("idle"), 4000);
    }
  }, [renewals]);

  return (
    <div className="space-y-6">
      <MyDayLink />
      {/* ─── Page Header ─── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-cyan-dim flex items-center justify-center">
            <RefreshCw className="w-4 h-4 text-cyan" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-foreground">التجديدات</h1>
            <p className="text-xs text-muted-foreground">
              تتبع تجديد اشتراكات العملاء وأيام التجديد المتبقية
            </p>
            {(() => {
              const quotes = [
                { text: "الحفاظ على عميل حالي أسهل 5 مرات من كسب عميل جديد", author: "فيليب كوتلر" },
                { text: "العملاء المخلصون لا يعودون فقط، بل يحيلون غيرهم إليك", author: "تشيب بيل" },
                { text: "خدمة ما بعد البيع هي بداية البيع القادم", author: "جو جيرارد" },
                { text: "اجعل تجربة العميل أولوية وسيكافئك بالولاء", author: "جيف بيزوس" },
                { text: "العميل لا يهتم بما تعرفه حتى يعرف كم تهتم به", author: "زيغ زيغلار" },
                { text: "أفضل طريقة للاحتفاظ بالعملاء هي التفكير بما يريدون مسبقاً", author: "ستيف جوبز" },
                { text: "التجديد ليس نهاية العلاقة، بل إعادة التأكيد عليها", author: "لينكولن مورفي" },
                { text: "العميل الراضي يخبر 3 أشخاص، والغاضب يخبر 3000", author: "بيت بلاكشو" },
                { text: "لا تبع منتجاً، بل ابنِ علاقة تدوم", author: "هارفي ماكاي" },
                { text: "الولاء لا يُشترى بالخصومات، بل يُبنى بالثقة", author: "سيث غودين" },
                { text: "الاستماع للعميل أهم من إقناعه", author: "بريان تريسي" },
                { text: "العميل الذي يجدد هو العميل الذي يثق بك", author: "توم بيترز" },
                { text: "الشركات العظيمة تبنيها العلاقات، لا المبيعات", author: "ريتشارد برانسون" },
                { text: "كل تجديد ناجح هو قصة نجاح مشتركة", author: "نيك ميتا" },
                { text: "ركز على القيمة التي تقدمها والتجديد سيأتي تلقائياً", author: "جايسون ليمكين" },
                { text: "المتابعة المستمرة تحوّل العميل العادي إلى سفير لعلامتك", author: "شيب هايكن" },
                { text: "الاحتفاظ بالعملاء ليس تكلفة، بل استثمار", author: "فريد رايشهلد" },
                { text: "كل مكالمة متابعة هي فرصة لتقوية العلاقة", author: "جو جيرارد" },
                { text: "التميز ليس في البيع الأول، بل في استمرار العلاقة", author: "ماري كاي آش" },
                { text: "الخدمة الممتازة هي أقوى استراتيجية تسويقية", author: "آل ريس" },
                { text: "اهتم بعميلك وسيهتم هو بأرباحك", author: "جون ماكسويل" },
                { text: "العلاقات المبنية على الثقة تصمد أمام أي منافس", author: "ستيفن كوفي" },
                { text: "لا يوجد عميل صغير، كل عميل يستحق أفضل خدمة", author: "سام والتون" },
                { text: "النجاح الحقيقي هو أن يعود العميل مراراً وتكراراً", author: "جان كارلزون" },
                { text: "الإنصات للعميل يكشف لك ما لا تكشفه أي أبحاث", author: "دايل كارنيجي" },
                { text: "اجعل كل تفاعل مع العميل لا يُنسى", author: "والت ديزني" },
                { text: "العميل الذي يشعر بالتقدير لن يفكر في المغادرة", author: "تيري ليهي" },
                { text: "في عالم التجديدات، المتابعة هي الملك", author: "ديفيد سكوك" },
                { text: "أسهل طريقة لزيادة الإيرادات هي عدم فقدان العملاء الحاليين", author: "باتريك كامبل" },
                { text: "كل يوم هو فرصة لتحويل عميل عادي إلى عميل دائم", author: "كين بلانشارد" },
              ];
              const dayIndex = Math.floor(Date.now() / 86400000) % quotes.length;
              const q = quotes[dayIndex];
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
          <Button variant="outline" size="sm" onClick={downloadRenewalsTemplate} className="gap-1.5 border-cyan/30 text-cyan hover:bg-cyan/10">
            <Download className="w-3.5 h-3.5" />
            قالب Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
            onClick={() => document.getElementById("renewals-upload")?.click()}
            disabled={uploadStatus === "importing"}
          >
            <Upload className="w-3.5 h-3.5" />
            {uploadStatus === "importing" ? "جاري الرفع..." : "رفع Excel"}
          </Button>
          <input
            id="renewals-upload"
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleRenewalsUpload(f); e.target.value = ""; }}
          />
          <Button onClick={openAddModal} className="gap-1.5">
            <Plus className="w-4 h-4" />
            إضافة تجديد
          </Button>
        </div>
      </div>

      {/* Upload result banner */}
      {uploadStatus === "done" && uploadResult && (
        <div className="flex items-center gap-3 bg-green-dim border border-cc-green/30 rounded-[14px] p-3 text-sm">
          <FileSpreadsheet className="w-5 h-5 text-cc-green shrink-0" />
          <span className="text-cc-green font-semibold">
            تم رفع {uploadResult.imported} تجديد بنجاح
            {uploadResult.skipped > 0 && ` (${uploadResult.skipped} مكرر تم تخطيه)`}
          </span>
        </div>
      )}
      {uploadStatus === "error" && (
        <div className="flex items-center gap-3 bg-red-dim border border-cc-red/30 rounded-[14px] p-3 text-sm text-cc-red">
          خطأ في رفع الملف — تأكد من صيغة الملف
        </div>
      )}

      {/* ─── Sales Type Tabs ─── */}
      <div className="flex items-center gap-1.5 bg-white/[0.04] rounded-xl p-1 border border-white/[0.06] w-fit">
        {([
          { key: "all" as const, label: "الكل", count: renewals.length },
          { key: "office" as const, label: "تجديدات المكتب", count: renewals.filter((r) => r.sales_type === "office").length },
          { key: "support" as const, label: "تجديدات الدعم", count: renewals.filter((r) => (r.sales_type || "support") === "support").length },
        ]).map((tab) => {
          const active = salesTypeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setSalesTypeTab(tab.key)}
              className={`px-3.5 py-1.5 rounded-lg text-[12px] font-semibold transition-all flex items-center gap-1.5 ${
                active
                  ? "bg-cyan/15 text-cyan border border-cyan/30"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
              <span className={`text-[12px] px-1.5 py-0.5 rounded-full ${active ? "bg-cyan/20" : "bg-white/[0.05]"}`}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ─── Daily Focus Boxes ─── */}
      {!loading && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {/* Overdue */}
          <button
            onClick={() => setFocusFilter(focusFilter === "overdue" ? null : "overdue")}
            className={`rounded-2xl p-4 text-right transition-all border ${
              focusFilter === "overdue"
                ? "bg-cc-red/15 border-cc-red/40 ring-1 ring-cc-red/30"
                : "cc-card border-transparent hover:border-cc-red/30 hover:bg-cc-red/[0.06]"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-2xl font-extrabold ${focusFilter === "overdue" ? "text-cc-red" : focusOverdue.length > 0 ? "text-cc-red" : "text-muted-foreground"}`}>
                {focusOverdue.length}
              </span>
              <span className="text-xl">{focusOverdue.length > 0 ? "🔴" : "✅"}</span>
            </div>
            <p className="text-sm font-bold text-foreground">متأخر</p>
            <p className="text-[12px] text-muted-foreground mt-0.5">تجاوز موعد التجديد</p>
          </button>
          {/* Today */}
          <button
            onClick={() => setFocusFilter(focusFilter === "today" ? null : "today")}
            className={`rounded-2xl p-4 text-right transition-all border ${
              focusFilter === "today"
                ? "bg-amber/15 border-amber/40 ring-1 ring-amber/30"
                : "cc-card border-transparent hover:border-amber/30 hover:bg-amber/[0.06]"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-2xl font-extrabold ${focusFilter === "today" ? "text-amber" : focusToday.length > 0 ? "text-amber" : "text-muted-foreground"}`}>
                {focusToday.length}
              </span>
              <span className="text-xl">🟡</span>
            </div>
            <p className="text-sm font-bold text-foreground">اليوم</p>
            <p className="text-[12px] text-muted-foreground mt-0.5">موعدهم اليوم</p>
          </button>
          {/* This week */}
          <button
            onClick={() => setFocusFilter(focusFilter === "week" ? null : "week")}
            className={`rounded-2xl p-4 text-right transition-all border ${
              focusFilter === "week"
                ? "bg-cyan/15 border-cyan/40 ring-1 ring-cyan/30"
                : "cc-card border-transparent hover:border-cyan/30 hover:bg-cyan/[0.06]"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-2xl font-extrabold ${focusFilter === "week" ? "text-cyan" : focusWeek.length > 0 ? "text-cyan" : "text-muted-foreground"}`}>
                {focusWeek.length}
              </span>
              <span className="text-xl">📅</span>
            </div>
            <p className="text-sm font-bold text-foreground">هذا الأسبوع</p>
            <p className="text-[12px] text-muted-foreground mt-0.5">خلال 7 أيام القادمة</p>
          </button>
          {/* This month */}
          <button
            onClick={() => setFocusFilter(focusFilter === "month" ? null : "month")}
            className={`rounded-2xl p-4 text-right transition-all border ${
              focusFilter === "month"
                ? "bg-cc-purple/15 border-cc-purple/40 ring-1 ring-cc-purple/30"
                : "cc-card border-transparent hover:border-cc-purple/30 hover:bg-cc-purple/[0.06]"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-2xl font-extrabold ${focusFilter === "month" ? "text-cc-purple" : focusMonth.length > 0 ? "text-cc-purple" : "text-muted-foreground"}`}>
                {focusMonth.length}
              </span>
              <span className="text-xl">📆</span>
            </div>
            <p className="text-sm font-bold text-foreground">هذا الشهر</p>
            <p className="text-[12px] text-muted-foreground mt-0.5">تجديدات الشهر الحالي</p>
          </button>
        </div>
      )}

      {/* ─── Smart Notification Banner ─── */}
      {!loading && !notifDismissed && (focusOverdue.length > 0 || focusToday.length > 0) && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-[14px] bg-gradient-to-l from-amber/[0.08] to-cc-red/[0.05] border border-amber/20">
          <Bell className="w-4 h-4 text-amber mt-0.5 shrink-0 animate-pulse" />
          <div className="flex-1 space-y-1">
            {focusOverdue.length > 0 && (
              <p className="text-sm text-cc-red font-semibold">
                🔴 {focusOverdue.length} عميل تجاوز موعد التجديد — يحتاج تواصل عاجل
              </p>
            )}
            {focusToday.length > 0 && (
              <p className="text-sm text-amber font-semibold">
                🟡 {focusToday.length} عميل موعدهم اليوم — لا تترك اليوم ينتهي بدون تواصل
              </p>
            )}
            {focusWeek.length > 0 && (
              <p className="text-xs text-muted-foreground">
                📅 {focusWeek.length} عميل خلال الأسبوع القادم — ابدأ التحضير مبكراً
              </p>
            )}
          </div>
          <button
            onClick={() => setNotifDismissed(true)}
            className="text-muted-foreground hover:text-foreground text-xs px-2 py-1 rounded-lg hover:bg-white/[0.06] shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* ─── Renewals Table ─── */}
      <div id="renewals-table" className="cc-card rounded-[14px] overflow-x-auto scroll-mt-4">
        <div className="px-4 pt-4 pb-0 flex items-center justify-between">
          <h3 className="text-sm font-bold text-foreground">
            تذاكر التجديدات
            {focusFilter && (
              <span className={`mr-2 text-xs font-medium px-2 py-0.5 rounded-full ${
                focusFilter === "overdue" ? "bg-cc-red/15 text-cc-red"
                : focusFilter === "today" ? "bg-amber/15 text-amber"
                : "bg-cyan/15 text-cyan"
              }`}>
                {focusFilter === "overdue" ? "متأخر" : focusFilter === "today" ? "اليوم" : "هذا الأسبوع"}
              </span>
            )}
          </h3>
          {focusFilter && (
            <button onClick={() => setFocusFilter(null)} className="text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded-lg hover:bg-white/[0.06]">
              ✕ إلغاء الفلتر
            </button>
          )}
        </div>
        {/* ─── Global Search ─── */}
        <div className="px-4 pt-3 pb-2">
          <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors ${globalSearchActive ? "border-cc-purple/50 bg-cc-purple/[0.06]" : "border-border bg-white/[0.03]"}`}>
            <svg className={`w-4 h-4 shrink-0 ${globalSearchActive ? "text-cc-purple" : "text-muted-foreground"}`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="بحث عام — اسم العميل أو رقم الجوال (يبحث في كل الفترات)"
              className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
              dir="rtl"
            />
            {globalSearchActive && (
              <button onClick={() => setGlobalSearch("")} className="text-muted-foreground hover:text-foreground text-xs px-1.5 py-0.5 rounded-lg hover:bg-white/[0.06] shrink-0">
                ✕
              </button>
            )}
          </div>
          {globalSearchActive && (
            <p className="mt-1.5 text-[12px] text-cc-purple font-medium">
              {globalSearchResults?.length ?? 0} نتيجة من كل الفترات
              <span className="mr-1 text-muted-foreground font-normal">— الفلاتر والشهر غير مفعّلة أثناء البحث العام</span>
            </p>
          )}
        </div>

        {/* Year + Month filter */}
        {!globalSearchActive && availableYears.length > 1 && (
          <div className="px-4 pt-4 pb-1 flex items-center gap-1.5 flex-wrap">
            <CalendarDays className="w-4 h-4 text-muted-foreground shrink-0" />
            {availableYears.map((y) => (
              <button
                key={y}
                onClick={() => setYearFilter(y)}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold transition-colors border ${
                  yearFilter === y
                    ? "bg-amber/15 text-amber border-amber/30"
                    : "text-muted-foreground border-transparent hover:text-foreground hover:bg-white/[0.06]"
                }`}
              >
                {y}
              </button>
            ))}
          </div>
        )}
        {!globalSearchActive && <div className={`px-4 ${availableYears.length > 1 ? "pt-1" : "pt-4"} pb-2 flex items-center gap-1.5 flex-wrap`}>
          <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
          <button
            onClick={() => setMonthFilter(-1)}
            className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold transition-colors border ${
              monthFilter === -1
                ? "bg-cyan/15 text-cyan border-cyan/30"
                : "text-muted-foreground border-transparent hover:text-foreground hover:bg-white/[0.06]"
            }`}
          >
            الكل
          </button>
          {MONTHS_AR.map((m, i) => (
            <button
              key={i}
              onClick={() => setMonthFilter(i)}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold transition-colors border ${
                monthFilter === i
                  ? "bg-cyan/15 text-cyan border-cyan/30"
                  : "text-muted-foreground border-transparent hover:text-foreground hover:bg-white/[0.06]"
              }`}
            >
              {m.slice(0, 3)}
            </button>
          ))}
        </div>}
        {/* Month completion summary */}
        {!globalSearchActive && monthFilter !== -1 && (() => {
          const total = monthFilteredRenewals.length;
          const completed = monthFilteredRenewals.filter(r => r.status === "مكتمل").length;
          const cancelled = monthFilteredRenewals.filter(r => r.status === "ملغي بسبب").length;
          const pending = total - completed - cancelled;
          const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
          return (
            <div className="px-4 pb-2">
              <div className="flex items-center gap-4 rounded-xl bg-white/[0.03] border border-border/50 px-4 py-2.5">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-foreground">
                        إنجاز {MONTHS_AR[monthFilter]}
                      </span>
                      <span className={`text-[11px] font-medium ${pct >= 80 ? "text-cc-green" : pct >= 50 ? "text-amber" : "text-muted-foreground"}`}>
                        {pct === 100 ? "ممتاز! تم إنجاز الكل" : pct >= 80 ? "أحسنتم! قاربتم على الإنجاز" : pct >= 50 ? "في المسار الصحيح، واصلوا!" : pct >= 25 ? "بداية جيدة، كملوا!" : total > 0 ? "يلا نبدأ! الشهر بانتظاركم" : ""}
                      </span>
                    </div>
                    <span className={`text-sm font-extrabold ${pct >= 80 ? "text-cc-green" : pct >= 50 ? "text-amber" : "text-cc-red"}`}>
                      {pct}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${pct >= 80 ? "bg-cc-green" : pct >= 50 ? "bg-amber" : "bg-cc-red"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[12px] shrink-0">
                  <span className="text-cc-green font-semibold">{completed} مكتمل</span>
                  <span className="text-muted-foreground">|</span>
                  <span className="text-amber font-semibold">{pending} معلّق</span>
                  <span className="text-muted-foreground">|</span>
                  <span className="text-cc-red font-semibold">{cancelled} ملغي</span>
                  <span className="text-muted-foreground">|</span>
                  <span className="text-foreground font-bold">{total} إجمالي</span>
                </div>
              </div>
            </div>
          );
        })()}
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
        <div className="px-4 pb-0 flex items-center gap-3 mt-3 flex-wrap">
          <Input
            value={clientSearch}
            onChange={(e) => setClientSearch(e.target.value)}
            placeholder="ابحث باسم العميل..."
            className="max-w-xs"
          />
          <button
            onClick={() => setSilentFilter(v => !v)}
            className={`flex items-center gap-1.5 text-[12px] px-2.5 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${
              silentFilter
                ? "bg-cc-red/15 border-cc-red/40 text-cc-red font-semibold"
                : "border-border text-muted-foreground hover:text-foreground hover:bg-white/[0.06]"
            }`}
            title="عرض العملاء الذين مضى أكثر من 7 أيام بدون تحديث"
          >
            <Bell className="w-3 h-3" />
            صامت +7 أيام
          </button>
          <button
            onClick={selectAllVisible}
            className="text-[12px] px-2.5 py-1.5 rounded-lg border border-cyan/30 text-cyan hover:bg-cyan/10 transition-colors whitespace-nowrap"
            title="تحديد الكل كهدف يومي"
          >
            <SquareCheck className="w-3 h-3 inline-block ml-1" />
            تحديد الكل
          </button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-center">هدف</TableHead>
              <TableHead className="w-20">الكود</TableHead>
              <TableHead>العميل</TableHead>
              <TableHead>الخطة</TableHead>
              <TableHead>السعر</TableHead>
              <TableHead>موعد التجديد</TableHead>
              <TableHead>تاريخ الدفع</TableHead>
              <TableHead>الأيام المتبقية</TableHead>
              <TableHead>الحالة</TableHead>
              <TableHead>المسؤول</TableHead>
              <TableHead className="text-center">إجراءات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 11 }).map((_, j) => (
                    <TableCell key={j}><Skeleton className="h-4 w-20" /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : filteredRenewals.length === 0 ? (
              <TableRow>
                <TableCell colSpan={11} className="text-center text-muted-foreground py-8">
                  {statusFilter ? "لا توجد تجديدات مطابقة" : "لا توجد تجديدات بعد. اضغط \"إضافة تجديد\" لإضافة أول تجديد."}
                </TableCell>
              </TableRow>
            ) : (
              paginatedRenewals.map((renewal) => {
                const days = renewal.status === "مكتمل" ? 0 : getDaysRemaining(renewal.renewal_date);
                const daysStyle = renewal.status === "مكتمل"
                  ? { color: "text-cc-green", label: "0 يوم" }
                  : getDaysRemainingStyle(days);
                const badge = STATUS_BADGE[renewal.status] || STATUS_BADGE["مجدول"];

                const isTarget = dailyTargetIds.has(renewal.id);
                const isTargetDone = isTarget && renewal.status === "مكتمل";

                return (
                  <TableRow
                    key={renewal.id}
                    className={isTarget ? (isTargetDone ? "bg-cc-green/[0.04]" : "bg-cyan/[0.04]") : ""}
                  >
                    <TableCell className="text-center">
                      <button
                        onClick={() => toggleDailyTarget(renewal.id)}
                        className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${
                          isTargetDone
                            ? "border-cc-green bg-cc-green text-white"
                            : isTarget
                            ? "border-cyan bg-cyan/20 text-cyan"
                            : "border-muted-foreground/30 hover:border-cyan/50"
                        }`}
                      >
                        {isTarget && (
                          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs font-mono">
                      {renewal.client_code || "—"}
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => { setProfileQuery(renewal.customer_phone || renewal.customer_name); setProfileOpen(true); }}
                            className="hover:text-primary hover:underline transition-colors text-right"
                          >
                            {renewal.customer_name}
                          </button>
                          {isTarget && !isTargetDone && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-cyan/10 text-cyan font-medium">
                              هدف اليوم
                            </span>
                          )}
                          {isTargetDone && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-cc-green/15 text-cc-green font-medium">
                              تم الإنجاز
                            </span>
                          )}
                        </div>
                        {latestNotes[renewal.id] && (
                          <p className="text-[11px] text-muted-foreground max-w-[220px] truncate leading-tight" title={latestNotes[renewal.id]}>
                            💬 {latestNotes[renewal.id]}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      <div className="flex flex-col gap-0.5">
                        <span>{renewal.plan_name}</span>
                        {(() => {
                          const rec = getPlanRecommendation(renewal.plan_name);
                          if (!rec || renewal.status === "مكتمل" || renewal.status === "ملغي بسبب") return null;
                          return (
                            <span className={`text-[11px] px-1.5 py-0.5 rounded-md ${rec.bg} ${rec.color} font-medium whitespace-nowrap`}>
                              {rec.text}
                            </span>
                          );
                        })()}
                      </div>
                    </TableCell>
                    <TableCell className="font-bold text-cyan text-xs">
                      {formatMoneyFull(renewal.plan_price)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {formatDate(renewal.renewal_date)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {renewal.payment_date ? (
                        <span className="text-cc-green font-medium">{formatDate(renewal.payment_date)}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <CalendarDays className={`w-3.5 h-3.5 ${daysStyle.color}`} />
                        <span className={`text-xs font-bold ${daysStyle.color}`}>
                          {daysStyle.label}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-center gap-1.5">
                        <span className={`inline-block px-2.5 py-1 rounded-full text-[12px] font-medium ${badge.bg} ${badge.color}`}>
                          {badge.text}
                          {renewal.status === "ملغي بسبب" && renewal.cancel_reason && (
                            <span className="mr-1 text-[11px] opacity-70">({renewal.cancel_reason})</span>
                          )}
                        </span>
                        {renewal.status === "ملغي بسبب" && ["قلة الاستخدام", "الادارة رفضت", "مشكلات تقنية", "مو حاب يجدد بدون سبب"].includes(renewal.cancel_reason || "") && (
                          <span title="قابل لإعادة الاستهداف" className="flex items-center justify-center w-6 h-6 rounded-full bg-amber/10 text-amber cursor-default animate-pulse">
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                            </svg>
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {renewal.assigned_rep || "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-center gap-1">
                        {renewal.customer_phone && renewal.status !== "مكتمل" && renewal.status !== "ملغي بسبب" && (() => {
                          const phone = renewal.customer_phone.replace(/\D/g, "");
                          const intlPhone = phone.startsWith("0") ? "966" + phone.slice(1) : phone;
                          const daysUntil = getDaysRemaining(renewal.renewal_date);
                          const urgency = daysUntil < 0 ? "تجاوز موعد التجديد" : daysUntil === 0 ? "ينتهي اليوم" : `ينتهي خلال ${daysUntil} يوم`;
                          const msg = encodeURIComponent(
                            `السلام عليكم ${renewal.customer_name}،\nنذكركم بأن اشتراككم في باقة "${renewal.plan_name}" ${urgency}.\nنرجو التواصل معنا لتجديد الاشتراك والاستمرار في الخدمة.\nشكراً لثقتكم 🙏`
                          );
                          return (
                            <a
                              href={`https://wa.me/${intlPhone}?text=${msg}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="إرسال تذكير واتساب"
                              className="inline-flex items-center justify-center w-6 h-6 rounded hover:bg-green-500/10 text-green-500 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          );
                        })()}
                        <WatchlistPinButton entityType="renewal" entityId={renewal.id} entityName={renewal.customer_name} section="/renewals" />
                        <div className="relative">
                          <FollowUpLogButton entityType="renewal" entityId={renewal.id} entityName={renewal.customer_name} />
                          {renewal.status !== "مكتمل" && renewal.status !== "ملغي بسبب" && (() => {
                            const daysSince = Math.floor((Date.now() - new Date(renewal.updated_at).getTime()) / 86400000);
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
                          onClick={() => setAssignRenewal(renewal)}
                          title="تعيين لموظف"
                          className="text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => openEditModal(renewal)}
                          title="تعديل"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="destructive"
                          size="icon-xs"
                          onClick={() => confirmDelete(renewal.id)}
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* ─── Pagination ─── */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-1">
          <span className="text-xs text-muted-foreground">
            عرض {((currentPage - 1) * PAGE_SIZE) + 1}–{Math.min(currentPage * PAGE_SIZE, prioritySorted.length)} من {prioritySorted.length}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              className="text-muted-foreground"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter(p => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 2)
              .reduce<(number | "...")[]>((acc, p, i, arr) => {
                if (i > 0 && p - (arr[i - 1]) > 1) acc.push("...");
                acc.push(p);
                return acc;
              }, [])
              .map((p, i) =>
                p === "..." ? (
                  <span key={`dot-${i}`} className="text-xs text-muted-foreground px-1">...</span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setCurrentPage(p)}
                    className={`min-w-[28px] h-7 rounded-lg text-xs font-semibold transition-colors ${
                      currentPage === p
                        ? "bg-cyan/15 text-cyan border border-cyan/30"
                        : "text-muted-foreground hover:text-foreground hover:bg-white/[0.06]"
                    }`}
                  >
                    {p}
                  </button>
                )
              )}
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              className="text-muted-foreground"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ─── Achievement Summary ─── */}
      {!loading && (
        <div className="cc-card rounded-[14px] p-5 border border-cyan/10 bg-gradient-to-l from-cyan/[0.03] to-transparent">
          {/* Header + period selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-cyan" />
              <h3 className="text-sm font-bold text-foreground">ملخص الإنجازات</h3>
            </div>
            <div className="flex items-center gap-1.5 bg-white/[0.05] rounded-lg p-1 border border-white/[0.06]">
              {([
                { key: "today" as SummaryPeriod, label: "اليوم" },
                { key: "week" as SummaryPeriod, label: "الأسبوع" },
                { key: "month" as SummaryPeriod, label: "الشهر" },
                { key: "quarter" as SummaryPeriod, label: "الربع" },
                { key: "custom" as SummaryPeriod, label: "مخصص" },
              ]).map(p => (
                <button
                  key={p.key}
                  onClick={() => { setSummaryPeriod(p.key); setSummaryFilter(null); }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                    summaryPeriod === p.key
                      ? "bg-cyan text-white shadow-lg"
                      : "text-muted-foreground hover:text-foreground hover:bg-white/[0.10]"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Custom date range */}
          {summaryPeriod === "custom" && (
            <div className="flex items-center gap-3 mb-4 p-3 rounded-lg bg-white/[0.05] border border-white/[0.06]">
              <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
              <div className="flex items-center gap-2 flex-1">
                <input
                  type="date"
                  value={customRange.from}
                  onChange={e => setCustomRange(prev => ({ ...prev, from: e.target.value }))}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-foreground text-xs focus:outline-none focus:border-cyan/50"
                  dir="ltr"
                />
                <span className="text-xs text-muted-foreground">إلى</span>
                <input
                  type="date"
                  value={customRange.to}
                  onChange={e => setCustomRange(prev => ({ ...prev, to: e.target.value }))}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-foreground text-xs focus:outline-none focus:border-cyan/50"
                  dir="ltr"
                />
              </div>
            </div>
          )}

          {/* Achievement cards - clickable to filter table */}
          {summaryFilter && (
            <div className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg bg-cyan/10 border border-cyan/20">
              <span className="text-xs text-cyan font-medium">🔍 عرض: {
                summaryFilter === "completed" ? "التجديدات المكتملة" :
                summaryFilter === "revenue" ? "الإيرادات المحققة" :
                summaryFilter === "contacted" ? "تم التواصل معهم" :
                summaryFilter === "success" ? "نسبة النجاح" :
                "الإيرادات المفقودة"
              } ({filteredRenewals.length} عميل)</span>
              <button
                onClick={() => setSummaryFilter(null)}
                className="mr-auto text-xs text-cyan hover:text-white font-medium px-2 py-1 rounded-md hover:bg-cyan/20 transition-colors"
              >
                ✕ إلغاء الفلتر
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 mb-4">
            <button
              onClick={() => { setSummaryFilter(summaryFilter === "completed" ? null : "completed"); setStatusFilter(null); document.getElementById("renewals-table")?.scrollIntoView({ behavior: "smooth" }); }}
              className={`p-3 rounded-[14px] text-center transition-all cursor-pointer ${
                summaryFilter === "completed" ? "bg-cc-green/20 border-2 border-cc-green/50 ring-2 ring-cc-green/20" : "bg-cc-green/10 border border-cc-green/20 hover:bg-cc-green/15 hover:scale-[1.02]"
              }`}
            >
              <CheckCircle2 className="w-5 h-5 text-cc-green mx-auto mb-1" />
              <p className="text-2xl font-bold text-cc-green">{achievementSummary.completed}</p>
              <p className="text-[12px] text-muted-foreground mt-0.5">تجديد مكتمل</p>
            </button>
            <button
              onClick={() => { setSummaryFilter(summaryFilter === "revenue" ? null : "revenue"); setStatusFilter(null); document.getElementById("renewals-table")?.scrollIntoView({ behavior: "smooth" }); }}
              className={`p-3 rounded-[14px] text-center transition-all cursor-pointer ${
                summaryFilter === "revenue" ? "bg-cyan/20 border-2 border-cyan/50 ring-2 ring-cyan/20" : "bg-cyan/10 border border-cyan/20 hover:bg-cyan/15 hover:scale-[1.02]"
              }`}
            >
              <TrendingUp className="w-5 h-5 text-cyan mx-auto mb-1" />
              <p className="text-2xl font-bold text-cyan">{formatMoneyFull(achievementSummary.completedRevenue)}</p>
              <p className="text-[12px] text-muted-foreground mt-0.5">إيرادات محققة</p>
            </button>
            <button
              onClick={() => { setSummaryFilter(summaryFilter === "contacted" ? null : "contacted"); setStatusFilter(null); document.getElementById("renewals-table")?.scrollIntoView({ behavior: "smooth" }); }}
              className={`p-3 rounded-[14px] text-center transition-all cursor-pointer ${
                summaryFilter === "contacted" ? "bg-cc-purple/20 border-2 border-cc-purple/50 ring-2 ring-cc-purple/20" : "bg-cc-purple/10 border border-cc-purple/20 hover:bg-cc-purple/15 hover:scale-[1.02]"
              }`}
            >
              <Users className="w-5 h-5 text-cc-purple mx-auto mb-1" />
              <p className="text-2xl font-bold text-cc-purple">{achievementSummary.contacted}</p>
              <p className="text-[12px] text-muted-foreground mt-0.5">تم التواصل</p>
            </button>
            <button
              onClick={() => { setSummaryFilter(summaryFilter === "success" ? null : "success"); setStatusFilter(null); document.getElementById("renewals-table")?.scrollIntoView({ behavior: "smooth" }); }}
              className={`p-3 rounded-[14px] text-center transition-all cursor-pointer ${
                summaryFilter === "success" ? "bg-amber/20 border-2 border-amber/50 ring-2 ring-amber/20" : "bg-amber/10 border border-amber/20 hover:bg-amber/15 hover:scale-[1.02]"
              }`}
            >
              <Zap className="w-5 h-5 text-amber mx-auto mb-1" />
              <p className="text-2xl font-bold text-amber">{achievementSummary.successRate}%</p>
              <p className="text-[12px] text-muted-foreground mt-0.5">نسبة النجاح</p>
            </button>
            <button
              onClick={() => { setSummaryFilter(summaryFilter === "lost" ? null : "lost"); setStatusFilter(null); document.getElementById("renewals-table")?.scrollIntoView({ behavior: "smooth" }); }}
              className={`p-3 rounded-[14px] text-center transition-all cursor-pointer col-span-2 md:col-span-1 ${
                summaryFilter === "lost" ? "bg-cc-red/20 border-2 border-cc-red/50 ring-2 ring-cc-red/20" : "bg-cc-red/10 border border-cc-red/20 hover:bg-cc-red/15 hover:scale-[1.02]"
              }`}
            >
              <TrendingDown className="w-5 h-5 text-cc-red mx-auto mb-1" />
              <p className="text-2xl font-bold text-cc-red">{formatMoneyFull(achievementSummary.lostRevenue)}</p>
              <p className="text-[12px] text-muted-foreground mt-0.5">إيرادات مفقودة</p>
            </button>
          </div>

          {/* Progress bar + extra info */}
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex-1 min-w-[200px]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[13px] text-muted-foreground">معدل الإنجاز</span>
                <span className={`text-xs font-bold ${
                  achievementSummary.successRate >= 70 ? "text-cc-green" :
                  achievementSummary.successRate >= 40 ? "text-amber" : "text-cc-red"
                }`}>{achievementSummary.successRate}%</span>
              </div>
              <div className="h-2.5 bg-white/[0.04] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    achievementSummary.successRate >= 70 ? "bg-gradient-to-l from-emerald-400 to-emerald-600" :
                    achievementSummary.successRate >= 40 ? "bg-gradient-to-l from-amber-400 to-amber-600" :
                    "bg-gradient-to-l from-red-400 to-red-600"
                  }`}
                  style={{ width: `${achievementSummary.successRate}%` }}
                />
              </div>
            </div>
            {achievementSummary.avgDealValue > 0 && (
              <div className="text-center px-3 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.06]">
                <p className="text-xs font-bold text-foreground">{formatMoneyFull(achievementSummary.avgDealValue)}</p>
                <p className="text-[12px] text-muted-foreground">متوسط القيمة</p>
              </div>
            )}
            {achievementSummary.topRep && (
              <div className="text-center px-3 py-1.5 rounded-lg bg-amber/10 border border-amber/20">
                <p className="text-xs font-bold text-amber">🏆 {achievementSummary.topRep.name}</p>
                <p className="text-[12px] text-muted-foreground">{achievementSummary.topRep.count} تجديد</p>
              </div>
            )}
          </div>

          {/* Plan/Package breakdown */}
          {achievementSummary.planBreakdown.length > 0 && (
            <div className="mt-4 pt-4 border-t border-white/[0.06]">
              <p className="text-[13px] text-muted-foreground mb-2.5 font-medium">📦 توزيع الباقات المنجزة</p>
              <div className="flex flex-wrap gap-2">
                {achievementSummary.planBreakdown.map(p => (
                  <div key={p.plan} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.06]">
                    <span className="text-xs font-bold text-cc-green">{p.count}</span>
                    <span className="text-xs text-foreground">{p.plan}</span>
                    <span className="text-[12px] text-muted-foreground">({formatMoneyFull(p.revenue)})</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recommendations */}
          {achievementSummary.recommendations.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {achievementSummary.recommendations.map((rec, i) => (
                <div key={i} className="px-3 py-2 rounded-lg bg-amber/[0.06] border border-amber/15 text-xs text-amber">
                  {rec}
                </div>
              ))}
            </div>
          )}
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
            {[...new Set(renewals.map(r => r.assigned_rep).filter(Boolean))].map((name) => (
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

      {/* ─── 4 KPI Cards ─── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
        ) : (
          <>
            <StatCard
              value={analytics.total.toLocaleString()}
              label="إجمالي التجديدات"
              color="cyan"
              icon={<Users className="w-4 h-4 text-cyan" />}
              onClick={() => setStatusFilter(null)}
              active={statusFilter === null}
            />
            <StatCard
              value={analytics.renewed.toLocaleString()}
              label="مكتمل"
              color="green"
              icon={<CheckCircle2 className="w-4 h-4 text-cc-green" />}
              subtext={`${analytics.renewalRate}%`}
              progress={analytics.renewalRate}
              onClick={() => setStatusFilter(statusFilter === "مكتمل" ? null : "مكتمل")}
              active={statusFilter === "مكتمل"}
            />
            <StatCard
              value={analytics.cancelled.toLocaleString()}
              label="ملغي بسبب"
              color="red"
              icon={<XCircle className="w-4 h-4 text-cc-red" />}
              subtext={`${analytics.churnRate}%`}
              onClick={() => setStatusFilter(statusFilter === "ملغي بسبب" ? null : "ملغي بسبب")}
              active={statusFilter === "ملغي بسبب"}
            />
            <StatCard
              value={(analytics.scheduled + analytics.following + analytics.waiting).toLocaleString()}
              label="قيد المتابعة"
              color="amber"
              icon={<Clock className="w-4 h-4 text-amber" />}
              subtext={analytics.total > 0 ? `${Math.round(((analytics.scheduled + analytics.following + analytics.waiting) / analytics.total) * 100)}%` : "0%"}
              onClick={() => setStatusFilter(statusFilter === "pending" ? null : "pending")}
              active={statusFilter === "pending"}
            />
          </>
        )}
      </div>

      {/* ─── Target Tracking ─── */}
      {!loading && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <TargetCard
            label="معدل التجديد"
            actual={analytics.renewalRate}
            target={kpiTargets.renewal_rate}
            unit="%"
            status={renewalStatus}
          />
          <TargetCard
            label="معدل الإلغاء (Churn)"
            actual={analytics.churnRate}
            target={kpiTargets.churn_max}
            unit="%"
            status={churnStatus}
            inverted
          />
          <div className="cc-card rounded-[14px] p-5">
            <div className="flex items-center gap-3 mb-2">
              <TrendingDown className="w-5 h-5 text-cc-red" />
              <p className="text-xs text-muted-foreground">خسارة الإيرادات</p>
            </div>
            <p className="text-2xl font-extrabold text-cc-red">
              {formatMoneyFull(analytics.revenueLoss)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              إجمالي الإيرادات المفقودة من العملاء الذين ألغوا
            </p>
          </div>
        </div>
      )}

      {/* ─── Daily Target Summary ─── */}
      {dailyTargetIds.size > 0 && !loading && (() => {
        const targetRenewals = renewals.filter((r) => dailyTargetIds.has(r.id));
        const completed = targetRenewals.filter((r) => r.status === "مكتمل").length;
        const total = targetRenewals.length;
        const remaining = total - completed;
        const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
        const allDone = remaining === 0 && total > 0;

        const { h: hoursLeft, m: minutesLeft, s: secondsLeft, timeUp } = countdown;

        const motivationMsg = allDone
          ? "ممتاز! أنجزت كل أهداف اليوم 🏆"
          : timeUp ? "انتهى وقت العمل! أكمل ما تبقى"
          : rate >= 80 ? "أنت قريب جداً من الإنجاز! 💪"
          : rate >= 50 ? `باقي ${remaining} فقط، استمر! 🔥`
          : rate > 0 ? "بداية جيدة، واصل التقدم ⚡"
          : `${total} عميل بانتظارك، ابدأ الآن! 🚀`;

        const borderColor = allDone ? "border-cc-green/30" : "border-cyan/20";
        const bgGrad = allDone
          ? "bg-gradient-to-l from-cc-green/[0.06] to-transparent"
          : "bg-gradient-to-l from-cyan/[0.04] to-transparent";

        return (
          <div className={`cc-card rounded-[14px] p-4 border ${borderColor} ${bgGrad} transition-all duration-500`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${allDone ? "bg-cc-green/15" : "bg-cyan/10"}`}>
                  <Target className={`w-4 h-4 ${allDone ? "text-cc-green" : "text-cyan"}`} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">الهدف اليومي</h3>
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
                <button
                  onClick={shareReport}
                  className="flex items-center gap-1 text-[12px] px-2 py-1.5 rounded-lg border border-cc-purple/30 text-cc-purple hover:bg-cc-purple/10 transition-colors"
                  title="مشاركة التقرير"
                >
                  <Share2 className="w-3 h-3" />
                  مشاركة
                </button>
                <button
                  onClick={exportReport}
                  className="flex items-center gap-1 text-[12px] px-2 py-1.5 rounded-lg border border-cyan/30 text-cyan hover:bg-cyan/10 transition-colors"
                  title="تحميل التقرير"
                >
                  <Download className="w-3 h-3" />
                  تصدير
                </button>
                <button
                  onClick={deselectAll}
                  className="text-[12px] text-muted-foreground hover:text-cc-red transition-colors"
                >
                  مسح
                </button>
              </div>
            </div>

            {/* Progress bar with segments */}
            <div className="relative mb-3">
              <div className="h-3 rounded-full bg-muted/40 overflow-hidden flex">
                {targetRenewals.map((r) => (
                  <div
                    key={r.id}
                    className={`h-full transition-all duration-700 ${
                      r.status === "مكتمل" ? "bg-cc-green" : "bg-muted/60"
                    }`}
                    style={{ width: `${100 / total}%` }}
                    title={`${r.customer_name} — ${r.status}`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[12px] text-muted-foreground">{completed} / {total}</span>
                <span className={`text-xs font-extrabold ${
                  allDone ? "text-cc-green" : rate >= 50 ? "text-amber" : "text-cyan"
                }`}>
                  {rate}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <div className="text-center p-2.5 rounded-lg bg-card/50 border border-border/30">
                <p className="text-lg mb-0.5">{allDone ? "🏆" : timeUp ? "⏰" : hoursLeft < 2 ? "😰" : "🎯"}</p>
                <p className="text-xl font-extrabold text-cyan">{total}</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">الهدف</p>
              </div>
              <div className="text-center p-2.5 rounded-lg bg-card/50 border border-border/30">
                <p className="text-lg mb-0.5">{completed > 0 ? "✅" : "⭕"}</p>
                <p className="text-xl font-extrabold text-cc-green">{completed}</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">مكتمل</p>
              </div>
              <div className="text-center p-2.5 rounded-lg bg-card/50 border border-border/30">
                <p className="text-lg mb-0.5">{remaining === 0 ? "🎉" : remaining <= 2 ? "💪" : "⏳"}</p>
                <p className={`text-xl font-extrabold ${remaining > 0 ? "text-amber" : "text-cc-green"}`}>{remaining}</p>
                <p className="text-[12px] text-muted-foreground mt-0.5">متبقي</p>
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
          </div>
        );
      })()}

      {/* ─── Charts Row ─── */}
      {!loading && analytics.total > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Donut chart */}
          <div className="cc-card rounded-[14px] p-5">
            <h3 className="text-sm font-bold text-foreground mb-4">
              توزيع حالات التجديد
            </h3>
            <DonutChart
              segments={donutSegments}
              centerValue={analytics.total.toLocaleString()}
              centerLabel="تجديد"
            />
            <div className="mt-4 space-y-2.5">
              {donutSegments.map((seg, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="text-muted-foreground">{seg.label}</span>
                    </div>
                    <span className="text-foreground font-medium">
                      {seg.value.toLocaleString()} ({analytics.total > 0 ? formatPercent(seg.value / analytics.total * 100) : "0%"})
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${analytics.total > 0 ? (seg.value / analytics.total) * 100 : 0}%`,
                        backgroundColor: seg.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Rejection reasons + Revenue info */}
          <div className="space-y-4">
            {/* Revenue cards */}
            <div className="grid grid-cols-2 gap-4">
              <div className="cc-card rounded-[14px] p-4 text-center">
                <p className="text-2xl font-extrabold text-cc-green">
                  {formatMoneyFull(analytics.totalRevenue)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">إيرادات التجديد</p>
              </div>
              <div className="cc-card rounded-[14px] p-4 text-center">
                <p className="text-2xl font-extrabold text-cc-red">
                  {formatMoneyFull(analytics.revenueLoss)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">خسارة الإلغاء</p>
              </div>
            </div>

            {/* Rejection reasons */}
            <div className="cc-card rounded-[14px] p-5">
              <h3 className="text-sm font-bold text-foreground mb-4">
                أسباب الإلغاء
              </h3>
              {analytics.cancelReasonsArr.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">
                  لا توجد إلغاءات بعد
                </p>
              ) : (
                <div className="space-y-3">
                  {analytics.cancelReasonsArr.map((r, i) => (
                    <div key={i} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-foreground font-medium">{r.reason}</span>
                        <span className="text-muted-foreground">{r.percentage}%</span>
                      </div>
                      <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-cc-red/70 transition-all"
                          style={{ width: `${r.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── 6-Month Trend ─── */}
      {!loading && analytics.total > 0 && (
        <div className="cc-card rounded-[14px] p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-foreground">اتجاه التجديد والإلغاء</h3>
            <p className="text-xs text-muted-foreground mt-1">
              آخر 6 أشهر — نسبة التجديد (أخضر) مقابل نسبة الإلغاء (أحمر)
            </p>
          </div>
          <LineChart data={analytics.monthlyTrend} showArea height={200} />
        </div>
      )}

      {/* ─── Closed Forever Section ─── */}
      {!loading && closedForeverRenewals.length > 0 && (
        <div className="cc-card rounded-xl overflow-hidden">
          <button
            onClick={() => setShowClosed(!showClosed)}
            className="w-full flex items-center justify-between p-4 hover:bg-white/[0.02] transition-colors"
          >
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-bold text-muted-foreground">التجديدات المغلقة نهائياً</span>
              <span className="text-[12px] px-2 py-0.5 rounded-full bg-muted/30 text-muted-foreground font-medium">
                {closedForeverRenewals.length}
              </span>
            </div>
            {showClosed ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
          {showClosed && (
            <div className="border-t border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>العميل</TableHead>
                    <TableHead>الجوال</TableHead>
                    <TableHead>الخطة</TableHead>
                    <TableHead>السعر</TableHead>
                    <TableHead>موعد التجديد</TableHead>
                    <TableHead>سبب الإغلاق</TableHead>
                    <TableHead>المسؤول</TableHead>
                    <TableHead className="text-center">إجراءات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {closedForeverRenewals.map((renewal) => {
                    const badge = STATUS_BADGE[renewal.status] || STATUS_BADGE["مجدول"];
                    return (
                      <TableRow key={renewal.id} className="opacity-70 hover:opacity-100 transition-opacity">
                        <TableCell className="font-medium text-foreground">
                          <button
                            onClick={() => { setProfileQuery(renewal.customer_phone || renewal.customer_name); setProfileOpen(true); }}
                            className="hover:text-primary hover:underline transition-colors text-right"
                          >
                            {renewal.customer_name}
                          </button>
                        </TableCell>
                        <TableCell className="text-muted-foreground text-xs font-mono" dir="ltr">
                          {renewal.customer_phone ? formatPhone(renewal.customer_phone) : "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-xs">{renewal.plan_name}</TableCell>
                        <TableCell className="font-bold text-cc-red text-xs">{formatMoneyFull(renewal.plan_price)}</TableCell>
                        <TableCell className="text-muted-foreground text-xs">{formatDate(renewal.renewal_date)}</TableCell>
                        <TableCell>
                          <span className="inline-block px-2.5 py-1 rounded-full text-[12px] font-medium bg-red-dim text-cc-red">
                            {renewal.cancel_reason || "ملغي"}
                          </span>
                        </TableCell>
                        <TableCell className="text-muted-foreground text-xs">{renewal.assigned_rep || "—"}</TableCell>
                        <TableCell>
                          <div className="flex items-center justify-center gap-1">
                            <WatchlistPinButton entityType="renewal" entityId={renewal.id} entityName={renewal.customer_name} section="/renewals" />
                            <FollowUpLogButton entityType="renewal" entityId={renewal.id} entityName={renewal.customer_name} />
                            <Button variant="ghost" size="icon-xs" onClick={() => openEditModal(renewal)} title="تعديل">
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button variant="destructive" size="icon-xs" onClick={() => confirmDelete(renewal.id)} title="حذف">
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* ─── Add / Edit Renewal Modal ─── */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "تعديل تجديد" : "إضافة تجديد جديد"}</DialogTitle>
            <DialogDescription>
              {editingId ? "قم بتحديث بيانات التجديد" : "أدخل بيانات تجديد الاشتراك"}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            {/* Customer name */}
            <div className="grid gap-1.5">
              <Label htmlFor="customer_name">اسم العميل</Label>
              <Input
                id="customer_name"
                value={form.customer_name}
                onChange={(e) => { setForm({ ...form, customer_name: e.target.value }); if (nameError) setNameError(null); }}
                placeholder="اسم المحل (حروف — مو رقم الجوال)"
                className={nameError ? "border-red-500" : ""}
              />
              {nameError && <p className="text-[11px] text-red-400">{nameError}</p>}
            </div>

            {/* Phone + Plan name */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="customer_phone">رقم الجوال</Label>
                <Input
                  id="customer_phone"
                  value={form.customer_phone}
                  onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
                  onBlur={(e) => { const p = normalizePhone(e.target.value); if (p !== form.customer_phone) setForm((f) => ({ ...f, customer_phone: p })); }}
                  placeholder="05xxxxxxxx"
                  dir="ltr"
                  className={`text-right ${phoneDupCount > 0 ? "border-amber-500" : ""}`}
                />
                {phoneDupCount > 0 && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
                    <p className="font-bold">هذا الرقم مسجل مسبقاً ({phoneDupCount})</p>
                    <ul className="mt-1 space-y-0.5">
                      {phoneDupes.renewals.slice(0, 3).map((r) => (
                        <li key={r.id} className="truncate">• تجديد {r.client_code || ""} {r.customer_name} — {r.status}{r.assigned_rep ? ` · ${r.assigned_rep}` : ""}</li>
                      ))}
                      {phoneDupes.deals.slice(0, 3).map((d) => (
                        <li key={d.id} className="truncate">• صفقة {d.client_code || ""} {d.client_name} — {d.stage}{d.assigned_rep_name ? ` · ${d.assigned_rep_name}` : ""}</li>
                      ))}
                    </ul>
                    {dupAck && <p className="mt-1 font-bold">اضغط «حفظ رغم التكرار» للتأكيد، أو عدّل السجل الموجود بدل إضافة جديد.</p>}
                  </div>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label>اسم الخطة</Label>
                <Select value={form.plan_name} onValueChange={(v) => v && setForm({ ...form, plan_name: v })}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="اختر الخطة" />
                  </SelectTrigger>
                  <SelectContent>
                    {PLANS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Price + Rep */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="plan_price">سعر الخطة (ر.س)</Label>
                <Input
                  id="plan_price"
                  type="number"
                  value={form.plan_price || ""}
                  onChange={(e) =>
                    setForm({ ...form, plan_price: Number(e.target.value) || 0 })
                  }
                  placeholder="0"
                  dir="ltr"
                  className="text-right"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>المسؤول</Label>
                {isAdmin ? (
                  <Select value={form.assigned_rep} onValueChange={(v) => v && setForm({ ...form, assigned_rep: v })}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="اختر المسؤول" />
                    </SelectTrigger>
                    <SelectContent>
                      {employees.filter((e) => e.status === "نشط" || e.status === "متاح").map((e) => (
                        <SelectItem key={e.id} value={e.name}>{e.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="px-3 py-2 rounded-lg border border-border bg-muted/30 text-sm text-foreground">
                    {form.assigned_rep || "—"}
                  </div>
                )}
              </div>
            </div>

            {/* Renewal date */}
            <div className="grid gap-1.5">
              <Label htmlFor="renewal_date">موعد التجديد</Label>
              <Input
                id="renewal_date"
                type="date"
                value={form.renewal_date}
                onChange={(e) => setForm({ ...form, renewal_date: e.target.value })}
                dir="ltr"
                className="text-right"
              />
            </div>

            {/* Payment date */}
            <div className="grid gap-1.5">
              <Label htmlFor="payment_date">تاريخ الدفع</Label>
              <Input
                id="payment_date"
                type="date"
                value={form.payment_date}
                onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
                dir="ltr"
                className="text-right"
              />
            </div>

            {/* Status */}
            <div className="grid gap-1.5">
              <Label>الحالة</Label>
              <div className="flex flex-wrap gap-2">
                {RENEWAL_STATUSES.map((st) => (
                  <label
                    key={st}
                    className={`flex items-center gap-1.5 cursor-pointer rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                      form.status === st
                        ? "border-cyan bg-cyan-dim text-cyan"
                        : "border-border text-muted-foreground hover:border-muted-foreground"
                    }`}
                  >
                    <input
                      type="radio"
                      name="status"
                      value={st}
                      checked={form.status === st}
                      onChange={(e) => setForm({ ...form, status: e.target.value })}
                      className="sr-only"
                    />
                    {st}
                  </label>
                ))}
              </div>
            </div>

            {/* Cancel reason - only when status is ملغي */}
            {form.status === "ملغي بسبب" && (
              <div className="grid gap-1.5">
                <Label>سبب الإلغاء{rulesApply(editingId ? renewals.find((r) => r.id === editingId)?.created_at : null) && <span className="text-red-400"> *</span>}</Label>
                <Select
                  value={form.cancel_reason}
                  onValueChange={(val) => { if (val) { setForm({ ...form, cancel_reason: val }); setCancelError(null); } }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="اختر سبب الإلغاء" />
                  </SelectTrigger>
                  <SelectContent>
                    {RENEWAL_CANCEL_REASONS.map((reason) => (
                      <SelectItem key={reason} value={reason}>
                        {reason}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {form.cancel_reason === OTHER_REASON && (
                  <Textarea
                    value={form.cancel_note}
                    onChange={(e) => { setForm({ ...form, cancel_note: e.target.value }); setCancelError(null); }}
                    placeholder="اكتب سبب الإلغاء بالتفصيل (إجباري مع «أخرى»)"
                    rows={2}
                  />
                )}
                {cancelError && <p className="text-xs text-red-400">{cancelError}</p>}
              </div>
            )}

            {/* Notes */}
            <div className="grid gap-1.5">
              <Label htmlFor="notes">ملاحظات</Label>
              <Textarea
                id="notes"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="ملاحظات إضافية (اختياري)"
                rows={2}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              إلغاء
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "جاري الحفظ..." : phoneDupCount > 0 && dupAck ? "حفظ رغم التكرار" : editingId ? "حفظ التعديلات" : "إضافة التجديد"}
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
              هل أنت متأكد من حذف هذا التجديد؟ لا يمكن التراجع عن هذا الإجراء.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              إلغاء
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              حذف التجديد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Task Modal */}
      {assignRenewal && (
        <AssignTaskModal
          open={!!assignRenewal}
          onClose={() => setAssignRenewal(null)}
          clientName={assignRenewal.customer_name}
          clientPhone={assignRenewal.customer_phone}
          entityType="renewal"
          entityId={assignRenewal.id}
          defaultTaskType="renewal"
          defaultTitle={`متابعة تجديد ${assignRenewal.customer_name} — ${assignRenewal.plan_name}`}
        />
      )}
      {/* ─── Renewal Alerts Banner ─── */}
      {!loading && (() => {
        const now = new Date();
        now.setHours(0, 0, 0, 0);
        const activeStatuses = new Set(["مجدول", "مجدول تجديد", "جاري المتابعة", "انتظار الدفع", "مؤجل مؤقتاً", "تواصل وقت آخر", "متردد"]);
        const activeRenewals = (repFilter ? renewals.filter(r => r.assigned_rep === repFilter) : renewals)
          .filter(r => activeStatuses.has(r.status));

        const overdue = activeRenewals
          .filter(r => getDaysRemaining(r.renewal_date) < 0)
          .sort((a, b) => getDaysRemaining(a.renewal_date) - getDaysRemaining(b.renewal_date));

        const urgent = activeRenewals
          .filter(r => { const d = getDaysRemaining(r.renewal_date); return d >= 0 && d <= 7; })
          .sort((a, b) => getDaysRemaining(a.renewal_date) - getDaysRemaining(b.renewal_date));

        const stale = activeRenewals
          .filter(r => {
            const daysSinceUpdate = Math.floor((Date.now() - new Date(r.updated_at).getTime()) / 86400000);
            return daysSinceUpdate >= 5 && getDaysRemaining(r.renewal_date) > 7;
          })
          .sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime());

        const totalAlerts = overdue.length + urgent.length + stale.length;
        if (totalAlerts === 0) return null;

        const alerts = [
          ...overdue.map(r => ({ renewal: r, type: "overdue" as const, days: getDaysRemaining(r.renewal_date) })),
          ...urgent.map(r => ({ renewal: r, type: "urgent" as const, days: getDaysRemaining(r.renewal_date) })),
          ...stale.map(r => ({ renewal: r, type: "stale" as const, days: Math.floor((Date.now() - new Date(r.updated_at).getTime()) / 86400000) })),
        ];

        return (
          <div className="cc-card rounded-[14px] border border-cc-red/20 bg-gradient-to-l from-cc-red/[0.04] via-amber/[0.03] to-transparent overflow-hidden">
            <div className="p-4 flex items-center justify-between border-b border-border/30">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-cc-red/10 flex items-center justify-center relative">
                  <Bell className="w-4 h-4 text-cc-red" />
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-cc-red text-white text-[11px] font-bold flex items-center justify-center">
                    {totalAlerts}
                  </span>
                </div>
                <div className="text-right">
                  <h3 className="text-sm font-bold text-foreground">تنبيهات التجديدات</h3>
                  <p className="text-[12px] text-muted-foreground">
                    {overdue.length > 0 && <span className="text-cc-red font-semibold">{overdue.length} متأخر</span>}
                    {overdue.length > 0 && urgent.length > 0 && " · "}
                    {urgent.length > 0 && <span className="text-amber font-semibold">{urgent.length} خلال أسبوع</span>}
                    {(overdue.length > 0 || urgent.length > 0) && stale.length > 0 && " · "}
                    {stale.length > 0 && <span className="text-cc-blue font-semibold">{stale.length} بدون متابعة</span>}
                  </p>
                </div>
              </div>
            </div>
            <div className="divide-y divide-border/20 max-h-[280px] overflow-y-auto">
              {alerts.slice(0, 12).map((alert) => (
                <div key={alert.renewal.id} className="px-4 py-2.5 flex items-center gap-3 hover:bg-muted/30 transition-colors">
                  <div className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center border ${
                    alert.type === "overdue" ? "bg-cc-red/10 border-cc-red/30" :
                    alert.type === "urgent" ? "bg-amber/10 border-amber/30" :
                    "bg-cc-blue/10 border-cc-blue/30"
                  }`}>
                    {alert.type === "overdue" ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-cc-red" />
                    ) : alert.type === "urgent" ? (
                      <Clock className="w-3.5 h-3.5 text-amber" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-cc-blue" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">
                      {alert.type === "overdue"
                        ? `🚨 ${alert.renewal.customer_name} — متأخر ${Math.abs(alert.days)} يوم!`
                        : alert.type === "urgent"
                        ? `⏰ ${alert.renewal.customer_name} — يجدد خلال ${alert.days} ${alert.days === 0 ? "(اليوم!)" : "يوم"}`
                        : `📋 ${alert.renewal.customer_name} — بدون متابعة منذ ${alert.days} يوم`}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={`text-[12px] px-1.5 py-0.5 rounded-full border font-semibold ${
                        alert.type === "overdue" ? "bg-cc-red/10 border-cc-red/30 text-cc-red" :
                        alert.type === "urgent" ? "bg-amber/10 border-amber/30 text-amber" :
                        "bg-cc-blue/10 border-cc-blue/30 text-cc-blue"
                      }`}>
                        {alert.type === "overdue" ? "متأخر" : alert.type === "urgent" ? "عاجل" : "راكد"}
                      </span>
                      <span className="text-[12px] text-muted-foreground">{alert.renewal.plan_name} · {formatMoneyFull(alert.renewal.plan_price)}</span>
                      {alert.renewal.assigned_rep && (
                        <span className="text-[12px] text-muted-foreground">• {alert.renewal.assigned_rep}</span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => openEditModal(alert.renewal)}
                    className="text-[12px] px-2.5 py-1.5 rounded-lg bg-cyan/10 text-cyan border border-cyan/30 hover:bg-cyan/20 transition-colors font-medium shrink-0"
                  >
                    متابعة
                  </button>
                </div>
              ))}
            </div>
            {totalAlerts > 12 && (
              <div className="px-4 py-2 text-center border-t border-border/30">
                <span className="text-[12px] text-muted-foreground">و {totalAlerts - 12} تنبيه آخر...</span>
              </div>
            )}
          </div>
        );
      })()}

      <ClientProfilePanel
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        initialQuery={profileQuery}
        highlightNoteId={profileNoteId}
      />
    </div>
  );
}

/* ─── Target KPI Card ─── */
function TargetCard({
  label,
  actual,
  target,
  unit,
  status,
  inverted = false,
  formatValue,
}: {
  label: string;
  actual: number;
  target: number;
  unit: string;
  status: "excellent" | "improving" | "behind";
  inverted?: boolean;
  formatValue?: (v: number) => string;
}) {
  const styles = KPI_STATUS_STYLES[status];
  const display = formatValue ? formatValue(actual) : `${actual}${unit}`;
  const targetDisplay = formatValue ? formatValue(target) : `${inverted ? "<" : ""}${target}${unit}`;

  return (
    <div className={`cc-card rounded-[14px] p-5 ${styles.bg}`}>
      <p className="text-xs text-muted-foreground mb-2">{label}</p>
      <div className="flex items-center gap-2">
        <span className={`w-2 h-2 rounded-full ${styles.dot}`} />
        <span className={`text-2xl font-extrabold ${styles.text}`}>{display}</span>
      </div>
      <p className="text-xs text-muted-foreground mt-2">
        الهدف: <span className="text-foreground font-medium">{targetDisplay}</span>
        {" · "}
        <span className={styles.text}>{styles.label}</span>
      </p>
    </div>
  );
}

/* ─── Loading Skeleton ─── */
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
