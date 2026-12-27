"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  TrendingUp,
  RefreshCw,
  Zap,
  Heart,
  Headphones,
  Code,
  Handshake,
  Users,
  Banknote,
  X,
  Shield,
  LogOut,
  ChevronDown,
  ChevronLeft,
  Upload,
  ClipboardList,
  BookOpen,
  BookMarked,
  Megaphone,
  Inbox,
  Target,
  Gift,
  ListTodo,
  UserCheck,
  Palette,
  Package,
  GraduationCap,
  History,
  Flame,
  BrainCircuit,
  Radar,
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  FlaskConical,
  Briefcase,
  BarChart2,
  ClipboardCheck,
  MessageCircle,
  Map,
  PhoneCall,
  CalendarCheck,
  Share2,
  Ticket,
  CalendarDays,
  Trophy,
  Lightbulb,
  Siren,
  Sun,
  BellRing,
  AtSign,
  Presentation,
  Flower2,
  PenTool,
  Link2,
  HeartPulse,
  Bot,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { isSupportSalesMerged } from "@/lib/sales-merge";
import { countPendingDeals, countUrgentFollowupDeals, fetchMentionNotifications, URGENT_ADMIN_DAYS } from "@/lib/supabase/db";
import { isMentionsManager, MENTIONS_UPDATED_EVENT } from "@/components/mentions/mention-alert-banner";
import { useWorkClock } from "@/components/work/work-clock";
import { fmtDuration } from "@/lib/work-hours";
import { useHuddleManagers } from "@/lib/huddle-managers";
import { hasQSales } from "@/lib/sales-types";

export const NAV_ITEMS = [
  // هام جداً — ظاهرة لكل الموظفين دائماً (بدون صلاحية) عشان ما تضيع متابعة انتظار الدفع / التجريبي / التجهيز
  { label: "يومي", href: "/my-day", slug: "my-day", icon: Sun, color: "amber", group: "عام", alwaysVisible: true },
  // شخصي للمالك فقط (السوبر أدمن) — محمي بـ RLS is_owner()
  { label: "صحتي وانضباطي", href: "/health-discipline", slug: "health-discipline", icon: HeartPulse, color: "rose", group: "عام", superOnly: true },
  { label: "هام جداً للمتابعة اليومية", href: "/urgent-followup", slug: "urgent-followup", icon: Siren, color: "red", group: "عام", alwaysVisible: true, urgent: true },
  { label: "المتابعة اليومية", href: "/daily-huddle", slug: "daily-huddle", icon: CalendarCheck, color: "violet", group: "عام" },
  // للمدير: تقارير «مهام اليوم» + الأهداف والإعدادات
  { label: "مركز مهام اليوم", href: "/daily-tasks", slug: "daily-tasks", icon: ClipboardList, color: "cyan", group: "عام", dailyManager: true },
  // للمدير فقط — بدل بانر المنشنات أعلى الصفحة
  { label: "منشناتي", href: "/mentions", slug: "mentions", icon: AtSign, color: "amber", group: "عام", managerOnly: true },
  { label: "نظرة عامة", href: "/dashboard", slug: "dashboard", icon: LayoutDashboard, color: "cyan", group: "عام" },
  { label: "غرفة العمليات", href: "/operations", slug: "operations", icon: BrainCircuit, color: "violet", group: "عام" },
  // مخفية — استُبدلت بـ«بوصلة اليوم» في السكرتير التنفيذي (نظام موجّه للنتائج)
  // { label: "انضباط الإغلاق", href: "/discipline", slug: "discipline", icon: ShieldAlert, color: "amber", group: "عام" },
  { label: "سجل الأكاديمية", href: "/recent-updates", slug: "recent-updates", icon: History, color: "cyan", group: "عام" },
  { label: "مشرف AI", href: "/ai-supervisor", slug: "ai-supervisor", icon: ShieldCheck, color: "cyan", group: "الإدارة التنفيذية" },
  { label: "تذكيرات الفريق", href: "/team-reminders", slug: "team-reminders", icon: BellRing, color: "violet", group: "الإدارة التنفيذية" },
  { label: "نحجز هب", href: "/requests", slug: "requests", icon: Inbox, color: "violet", group: "الإدارة التنفيذية" },
  { label: "السكرتير التنفيذي", href: "/secretary", slug: "secretary", icon: BrainCircuit, color: "violet", group: "الإدارة التنفيذية" },
  { label: "معالجة التحديات", href: "/challenges", slug: "challenges", icon: ShieldAlert, color: "red", group: "الإدارة التنفيذية" },
  // مخفية مؤقتاً — مدمجة في غرفة العمليات
  // { label: "لوحة المدير", href: "/manager", slug: "manager", icon: Briefcase, color: "violet", group: "عام" },
  // { label: "الاجتماع الأسبوعي", href: "/weekly", slug: "weekly", icon: ClipboardList, color: "violet", group: "المتابعة" },
  { label: "المبيعات", href: "/sales", slug: "sales", icon: TrendingUp, color: "emerald", group: "المبيعات والدعم" },
  { label: "تدريب المبيعات", href: "/sales-playbook", slug: "sales-playbook", icon: BookMarked, color: "emerald", group: "المبيعات والدعم" },
  { label: "خريطة رحلة الطلب", href: "/sales-training", slug: "sales-training", icon: Map, color: "violet", group: "المبيعات والدعم" },
  { label: "مسار الاتصال", href: "/contact-flow", slug: "contact-flow", icon: PhoneCall, color: "violet", group: "المبيعات والدعم" },
  { label: "خريطة منصة نحجز", href: "/nahjez-map", slug: "nahjez-map", icon: CalendarCheck, color: "teal", group: "المبيعات والدعم" },
  { label: "دليل العرض للموظفين — المنيو", href: "/offer/menu-staff", slug: "offer-menu-staff", icon: BookOpen, color: "violet", group: "المبيعات والدعم", external: true },
  { label: "عرض للعميل — المنيو", href: "/offer/menu", slug: "offer-menu", icon: Share2, color: "violet", group: "المبيعات والدعم", external: true },
  { label: "عرض للعميل — نحجز", href: "/offer/nahjez", slug: "offer-nahjez", icon: Share2, color: "teal", group: "المبيعات والدعم", external: true },
  { label: "خطة اجتماع العميل", href: "/offer/meeting", slug: "offer-meeting", icon: Presentation, color: "violet", group: "المبيعات والدعم", external: true },
  { label: "دليل الموظف — اجتماع العميل", href: "/offer/meeting-staff", slug: "offer-meeting-staff", icon: BookOpen, color: "violet", group: "المبيعات والدعم", external: true },
  // الكل يشوفه: الموظف تظهر له روابطه وتذاكره فقط (قائمة الطلبات)
  { label: "مبيعات AI", href: "/ai-sales", slug: "ai-sales", icon: Bot, color: "violet", group: "المبيعات والدعم", alwaysVisible: true },
  { label: "اجتماعات العملاء", href: "/meeting-plans", slug: "meeting-plans", icon: Presentation, color: "violet", group: "المبيعات والدعم", alwaysVisible: true },
  { label: "الخطة التسويقية للصالونات", href: "/offer/salon-growth", slug: "offer-salon-growth", icon: Flower2, color: "rose", group: "المبيعات والدعم", external: true },
  { label: "الخطة المبسطة للصالونات", href: "/offer/salon-simple", slug: "offer-salon-simple", icon: Zap, color: "rose", group: "المبيعات والدعم", external: true },
  { label: "إدارة مستشاري الصالونات", href: "/salon-room", slug: "salon-room", icon: Briefcase, color: "rose", group: "المبيعات والدعم", external: true },
  // مرجع لكل الفريق: تفاصيل بوابات الدفع وشركات التوصيل (التعديل للمدراء)
  { label: "الشركات المرتبطة", href: "/integrations", slug: "integrations", icon: Link2, color: "violet", group: "المبيعات والدعم", alwaysVisible: true },
  { label: "مبيعات الدعم", href: "/support-sales", slug: "support-sales", icon: TrendingUp, color: "orange", group: "المبيعات والدعم" },
  { label: "مبيعات Q", href: "/q-sales", slug: "q-sales", icon: TrendingUp, color: "violet", group: "المبيعات والدعم" },
  { label: "الدعم", href: "/support", slug: "support", icon: Headphones, color: "orange", group: "المبيعات والدعم" },
  // Hidden: merged into "مهامي" — { label: "دليل المبيعات", href: "/sales-guide", slug: "sales-guide", icon: BookOpen, color: "amber" },
  { label: "التجديدات", href: "/renewals", slug: "renewals", icon: RefreshCw, color: "sky", group: "المتابعة" },
  { label: "تحسين التجديدات", href: "/renewal-boost", slug: "renewal-boost", icon: Zap, color: "amber", group: "المتابعة" },
  { label: "معمل الاستعادة", href: "/recovery-lab", slug: "recovery-lab", icon: FlaskConical, color: "violet", group: "المتابعة" },
  { label: "رضا العملاء", href: "/satisfaction", slug: "satisfaction", icon: Heart, color: "rose", group: "العملاء" },
  { label: "قائمة الاستهداف", href: "/targeting", slug: "targeting", icon: Target, color: "fuchsia", group: "العملاء" },
  { label: "بوكس الهدايا", href: "/gifts", slug: "gifts", icon: Gift, color: "amber", group: "العملاء" },
  // للسوبر أدمن: مراجعة واعتماد متابعات التذاكر الساكتة (٤٨ ساعة بدون تحديث)
  { label: "الطلبات والتطويرات", href: "/work-tickets", slug: "work-tickets", icon: Ticket, color: "amber", group: "المهام" },
  { label: "الاجتماعات", href: "/meetings", slug: "meetings", icon: CalendarDays, color: "indigo", group: "المهام" },
  { label: "أفكار", href: "/ideas", slug: "ideas-board", icon: Lightbulb, color: "amber", group: "المهام" },
  // مساحة شخصية للسوبر أدمن — مستقلة عن مهام MENU (خلال الدوام تطلع مثبّتة أعلى القائمة)
  { label: "العمل الوظيفي", href: "/work", slug: "work", icon: Briefcase, color: "emerald", group: "المهام", superOnly: true },
  // مساحة شخصية للسوبر أدمن: قائمة مهام جانبية تُسحب لمنطقة التركيز
  { label: "مكتب الإنجاز", href: "/focus-desk", slug: "focus-desk", icon: Target, color: "orange", group: "المهام", superOnly: true },
  { label: "الإنجازات", href: "/achievements", slug: "achievements", icon: Trophy, color: "amber", group: "المهام" },
  { label: "إدارة المهام", href: "/tasks", slug: "tasks", icon: ListTodo, color: "indigo", group: "المهام" },
  { label: "مهامي", href: "/my-tasks", slug: "my-tasks", icon: UserCheck, color: "cyan", group: "المهام" },
  // انتقلت إلى تبويب «التحديات والطلبات والتطويرات» في المتابعة اليومية
  // { label: "تحدياتي", href: "/my-challenges", slug: "my-challenges", icon: ShieldQuestion, color: "violet", group: "المهام" },
  { label: "التطويرات", href: "/development", slug: "development", icon: Code, color: "indigo", group: "الفريق والتطوير" },
  { label: "الشراكات", href: "/partnerships", slug: "partnerships", icon: Handshake, color: "teal", group: "الفريق والتطوير" },
  { label: "المسوقين", href: "/marketers", slug: "marketers", icon: Megaphone, color: "pink", group: "الفريق والتطوير" },
  { label: "الفريق", href: "/team", slug: "team", icon: Users, color: "blue", group: "الفريق والتطوير" },
  { label: "أكاديمية التعلم", href: "/learning-academy", slug: "learning-academy", icon: GraduationCap, color: "emerald", group: "الفريق والتطوير" },
  { label: "تقرير الأداء", href: "/registration-gaps", slug: "registration-gaps", icon: BarChart2, color: "rose", group: "تقرير الأداء" },
  { label: "الباقات", href: "/packages", slug: "packages", icon: Package, color: "violet", group: "النظام" },
  { label: "الأكاديمية", href: "/academy", slug: "academy", icon: GraduationCap, color: "amber", group: "النظام" },
  // للسوبر أدمن فقط (مصروفات + تأكيدات المبيعات)
  { label: "المالية", href: "/finance", slug: "finance", icon: Banknote, color: "lime", group: "النظام", superOnly: true },
  { label: "عائد الحملات", href: "/campaign-roi", slug: "campaign-roi", icon: TrendingUp, color: "emerald", group: "النظام", superOnly: true },
  { label: "رفع الملفات", href: "/upload", slug: "upload", icon: Upload, color: "slate", group: "النظام" },
  { label: "الحوكمة", href: "/governance", slug: "governance", icon: ShieldCheck, color: "indigo", group: "النظام" },
  { label: "إدارة المستخدمين", href: "/users", slug: "users", icon: Shield, color: "red", group: "النظام" },
  { label: "مراقبة المنافسين", href: "/competitors", slug: "competitors", icon: Radar, color: "rose", group: "النظام" },
  { label: "Maestro", href: "/maestro", slug: "maestro", icon: Flame, color: "amber", group: "النظام" },
  { label: "المظهر", href: "/appearance", slug: "appearance", icon: Palette, color: "violet", group: "النظام" },
  { label: "الخطط التسويقية", href: "/marketing-plans", slug: "marketing-plans", icon: Megaphone, color: "violet", group: "المبيعات والدعم" },
  { label: "صفحة المصمم", href: "/designer", slug: "designer", icon: PenTool, color: "violet", group: "المبيعات والدعم" },
  { label: "مكتب المحتوى", href: "/content-desk", slug: "content-desk", icon: CalendarDays, color: "pink", group: "المبيعات والدعم" },
  { label: "تحليلات الزيارات", href: "/analytics", slug: "analytics", icon: BarChart2, color: "cyan", group: "النظام" },
  { label: "واتساب", href: "/whatsapp", slug: "whatsapp", icon: MessageCircle, color: "emerald", group: "النظام" },
];

const NAV_GROUPS = ["عام", "الإدارة التنفيذية", "المبيعات والدعم", "المتابعة", "العملاء", "المهام", "الفريق والتطوير", "تقرير الأداء", "النظام"];

const COLOR_MAP: Record<string, { bg: string; text: string; ring: string; gradFrom: string; border: string; shadow: string; bar: string }> = {
  cyan:    { bg: "bg-cyan-500/15",    text: "text-cyan-400",    ring: "ring-cyan-500/20",    gradFrom: "from-cyan-500/[0.12]",    border: "border-cyan-500/[0.15]",    shadow: "shadow-[0_0_20px_rgba(0,212,255,0.08)]",   bar: "from-cyan-400 via-cyan-400 to-cyan-600" },
  emerald: { bg: "bg-emerald-500/15", text: "text-emerald-400", ring: "ring-emerald-500/20", gradFrom: "from-emerald-500/[0.12]", border: "border-emerald-500/[0.15]", shadow: "shadow-[0_0_20px_rgba(16,185,129,0.08)]",  bar: "from-emerald-400 via-emerald-400 to-emerald-600" },
  amber:   { bg: "bg-amber-500/15",   text: "text-amber-400",   ring: "ring-amber-500/20",   gradFrom: "from-amber-500/[0.12]",   border: "border-amber-500/[0.15]",   shadow: "shadow-[0_0_20px_rgba(245,158,11,0.08)]",  bar: "from-amber-400 via-amber-400 to-amber-600" },
  violet:  { bg: "bg-violet-500/15",  text: "text-violet-400",  ring: "ring-violet-500/20",  gradFrom: "from-violet-500/[0.12]",  border: "border-violet-500/[0.15]",  shadow: "shadow-[0_0_20px_rgba(139,92,246,0.08)]",  bar: "from-violet-400 via-violet-400 to-violet-600" },
  sky:     { bg: "bg-sky-500/15",     text: "text-sky-400",     ring: "ring-sky-500/20",     gradFrom: "from-sky-500/[0.12]",     border: "border-sky-500/[0.15]",     shadow: "shadow-[0_0_20px_rgba(14,165,233,0.08)]",  bar: "from-sky-400 via-sky-400 to-sky-600" },
  rose:    { bg: "bg-rose-500/15",    text: "text-rose-400",    ring: "ring-rose-500/20",    gradFrom: "from-rose-500/[0.12]",    border: "border-rose-500/[0.15]",    shadow: "shadow-[0_0_20px_rgba(244,63,94,0.08)]",   bar: "from-rose-400 via-rose-400 to-rose-600" },
  orange:  { bg: "bg-orange-500/15",  text: "text-orange-400",  ring: "ring-orange-500/20",  gradFrom: "from-orange-500/[0.12]",  border: "border-orange-500/[0.15]",  shadow: "shadow-[0_0_20px_rgba(249,115,22,0.08)]",  bar: "from-orange-400 via-orange-400 to-orange-600" },
  indigo:  { bg: "bg-indigo-500/15",  text: "text-indigo-400",  ring: "ring-indigo-500/20",  gradFrom: "from-indigo-500/[0.12]",  border: "border-indigo-500/[0.15]",  shadow: "shadow-[0_0_20px_rgba(99,102,241,0.08)]",  bar: "from-indigo-400 via-indigo-400 to-indigo-600" },
  teal:    { bg: "bg-teal-500/15",    text: "text-teal-400",    ring: "ring-teal-500/20",    gradFrom: "from-teal-500/[0.12]",    border: "border-teal-500/[0.15]",    shadow: "shadow-[0_0_20px_rgba(20,184,166,0.08)]",  bar: "from-teal-400 via-teal-400 to-teal-600" },
  pink:    { bg: "bg-pink-500/15",    text: "text-pink-400",    ring: "ring-pink-500/20",    gradFrom: "from-pink-500/[0.12]",    border: "border-pink-500/[0.15]",    shadow: "shadow-[0_0_20px_rgba(236,72,153,0.08)]",  bar: "from-pink-400 via-pink-400 to-pink-600" },
  blue:    { bg: "bg-blue-500/15",    text: "text-blue-400",    ring: "ring-blue-500/20",    gradFrom: "from-blue-500/[0.12]",    border: "border-blue-500/[0.15]",    shadow: "shadow-[0_0_20px_rgba(59,130,246,0.08)]",  bar: "from-blue-400 via-blue-400 to-blue-600" },
  fuchsia: { bg: "bg-fuchsia-500/15", text: "text-fuchsia-400", ring: "ring-fuchsia-500/20", gradFrom: "from-fuchsia-500/[0.12]", border: "border-fuchsia-500/[0.15]", shadow: "shadow-[0_0_20px_rgba(217,70,239,0.08)]", bar: "from-fuchsia-400 via-fuchsia-400 to-fuchsia-600" },
  lime:    { bg: "bg-lime-500/15",    text: "text-lime-400",    ring: "ring-lime-500/20",    gradFrom: "from-lime-500/[0.12]",    border: "border-lime-500/[0.15]",    shadow: "shadow-[0_0_20px_rgba(132,204,22,0.08)]",  bar: "from-lime-400 via-lime-400 to-lime-600" },
  slate:   { bg: "bg-slate-500/15",   text: "text-slate-400",   ring: "ring-slate-500/20",   gradFrom: "from-slate-500/[0.12]",   border: "border-slate-500/[0.15]",   shadow: "shadow-[0_0_20px_rgba(100,116,139,0.08)]", bar: "from-slate-400 via-slate-400 to-slate-600" },
  red:     { bg: "bg-red-500/15",     text: "text-red-400",     ring: "ring-red-500/20",     gradFrom: "from-red-500/[0.12]",     border: "border-red-500/[0.15]",     shadow: "shadow-[0_0_20px_rgba(239,68,68,0.08)]",   bar: "from-red-400 via-red-400 to-red-600" },
};

interface SidebarProps {
  open?: boolean;
  onClose?: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { user, loading, signOut, activeOrgId, switchOrg, orgs, isImpersonating } = useAuth();
  const workClock = useWorkClock();
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [urgentCount, setUrgentCount] = useState(0);
  const [mentionCount, setMentionCount] = useState(0);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  useEffect(() => {
    countPendingDeals().then(setPendingCount).catch(() => {});
    const id = setInterval(() => { countPendingDeals().then(setPendingCount).catch(() => {}); }, 30000);
    return () => clearInterval(id);
  }, [activeOrgId]);

  // الموظف يشوف عدد صفقاته فقط، المدير يشوف عدد الكل
  const isAdminUser = user?.isSuperAdmin || user?.roleName === "مدير" || user?.roleName === "admin";
  const urgentRepName = isAdminUser ? undefined : user?.name;
  useEffect(() => {
    if (!user) return;
    const load = () => countUrgentFollowupDeals(urgentRepName, isAdminUser ? URGENT_ADMIN_DAYS : undefined).then(setUrgentCount).catch(() => {});
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, [activeOrgId, user, urgentRepName]);

  const isManager = isMentionsManager(user);
  const userName = user?.name;
  useEffect(() => {
    if (!isManager || !userName) return;
    const load = () => fetchMentionNotifications(userName).then((m) => setMentionCount(m.filter((x) => !x.is_read).length)).catch(() => {});
    load();
    const id = setInterval(load, 60000);
    window.addEventListener(MENTIONS_UPDATED_EVENT, load);
    return () => { clearInterval(id); window.removeEventListener(MENTIONS_UPDATED_EVENT, load); };
  }, [activeOrgId, isManager, userName]);

  const isSuperAdmin = user?.isSuperAdmin ?? false;
  const { isManager: isDailyManager } = useHuddleManagers();

  // Filter nav items by user permissions
  const visibleItems = NAV_ITEMS.filter((item) => {
    // نحجز: «مبيعات الدعم» مدموجة مع «المبيعات»
    if ((item.slug === "q-sales" || item.slug === "ai-sales") && !hasQSales(activeOrgId)) return false;
    if (item.slug === "support-sales" && isSupportSalesMerged(activeOrgId)) return false;
    if ((item as { managerOnly?: boolean }).managerOnly) return isManager;
    if ((item as { dailyManager?: boolean }).dailyManager) return isDailyManager && !isImpersonating;
    if ((item as { superOnly?: boolean }).superOnly) return isSuperAdmin && !isImpersonating;
    if (isSuperAdmin) return true;
    if ((item as { alwaysVisible?: boolean }).alwaysVisible) return !!user;
    return user?.allowedPages.includes(item.slug);
  });

  // Find active org info
  const activeOrg = orgs.find((o) => o.id === activeOrgId);

  return (
    <>
      {/* Backdrop for mobile/tablet */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={cn(
          "fixed top-3 right-3 bottom-3 z-50 w-[260px] overflow-hidden rounded-[14px] glass-surface border-l-0 flex flex-col transition-transform duration-300 ease-in-out",
          "lg:translate-x-0",
          open ? "translate-x-0" : "translate-x-[276px] lg:translate-x-0"
        )}
      >
        {/* Logo + close button on mobile */}
        <div className="px-5 pt-5 pb-4 border-b border-border">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-linear-to-br from-cyan/30 to-cc-purple/30 ring-1 ring-white/10 shrink-0">
              <span className="text-base font-extrabold tracking-[0.2em] text-cyan">CC</span>
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg font-extrabold text-foreground">CommandCenter</h1>
              <p className="mt-0.5 text-xs text-muted-foreground">منصة الإدارة</p>
            </div>
            {/* Close button — only on mobile/tablet */}
            <button
              onClick={onClose}
              className="lg:hidden flex items-center justify-center w-8 h-8 rounded-[14px] bg-white/[0.10] hover:bg-white/[0.1] text-muted-foreground hover:text-foreground transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Org switcher — super admin, or users granted more than one org */}
          {(isSuperAdmin && orgs.length > 0) || orgs.length > 1 ? (
            <div className="mt-3 relative">
              <button
                onClick={() => setOrgMenuOpen((v) => !v)}
                className="w-full flex items-center gap-2.5 rounded-[14px] bg-white/[0.04] hover:bg-white/[0.07] border border-border px-3 py-2 transition-colors"
              >
                <div className="w-7 h-7 rounded-lg bg-cyan-dim flex items-center justify-center text-cyan text-xs font-bold ring-1 ring-cyan/20 shrink-0">
                  {activeOrg?.nameAr?.[0] || "O"}
                </div>
                <div className="flex-1 text-right min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">{activeOrg?.nameAr || "المنظمة"}</p>
                  <p className="text-[12px] text-muted-foreground">{activeOrg?.name || ""}</p>
                </div>
                <ChevronDown className={cn("w-3.5 h-3.5 text-muted-foreground transition-transform", orgMenuOpen && "rotate-180")} />
              </button>

              {orgMenuOpen && (
                <div className="absolute top-full left-0 right-0 mt-1 rounded-[14px] bg-card border border-border shadow-lg overflow-hidden z-50">
                  {orgs.map((o) => (
                    <button
                      key={o.id}
                      onClick={() => {
                        switchOrg(o.id);
                        setOrgMenuOpen(false);
                      }}
                      className={cn(
                        "w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-white/[0.10] transition-colors",
                        o.id === activeOrgId && "bg-white/[0.04]"
                      )}
                    >
                      <div className={cn(
                        "w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ring-1 shrink-0",
                        o.id === activeOrgId
                          ? "bg-cyan-dim text-cyan ring-cyan/20"
                          : "bg-white/[0.10] text-muted-foreground ring-white/10"
                      )}>
                        {o.nameAr?.[0] || "O"}
                      </div>
                      <div className="flex-1 text-right min-w-0">
                        <p className={cn("text-xs font-semibold truncate", o.id === activeOrgId ? "text-foreground" : "text-muted-foreground")}>{o.nameAr}</p>
                        <p className="text-[12px] text-muted-foreground">{o.name}</p>
                      </div>
                      {o.id === activeOrgId && (
                        <div className="w-1.5 h-1.5 rounded-full bg-cyan shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Static org badge for non-super-admin */
            !loading && user && (
              <div className="mt-3 flex items-center gap-2.5 rounded-[14px] bg-white/[0.04] border border-border px-3 py-2">
                <div className="w-7 h-7 rounded-lg bg-cyan-dim flex items-center justify-center text-cyan text-xs font-bold ring-1 ring-cyan/20 shrink-0">
                  {activeOrg?.nameAr?.[0] || "O"}
                </div>
                <div className="flex-1 text-right min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">{activeOrg?.nameAr || "المنظمة"}</p>
                  <p className="text-[12px] text-muted-foreground">{activeOrg?.name || ""}</p>
                </div>
              </div>
            )
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-3 px-3 overflow-y-auto">
          {/* خلال الدوام: «العمل الوظيفي» أولوية أعلى القائمة */}
          {isSuperAdmin && !isImpersonating && workClock.phase === "on" && (
            <Link href="/work" onClick={onClose}
              className={cn("mb-2 flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors",
                pathname.startsWith("/work") ? "border-emerald-400/50 bg-emerald-500/20" : "border-emerald-400/30 bg-emerald-500/10 hover:bg-emerald-500/15")}>
              <span className="relative flex w-2.5 h-2.5 shrink-0">
                <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-60" />
                <span className="relative w-2.5 h-2.5 rounded-full bg-emerald-400" />
              </span>
              <Briefcase className="w-4 h-4 text-emerald-300" />
              <span className="flex-1 text-sm font-bold text-emerald-100">العمل الوظيفي</span>
              <span className="text-[10px] text-emerald-300/80">باقي {fmtDuration(workClock.minutesLeft)}</span>
            </Link>
          )}
          {NAV_GROUPS.map((group) => {
            const groupItems = visibleItems.filter((item) => item.group === group);
            if (groupItems.length === 0) return null;
            const isCollapsed = collapsedGroups[group] ?? false;
            const hasActiveItem = groupItems.some(
              (item) => pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href))
            );

            return (
              <div key={group} className="mb-1">
                <button
                  onClick={() => toggleGroup(group)}
                  className={cn(
                    "w-full flex items-center gap-2 px-3 py-2 text-[12px] font-bold rounded-lg transition-colors",
                    hasActiveItem && isCollapsed
                      ? "text-cyan-400"
                      : "text-muted-foreground/70 hover:text-muted-foreground"
                  )}
                >
                  <ChevronLeft
                    className={cn(
                      "w-3.5 h-3.5 transition-transform duration-200",
                      !isCollapsed && "-rotate-90"
                    )}
                  />
                  <span>{group}</span>
                  {isCollapsed && hasActiveItem && (
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mr-auto" />
                  )}
                </button>
                <div
                  className={cn(
                    "space-y-1 overflow-hidden transition-all duration-200",
                    isCollapsed ? "max-h-0 opacity-0" : "max-h-[2000px] opacity-100"
                  )}
                >
                  {groupItems.map((item) => {
                    const isActive =
                      pathname === item.href ||
                      (item.href !== "/dashboard" && pathname.startsWith(item.href));
                    const Icon = item.icon;
                    const c = COLOR_MAP[item.color] || COLOR_MAP.cyan;
                    const isExternal = (item as { external?: boolean }).external === true;

                    if ((item as { urgent?: boolean }).urgent) {
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onClose}
                          className={cn(
                            "group relative flex items-center gap-3.5 overflow-hidden rounded-[12px] px-3.5 py-3 text-[14px] transition-all duration-200 border",
                            isActive
                              ? "bg-red-500/25 border-red-500/60 text-foreground font-bold shadow-[0_0_24px_rgba(239,68,68,0.35)]"
                              : "bg-red-500/10 border-red-500/40 text-red-300 hover:bg-red-500/20 hover:text-foreground"
                          )}
                        >
                          <span className="absolute inset-y-2 right-0.5 w-[3px] rounded-full bg-gradient-to-b from-red-400 via-red-500 to-red-600" />
                          <span className="relative flex h-10 w-10 items-center justify-center rounded-[14px] bg-red-500 text-white ring-2 ring-red-400/50">
                            {urgentCount > 0 && <span className="absolute inset-0 rounded-[14px] bg-red-500 animate-ping opacity-40" />}
                            <Icon className="relative w-5 h-5" />
                          </span>
                          <span className="flex-1 font-bold leading-tight">{item.label}</span>
                          {urgentCount > 0 && (
                            <span className="min-w-[24px] h-[24px] flex items-center justify-center rounded-full bg-red-600 text-white text-[13px] font-extrabold px-1.5 ring-2 ring-red-300/40 animate-pulse">
                              {urgentCount}
                            </span>
                          )}
                        </Link>
                      );
                    }

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onClose}
                        target={isExternal ? "_blank" : undefined}
                        rel={isExternal ? "noopener noreferrer" : undefined}
                        className={cn(
                          "group relative flex items-center gap-3.5 overflow-hidden rounded-[12px] px-3.5 py-3 text-[14px] transition-all duration-200",
                          isActive
                            ? `bg-gradient-to-l ${c.gradFrom} to-transparent text-foreground font-bold border ${c.border}`
                            : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground border border-transparent"
                        )}
                      >
                        {isActive && (
                          <span className={cn("absolute inset-y-2 right-0.5 w-[3px] rounded-full bg-gradient-to-b", c.bar)} />
                        )}
                        <span
                          className={cn(
                            "flex h-10 w-10 items-center justify-center rounded-[14px] transition-all duration-200",
                            isActive ? `${c.bg} ${c.text} ring-1 ${c.ring}` : `bg-white/[0.05] ${c.text}/60 group-hover:${c.text} group-hover:bg-white/[0.10]`
                          )}
                        >
                          <Icon className="w-5 h-5" />
                        </span>
                        <span className="flex-1 font-semibold">{item.label}</span>
                        {item.slug === "mentions" && mentionCount > 0 && (
                          <span className="min-w-[22px] h-[22px] flex items-center justify-center rounded-full bg-amber-500 text-white text-[13px] font-bold px-1.5">
                            {mentionCount}
                          </span>
                        )}
                        {item.slug === "requests" && pendingCount > 0 && (
                          <span className="min-w-[22px] h-[22px] flex items-center justify-center rounded-full bg-red-500 text-white text-[13px] font-bold px-1.5 animate-pulse">
                            {pendingCount}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* User section */}
        <div className="m-3 mt-0 rounded-[14px] border border-border/30 bg-[var(--surface-hover)] p-4">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="text-muted-foreground font-semibold">الحالة التشغيلية</span>
            <span className="cc-badge bg-green-dim text-cc-green">مباشر</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-cyan-dim flex items-center justify-center text-cyan text-sm font-bold ring-1 ring-cyan/20">
              {user?.name?.[0] || "م"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-foreground truncate">{user?.name || "..."}</p>
              <p className="text-xs text-muted-foreground truncate">{user?.roleName || ""}</p>
            </div>
            <button
              onClick={signOut}
              className="flex items-center justify-center w-9 h-9 rounded-[14px] bg-white/[0.04] hover:bg-red-500/10 text-muted-foreground hover:text-red-400 transition-colors shrink-0"
              title="تسجيل الخروج"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
