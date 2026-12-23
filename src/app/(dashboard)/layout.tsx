"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NAV_ITEMS, Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { TopbarProvider } from "@/components/layout/topbar-context";
import { NotificationPanel } from "@/components/layout/notification-panel";
import { AIChatFAB } from "@/components/ai/ai-chat-fab";
import { AIAlertsBanner } from "@/components/ai/ai-alerts-banner";
import { LastSaleBanner } from "@/components/layout/last-sale-banner";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { SaleCelebration } from "@/components/layout/sale-celebration";
import { WelcomePopup } from "@/components/layout/welcome-popup";
import { UrgentFollowupPopup } from "@/components/urgent-followup/urgent-followup-popup";
import { TeamRemindersPopup } from "@/components/team-reminders/team-reminders-popup";
import { TeamCelebrationToast } from "@/components/team-reminders/team-celebration-toast";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { OrgProvider } from "@/lib/org-context";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchDeals, fetchSalesTargets, fetchSalesActivities, fetchTickets, fetchRenewals, fetchEmployeeTasks, fetchMentionNotifications, markMentionNotificationsRead, markSingleMentionRead, fetchRecentFollowUpNotes, fetchDueReminders, dismissReminder } from "@/lib/supabase/db";
import { createClient } from "@/lib/supabase/client";
import type { Reminder } from "@/lib/supabase/db";
import type { AppNotification, MentionNotification, Deal, Ticket, Renewal, EmployeeTask } from "@/types";
import { CCThemeProvider } from "@/lib/theme-context";
import { saudiDateStr } from "@/lib/utils/format";
import { PageTracker } from "@/components/layout/page-tracker";
import { MentionAlertBanner, isMentionsManager, buildMentionUrl } from "@/components/mentions/mention-alert-banner";

const OPEN_MENTION_EVENT = "open-mention";

/**
 * النوافذ اللي تطلع أول ما تفتح اللوحة: الترحيب، متابعة اليوم، بطاقة بداية الدوام،
 * احتفالات الفريق الفائتة، وطلب تفعيل الإشعارات. موقوفة للجميع بطلب الإدارة — true يرجّعها.
 * التذكيرات المرتبطة بوقت أو حدث (تذكيرات الفريق، تخطيط الليلة، نهاية الدوام، المدرب) ما تتأثر.
 */
const OPEN_POPUPS_ENABLED: boolean = false;

type BrowserNotif = { title: string; body: string; mention?: AppNotification["metadata"] };

// إشعار المتصفح: الضغط عليه يرجّع للتبويب، ولو كان منشن يفتح ملخص العميل على الملاحظة
function showBrowserNotif({ title, body, mention }: BrowserNotif) {
  const notif = new Notification(title, { body, icon: "/favicon.ico", dir: "rtl", lang: "ar" });
  notif.onclick = () => {
    window.focus();
    notif.close();
    if (mention) window.dispatchEvent(new CustomEvent(OPEN_MENTION_EVENT, { detail: mention }));
  };
}
import { FocusGate, FocusOverlay } from "@/components/focus/focus-overlay";
import { OwnerWatchers } from "@/components/health/owner-watchers";
import { EveningPlanPrompt } from "@/components/focus/evening-plan";
import { WorkDayWatcher, WorkHoursBanner } from "@/components/work/work-day";
import { PushRefresher } from "@/components/push/push-card";
import { isFocusActive, useFocusActive } from "@/lib/focus-session";
import { SALES_TYPE_PAGE, toSalesType } from "@/lib/sales-types";

// daily-tasks: الصفحة نفسها تتحقق أن المستخدم مدير (السوبر أدمن أو مدراء المتابعة اليومية)
// my-day: صفحة كل موظف («يومي») — تعرض بياناته هو فقط
const ALWAYS_ALLOWED_SLUGS = ["urgent-followup", "mentions", "daily-tasks", "my-day", "integrations"];
// صفحات للسوبر أدمن فقط حتى لو الصلاحية مفعّلة للموظف
const SUPER_ONLY_SLUGS = ["finance", "campaign-roi", "ticket-followups", "health-discipline", "focus-desk"];

/**
 * أول صفحة داخل المنصة يقدر الموظف يفتحها فعلاً — بمسارها الحقيقي من القائمة (الـslug مو دايماً
 * هو المسار: offer-salon-growth ← /offer/salon-growth). نتخطّى صفحات السوبر أدمن والصفحات
 * المستقلة (external): التحويل لها يحبس الموظف — زر «رجوع» يرجّعه للمنصة واللي ترجّعه لها.
 * null = ما عنده صفحة داخل المنصة → نعرض «صفحاتك».
 */
function landingFor(allowedPages: string[]): string | null {
  for (const slug of allowedPages) {
    if (SUPER_ONLY_SLUGS.includes(slug)) continue;
    const item = NAV_ITEMS.find((i) => i.slug === slug);
    if (!item) return `/${slug}`; // صفحات مو في القائمة (مخفية/مدموجة) — مسارها نفس الـslug
    if ((item as { superOnly?: boolean }).superOnly || (item as { external?: boolean }).external) continue;
    return item.href;
  }
  return null;
}

/** الصفحات المستقلة المسموحة للموظف (تنفتح برّا هيكل المنصة). */
function externalPagesFor(allowedPages: string[]) {
  return NAV_ITEMS.filter((i) => allowedPages.includes(i.slug) && (i as { external?: boolean }).external && !(i as { superOnly?: boolean }).superOnly);
}

const PAGE_SLUG_MAP: Record<string, string> = {
  "/dashboard": "dashboard",
  "/sales": "sales",
  "/renewals": "renewals",
  "/satisfaction": "satisfaction",
  "/support": "support",
  "/development": "development",
  "/partnerships": "partnerships",
  "/team": "team",
  "/finance": "finance",
  "/upload": "upload",
  "/agent": "agent",
  "/users": "users",
  "/operations": "operations",
  "/weekly": "weekly",
  "/academy": "academy",
  "/secretary": "secretary",
  "/competitors": "competitors",
  "/governance": "governance",
  "/analytics": "analytics",
  "/marketing-plans": "marketing-plans",
  "/designer": "designer",
  "/content-desk": "content-desk",
  "/whatsapp": "whatsapp",
  "/discipline": "discipline",
  "/challenges": "challenges",
  "/my-challenges": "my-challenges",
  "/work-tickets": "work-tickets",
  "/meetings": "meetings",
  "/achievements": "achievements",
  "/ideas": "ideas-board",
};

// المنشن (@) والتذكير يظهران فقط في أقسام المبيعات والدعم والتجديدات — لأنهما مرتبطان
// بمتابعة الصفقات والتذاكر والتجديدات. تُخفى في باقي الأقسام (التدريب، خريطة رحلة الطلب، ...).
// نستخدم مطابقة مسار صريحة عمداً حتى لا تُطابق /sales صفحات مثل /sales-playbook و /sales-training.
const FOLLOWUP_BANNER_PATHS = new Set<string>([
  "/sales",
  "/support-sales",
  "/q-sales",
  "/support",
  "/renewals",
  "/renewal-boost",
  "/recovery-lab",
  "/sales-guide",
]);

/** المنشنات اللي تنعرض: كل غير المقروء من آخر 7 أيام (عشان اللي غاب يوم أو ويكند ما يضيع عليه شي) + المقروء من آخر 24 ساعة */
const MENTION_UNREAD_DAYS = 7;
function visibleMentions(mentions: MentionNotification[]): MentionNotification[] {
  const now = Date.now();
  return mentions.filter((m) => {
    const age = now - new Date(m.created_at).getTime();
    return age < 24 * 60 * 60 * 1000 || (!m.is_read && age < MENTION_UNREAD_DAYS * 24 * 60 * 60 * 1000);
  });
}

function MentionNotifLoader({ onLoad, onMentions }: { onLoad: (n: AppNotification[]) => void; onMentions: (m: MentionNotification[]) => void }) {
  const { user } = useAuth();
  const pathname = usePathname();

  const buildAppNotifs = useCallback((mentions: MentionNotification[]): AppNotification[] => {
    return mentions.filter((m) => !m.is_read).map((m) => ({
      id: `mention-${m.id}`,
      type: "mention" as const,
      icon: "💬",
      message: `${m.author_name} أشار إليك في "${m.entity_name}": ${m.note_text.slice(0, 70)}${m.note_text.length > 70 ? "..." : ""}`,
      section: m.entity_type === "deal" ? "sales" : m.entity_type === "ticket" ? "support" : "renewals",
      timestamp: m.created_at,
      isRead: false,
      metadata: {
        entityId: m.entity_id,
        entityType: m.entity_type,
        noteId: m.note_id,
        entityName: m.entity_name,
        mentionNotifId: m.id,
      },
    }));
  }, []);

  const loadMentions = useCallback(() => {
    if (!user?.name) return;
    fetchMentionNotifications(user.name).then((mentions) => {
      const recent = visibleMentions(mentions);
      onMentions(recent);
      const notifs = buildAppNotifs(recent);
      if (notifs.length > 0) onLoad(notifs);
    }).catch(console.error);
  }, [user?.name, onLoad, onMentions, buildAppNotifs]);

  // Poll: page load, navigation, every 60s, window focus
  useEffect(() => { loadMentions(); }, [loadMentions, pathname]);
  useEffect(() => {
    const onFocus = () => loadMentions();
    window.addEventListener("focus", onFocus);
    const interval = setInterval(() => { if (!document.hidden) loadMentions(); }, 60000);
    return () => { window.removeEventListener("focus", onFocus); clearInterval(interval); };
  }, [loadMentions]);

  // الضغط على إشعار المتصفح للمنشن يفتح الملخص (الإشعار ينطلق من خارج AuthProvider فيوصلنا كحدث)
  const router = useRouter();
  useEffect(() => {
    const onOpen = (e: Event) => {
      const meta = (e as CustomEvent<AppNotification["metadata"]>).detail;
      if (!meta) return;
      if (meta.mentionNotifId) markSingleMentionRead(meta.mentionNotifId).catch(console.error);
      buildMentionUrl({ entityType: meta.entityType || "", entityId: meta.entityId, entityName: meta.entityName, noteId: meta.noteId }, user)
        .then((url) => router.push(url));
    };
    window.addEventListener(OPEN_MENTION_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_MENTION_EVENT, onOpen);
  }, [user, router]);

  // Supabase Realtime — instant mention notifications
  useEffect(() => {
    if (!user?.name) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`mention-notifs-${user.name}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "mention_notifications",
          filter: `mentioned_name=eq.${user.name}`,
        },
        (payload) => {
          const m = payload.new as MentionNotification;
          // Re-fetch to keep list consistent (simpler than managing prev state across closure)
          if (user?.name) fetchMentionNotifications(user.name).then((all) => onMentions(visibleMentions(all))).catch(console.error);
          const notif: AppNotification = {
            id: `mention-${m.id}`,
            type: "mention",
            icon: "💬",
            message: `${m.author_name} أشار إليك في "${m.entity_name}": ${m.note_text.slice(0, 70)}${m.note_text.length > 70 ? "..." : ""}`,
            section: m.entity_type === "deal" ? "sales" : m.entity_type === "ticket" ? "support" : "renewals",
            timestamp: m.created_at,
            isRead: false,
            metadata: {
              entityId: m.entity_id,
              entityType: m.entity_type,
              noteId: m.note_id,
              entityName: m.entity_name,
              mentionNotifId: m.id,
            },
          };
          onLoad([notif]);
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.name, onLoad, onMentions]);

  return null;
}

/* ─── محادثات الإدارة: إشعار لحظي للطرف المستقبِل ─── */
function ManagementChatNotifLoader({ onLoad }: { onLoad: (n: AppNotification[]) => void }) {
  const { user } = useAuth();

  useEffect(() => {
    if (!user?.name) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`mgmt-chat-notif-${user.name}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "management_messages", filter: `recipient_name=eq.${user.name}` },
        (payload) => {
          const m = payload.new as { id: string; sender_name: string; entity_type: string; entity_id: string; entity_name?: string; body: string; created_at: string };
          if (m.sender_name === user.name) return;
          const section = m.entity_type === "renewal" ? "renewals" : m.entity_type === "deal" ? "sales" : "secretary";
          onLoad([{
            id: `mgmt-${m.id}`,
            type: "crud_action",
            icon: "💬",
            message: `${m.sender_name} راسلك في محادثة الإدارة${m.entity_name ? ` — ${m.entity_name}` : ""}: ${m.body.slice(0, 70)}${m.body.length > 70 ? "..." : ""}`,
            section,
            timestamp: m.created_at,
            isRead: false,
            metadata: { entityId: m.entity_id, entityName: m.entity_name },
          }]);
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.name, onLoad]);

  return null;
}

/** بانر المنشنات أعلى الصفحة — للفريق فقط؛ المدير يشوفها من قسم «منشناتي» */
function MentionBannerSlot({ mentions, unreadOnly }: { mentions: MentionNotification[]; unreadOnly: boolean }) {
  const { user } = useAuth();
  if (isMentionsManager(user)) return null;
  const list = unreadOnly ? mentions.filter((m) => !m.is_read) : mentions;
  if (unreadOnly && list.length === 0) return null;
  return <MentionAlertBanner mentions={list} onRefresh={() => {}} />;
}

function BrowserNotifBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "default") return;
    if (localStorage.getItem("notif-perm-dismissed")) return;
    // Small delay so it doesn't pop immediately on page load
    const t = setTimeout(() => setShow(true), 3000);
    return () => clearTimeout(t);
  }, []);

  if (!show) return null;

  const request = async () => {
    setShow(false);
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      localStorage.setItem("notif-perm-dismissed", "1");
    }
  };

  const dismiss = () => {
    localStorage.setItem("notif-perm-dismissed", "1");
    setShow(false);
  };

  return (
    <div className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 sm:w-80 z-50 animate-in slide-in-from-bottom-4 duration-300">
      <div className="rounded-2xl border border-border bg-card shadow-2xl shadow-black/40 p-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-cyan/10 flex items-center justify-center shrink-0 text-lg">
            🔔
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-foreground">تفعيل إشعارات المتصفح</p>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              احصل على إشعارات فورية للمنشنات والمهام حتى لو كنت في تبويب آخر
            </p>
            <div className="flex gap-2 mt-3">
              <button
                onClick={request}
                className="flex-1 py-1.5 rounded-lg bg-cyan text-black text-xs font-bold hover:bg-cyan/90 transition-colors"
              >
                تفعيل
              </button>
              <button
                onClick={dismiss}
                className="px-3 py-1.5 rounded-lg border border-border text-muted-foreground text-xs hover:bg-muted/10 transition-colors"
              >
                لاحقاً
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  // الصفحة الحالية مو مسموحة؟ نحوّل لأول صفحة مسموحة داخل المنصة، ولو ما فيه نعرض «صفحاتك»
  const slug = PAGE_SLUG_MAP[pathname] || pathname.split("/")[1];
  const blocked = !!user && !user.isSuperAdmin && !!slug && !ALWAYS_ALLOWED_SLUGS.includes(slug)
    && (SUPER_ONLY_SLUGS.includes(slug) || !user.allowedPages.includes(slug));
  const landing = user ? landingFor(user.allowedPages) : null;
  useEffect(() => {
    if (!loading && blocked && landing && landing !== pathname) router.replace(landing);
  }, [loading, blocked, landing, pathname, router]);

  if (loading || !user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="space-y-4 w-full max-w-md px-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (blocked && !landing) return <MyPages pages={externalPagesFor(user.allowedPages)} name={user.name} />;

  return <>{children}</>;
}

/** «صفحاتك»: لموظف كل صفحاته مستقلة (مثل مستشاري الصالونات) — بدل ما نحوّله لها ويعلق بين المنصة والصفحة. */
function MyPages({ pages, name }: { pages: ReturnType<typeof externalPagesFor>; name: string }) {
  const { signOut, isImpersonating, stopImpersonating } = useAuth();
  return (
    <div dir="rtl" className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-black text-foreground">أهلاً {name?.split(" ")[0] || ""} 👋</h1>
          <p className="mt-1 text-sm text-muted-foreground">{pages.length ? "اختر الصفحة اللي تبي تفتحها" : "ما فيه صفحات مفعّلة لحسابك — تواصل مع المسؤول"}</p>
        </div>
        <div className="space-y-2.5">
          {pages.map((p) => (
            <a key={p.slug} href={p.href} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-accent">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><p.icon className="h-5 w-5" /></span>
              <span className="flex-1 text-base font-bold text-foreground">{p.label}</span>
              <span className="text-muted-foreground">←</span>
            </a>
          ))}
        </div>
        <div className="flex justify-center">
          {isImpersonating ? (
            <button onClick={stopImpersonating} className="rounded-full border border-border px-4 py-2 text-sm font-bold text-foreground hover:bg-accent">رجوع لحسابي</button>
          ) : (
            <button onClick={() => signOut()} className="rounded-full border border-border px-4 py-2 text-sm font-bold text-muted-foreground hover:bg-accent">تسجيل الخروج</button>
          )}
        </div>
      </div>
    </div>
  );
}


async function generateLiveNotifications(): Promise<AppNotification[]> {
  const now = new Date().toISOString();
  const notifications: AppNotification[] = [];

  try {
    const [deals, targets, activities, tickets, renewals] = await Promise.allSettled([
      fetchDeals(),
      fetchSalesTargets(),
      fetchSalesActivities(),
      fetchTickets(),
      fetchRenewals(),
    ]);

    // Renewals due within 7 days
    if (renewals.status === "fulfilled") {
      const todayMs = Date.now();
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      renewals.value
        .filter((r) => {
          if (r.status === "مكتمل" || r.status === "ملغي بسبب") return false;
          const renewalMs = new Date(r.renewal_date).getTime();
          return renewalMs >= todayMs && renewalMs <= todayMs + sevenDaysMs;
        })
        .slice(0, 8)
        .forEach((r) => {
          const daysLeft = Math.ceil((new Date(r.renewal_date).getTime() - todayMs) / (1000 * 60 * 60 * 24));
          const urgent = daysLeft <= 2;
          notifications.push({
            id: `renewal-due-${r.id}`,
            type: "urgent_ticket",
            icon: urgent ? "⚠️" : "🔄",
            message: `تجديد "${r.customer_name}" — ${r.plan_name} — بعد ${daysLeft} يوم${urgent ? " (عاجل)" : ""}`,
            section: "renewals",
            timestamp: now,
            isRead: false,
            metadata: { entityId: r.id, entityName: r.customer_name, entityType: "renewal" },
          });
        });
    }

    // Unsolved urgent tickets from DB
    if (tickets.status === "fulfilled") {
      tickets.value
        .filter((t) => t.priority === "عاجل" && t.status !== "محلول")
        .forEach((t) => {
          notifications.push({
            id: `live-ticket-${t.id}`,
            type: "urgent_ticket",
            icon: "🚨",
            message: `تذكرة عاجلة لم تُغلق: "${t.issue}" من ${t.client_name}`,
            section: "support",
            timestamp: now,
            isRead: false,
          });
        });

      // Open tickets older than 3 days
      tickets.value
        .filter((t) => {
          if (t.status === "محلول") return false;
          const created = new Date(t.created_at);
          const diffDays = (Date.now() - created.getTime()) / (1000 * 60 * 60 * 24);
          return diffDays > 3;
        })
        .forEach((t) => {
          notifications.push({
            id: `live-old-ticket-${t.id}`,
            type: "urgent_ticket",
            icon: "⚠️",
            message: `تذكرة مفتوحة منذ أكثر من 3 أيام: "${t.issue}"`,
            section: "support",
            timestamp: now,
            isRead: false,
          });
        });
    }

    // Stale deals (stuck in pipeline > 14 days)
    if (deals.status === "fulfilled") {
      deals.value
        .filter((d) => {
          if (d.stage === "مكتملة" || d.stage === "مرفوض مع سبب") return false;
          return d.cycle_days > 14;
        })
        .slice(0, 5)
        .forEach((d) => {
          notifications.push({
            id: `live-stale-deal-${d.id}`,
            type: "urgent_ticket",
            icon: "⏳",
            message: `صفقة راكدة: "${d.client_name}" — ${d.cycle_days} يوم في مرحلة ${d.stage}`,
            section: "sales",
            timestamp: now,
            isRead: false,
          });
        });

      // High-value deals awaiting payment
      deals.value
        .filter((d) => d.stage === "انتظار الدفع" && d.deal_value >= 30000)
        .forEach((d) => {
          notifications.push({
            id: `live-payment-${d.id}`,
            type: "urgent_ticket",
            icon: "💰",
            message: `صفقة بانتظار الدفع: "${d.client_name}" — ${d.deal_value.toLocaleString()} ر.س`,
            section: "sales",
            timestamp: now,
            isRead: false,
          });
        });
    }

    // Recent follow-up notes (last 24 hours)
    try {
      const recentNotes = await fetchRecentFollowUpNotes(30);
      const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
      recentNotes
        .filter((n) => new Date(n.created_at).getTime() > oneDayAgo)
        .forEach((n) => {
          const entityLabel = n.entity_type === "deal" ? "صفقة" : n.entity_type === "ticket" ? "تذكرة" : "تجديد";
          const entityName = n.entity_name || "";
          notifications.push({
            id: `followup-${n.id}`,
            type: "crud_action",
            icon: "📝",
            message: `${n.author_name} أضاف متابعة على ${entityLabel} "${entityName}": ${n.note.slice(0, 60)}${n.note.length > 60 ? "..." : ""}`,
            section: n.entity_type === "deal" ? "sales" : n.entity_type === "ticket" ? "support" : "renewals",
            timestamp: n.created_at,
            isRead: false,
          });
        });
    } catch {
      // Silently fail
    }

    // Unmet daily targets
    if (targets.status === "fulfilled" && activities.status === "fulfilled") {
      const todayStr = saudiDateStr();
      const todayActivities = activities.value.filter((a) => a.activity_date === todayStr);

      const dailyTargets = targets.value.filter((t) => t.period_type === "daily");
      dailyTargets.forEach((t) => {
        let actual = 0;
        if (t.target_key === "calls") {
          actual = todayActivities.filter((a) => a.activity_type === "call").length;
        } else if (t.target_key === "followups") {
          actual = todayActivities.filter((a) => a.activity_type === "followup").length;
        }
        if (actual < t.min_value && t.min_value > 0) {
          notifications.push({
            id: `live-target-${t.id}`,
            type: "urgent_ticket",
            icon: "🎯",
            message: `هدف لم يتحقق: ${t.label_ar || t.target_key} — ${actual}/${t.min_value} (الحد الأدنى)`,
            section: "sales-guide",
            timestamp: now,
            isRead: false,
          });
        }
      });
    }
  } catch {
    // Silently fail — demo notifications will still show
  }

  return notifications;
}

/* ─── Live Realtime Notifications (tasks / tickets / deals) ─────────────────── */
function LiveNotifSubscriptions({ onLoad }: { onLoad: (n: AppNotification[]) => void }) {
  const { user } = useAuth();

  /* On mount: show pending tasks assigned to me */
  useEffect(() => {
    if (!user?.id) return;
    fetchEmployeeTasks({ assigned_to: user.id })
      .then((tasks) => {
        const pending = tasks.filter(
          (t) => t.status === "pending" || t.status === "in_progress"
        );
        if (pending.length === 0) return;
        const notifs: AppNotification[] = pending.slice(0, 5).map((t) => ({
          id: `task-pending-${t.id}`,
          type: "crud_action" as const,
          icon: t.priority === "urgent" || t.priority === "high" ? "🔴" : "📋",
          message: `مهمة ${t.priority === "urgent" ? "عاجلة" : t.priority === "high" ? "بأولوية عالية" : "مُسندة"}: "${t.title}"${t.due_date ? ` — الموعد: ${t.due_date}` : ""}`,
          section: "my-tasks",
          timestamp: t.created_at,
          isRead: false,
          metadata: { entityId: t.id },
        }));
        onLoad(notifs);
      })
      .catch(console.error);
  }, [user?.id, onLoad]);

  /* Realtime subscriptions */
  useEffect(() => {
    if (!user?.id || !user?.name) return;
    const supabase = createClient();

    /* 1. Task assigned to me (INSERT) */
    const taskCh = supabase
      .channel(`live-task-${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "employee_tasks", filter: `assigned_to=eq.${user.id}` },
        (payload) => {
          const t = payload.new as EmployeeTask;
          onLoad([{
            id: `task-new-${t.id}`,
            type: "crud_action",
            icon: t.priority === "urgent" ? "🔴" : "📋",
            message: `${t.assigned_by_name || "مدير"} أسند إليك مهمة${t.priority === "urgent" ? " عاجلة" : ""}: "${t.title}"${t.due_date ? ` — الموعد: ${t.due_date}` : ""}`,
            section: "my-tasks",
            timestamp: t.created_at,
            isRead: false,
            metadata: { entityId: t.id },
          }]);
        }
      )
      .subscribe();

    /* 2. Ticket assigned to me (INSERT or reassignment UPDATE) */
    const ticketCh = supabase
      .channel(`live-ticket-${user.name}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "tickets", filter: `assigned_agent_name=eq.${user.name}` },
        (payload) => {
          const t = payload.new as Ticket;
          onLoad([{
            id: `ticket-new-${t.id}`,
            type: "urgent_ticket",
            icon: t.priority === "عاجل" ? "🚨" : "🎫",
            message: `تذكرة${t.priority === "عاجل" ? " عاجلة" : ""} أُسندت إليك: "${t.issue}" — ${t.client_name}`,
            section: "support",
            timestamp: t.created_at,
            isRead: false,
            metadata: { entityId: t.id },
          }]);
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "tickets", filter: `assigned_agent_name=eq.${user.name}` },
        (payload) => {
          const oldAgent = (payload.old as Partial<Ticket>)?.assigned_agent_name;
          if (oldAgent === user.name) return; // wasn't a reassignment
          const t = payload.new as Ticket;
          onLoad([{
            id: `ticket-reassigned-${t.id}-${Date.now()}`,
            type: "urgent_ticket",
            icon: "🎫",
            message: `تذكرة أُعيد إسنادها إليك: "${t.issue}" — ${t.client_name}`,
            section: "support",
            timestamp: new Date().toISOString(),
            isRead: false,
            metadata: { entityId: t.id },
          }]);
        }
      )
      .subscribe();

    /* 3. My deal changes stage (UPDATE) */
    const dealCh = supabase
      .channel(`live-deal-stage-${user.name}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "deals", filter: `assigned_rep_name=eq.${user.name}` },
        (payload) => {
          const oldStage = (payload.old as Partial<Deal>)?.stage;
          const d = payload.new as Deal;
          if (!oldStage || oldStage === d.stage) return;
          const closed = d.stage === "مكتملة";
          onLoad([{
            id: `deal-stage-${d.id}-${d.stage}`,
            type: "crud_action",
            icon: closed ? "🏆" : "📊",
            message: closed
              ? `🎉 صفقة "${d.client_name}" أُغلقت بقيمة ${d.deal_value.toLocaleString()} ر.س`
              : `صفقة "${d.client_name}" انتقلت إلى مرحلة "${d.stage}"`,
            section: SALES_TYPE_PAGE[toSalesType(d.sales_type)].slice(1),
            timestamp: new Date().toISOString(),
            isRead: false,
            metadata: { entityId: d.id, entityName: d.client_name },
          }]);
        }
      )
      .subscribe();

    /* 4. New deal assigned to me (INSERT) */
    const dealNewCh = supabase
      .channel(`live-deal-new-${user.name}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "deals", filter: `assigned_rep_name=eq.${user.name}` },
        (payload) => {
          const d = payload.new as Deal;
          onLoad([{
            id: `deal-new-${d.id}`,
            type: "crud_action",
            icon: "💼",
            message: `صفقة جديدة أُسندت إليك: "${d.client_name}"${d.plan ? ` — ${d.plan}` : ""}`,
            section: SALES_TYPE_PAGE[toSalesType(d.sales_type)].slice(1),
            timestamp: d.created_at,
            isRead: false,
            metadata: { entityId: d.id, entityName: d.client_name },
          }]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(taskCh);
      supabase.removeChannel(ticketCh);
      supabase.removeChannel(dealCh);
      supabase.removeChannel(dealNewCh);
    };
  }, [user?.id, user?.name, onLoad]);

  return null;
}

function RemindersBanner({ reminders, onDismiss }: { reminders: Reminder[]; onDismiss: (id: string) => void }) {
  if (reminders.length === 0) return null;
  return (
    <div className="mb-4 space-y-2">
      {reminders.map((rem) => (
        <div
          key={rem.id}
          className="flex items-center gap-3 px-4 py-3 rounded-[14px] border border-cc-purple/40 bg-gradient-to-l from-cc-purple/[0.10] to-cc-purple/[0.03] animate-in slide-in-from-top-2 duration-300"
        >
          <div className="w-8 h-8 rounded-xl bg-cc-purple/20 flex items-center justify-center shrink-0">
            <span className="text-base">🔔</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-foreground">
              تذكير: <span className="text-cc-purple">{rem.entity_name}</span>
            </p>
            {rem.note_text && (
              <p className="text-xs text-muted-foreground truncate mt-0.5">{rem.note_text}</p>
            )}
          </div>
          <button
            onClick={() => onDismiss(rem.id)}
            className="px-3 py-1.5 rounded-lg text-xs border border-cc-purple/30 text-cc-purple hover:bg-cc-purple/10 transition-colors shrink-0"
          >
            تم ✓
          </button>
        </div>
      ))}
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [notifOpen, setNotifOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [recentMentions, setRecentMentions] = useState<MentionNotification[]>([]);
  const [dueReminders, setDueReminders] = useState<Reminder[]>([]);
  const shownBrowserNotifs = useRef<Set<string>>(new Set());
  // إشعارات المتصفح أثناء جلسة التركيز تتأجل وتطلع بعد انتهائها
  const deferredBrowserNotifs = useRef<BrowserNotif[]>([]);
  const focusActive = useFocusActive();
  useEffect(() => {
    if (focusActive || !deferredBrowserNotifs.current.length) return;
    const queued = deferredBrowserNotifs.current.splice(0);
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    for (const n of queued) {
      try { showBrowserNotif(n); } catch { /* ignore */ }
    }
  }, [focusActive]);

  // Load live notifications from DB
  useEffect(() => {
    generateLiveNotifications().then((live) => {
      if (live.length > 0) {
        setNotifications(live);
      }
    });
  }, []);

  // Poll for due reminders every 60s
  useEffect(() => {
    const check = () => {
      fetchDueReminders().then((r) => setDueReminders(r)).catch(() => {});
    };
    check();
    const interval = setInterval(check, 60000);
    return () => clearInterval(interval);
  }, []);

  // Expose addNotifications for child components
  const addNotifications = useCallback((newNotifs: AppNotification[]) => {
    setNotifications((prev) => {
      const existingIds = new Set(prev.map((n) => n.id));
      const fresh = newNotifs.filter((n) => !existingIds.has(n.id));
      return [...fresh, ...prev];
    });

    // Fire browser notifications for new unread items
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      newNotifs
        .filter((n) => !n.isRead && !shownBrowserNotifs.current.has(n.id))
        .forEach((n) => {
          shownBrowserNotifs.current.add(n.id);
          try {
            const title = n.type === "mention" ? "منشن جديد 💬" : "إشعار جديد 🔔";
            const browserNotif: BrowserNotif = { title, body: n.message, mention: n.type === "mention" ? n.metadata : undefined };
            if (isFocusActive()) { deferredBrowserNotifs.current.push(browserNotif); return; }
            showBrowserNotif(browserNotif);
          } catch {
            // Browser may block — fail silently
          }
        });
    }
  }, []);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);

  const isAgentPage = pathname === "/agent";
  const showFollowupBanners = FOLLOWUP_BANNER_PATHS.has(pathname);

  return (
    <CCThemeProvider>
    <OrgProvider>
    <AuthProvider>
    <TopbarProvider>
      <MentionNotifLoader onLoad={addNotifications} onMentions={setRecentMentions} />
      <ManagementChatNotifLoader onLoad={addNotifications} />
      <LiveNotifSubscriptions onLoad={addNotifications} />
      <PageTracker />
      {/* التذكيرات والمنبثقات تتأجل أثناء جلسة التركيز */}
      <FocusGate>
        <SaleCelebration />
        {OPEN_POPUPS_ENABLED && <WelcomePopup />}
        {OPEN_POPUPS_ENABLED && <UrgentFollowupPopup />}
        <TeamRemindersPopup />
        <TeamCelebrationToast catchUp={OPEN_POPUPS_ENABLED} />
        <EveningPlanPrompt />
        <WorkDayWatcher startCard={OPEN_POPUPS_ENABLED} />
        <OwnerWatchers />
      </FocusGate>
      <FocusOverlay />
      <PushRefresher />
      <div className="min-h-screen bg-background panel-grid">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        {/* Content area — has margin on lg+ for sidebar, full-width on mobile/tablet */}
        <div className="lg:mr-[276px] min-h-screen overflow-x-hidden">
          <ImpersonationBanner />
          <Topbar
            unreadCount={unreadCount}
            onBellClick={() => setNotifOpen((prev) => !prev)}
            onMenuClick={() => setSidebarOpen(true)}
          />
          <main className="px-4 sm:px-6 pb-24 lg:pb-8 pt-5">
            <AuthGate>
              {/* المنشن غير المقروء يطلع في كل الصفحات — مو بس صفحات المتابعة */}
              {!showFollowupBanners && <MentionBannerSlot mentions={recentMentions} unreadOnly />}
              {showFollowupBanners && (
                <>
                  <MentionBannerSlot mentions={recentMentions} unreadOnly={false} />
                  <RemindersBanner reminders={dueReminders} onDismiss={(id) => {
                    dismissReminder(id).catch(() => {});
                    setDueReminders((prev) => prev.filter((r) => r.id !== id));
                  }} />
                </>
              )}
              <WorkHoursBanner />
              <LastSaleBanner />
              <AIAlertsBanner />
              {children}
            </AuthGate>
          </main>
        </div>

        {/* Notification Panel */}
        {notifOpen && (
          <NotificationPanel
            notifications={notifications}
            onClose={() => setNotifOpen(false)}
            onMarkAllRead={() => {
              // Mark all mention notifications as read in DB
              const mentionIds = notifications
                .filter((n) => n.type === "mention" && !n.isRead && n.metadata?.mentionNotifId)
                .map((n) => n.metadata!.mentionNotifId!);
              if (mentionIds.length > 0) markMentionNotificationsRead(mentionIds).catch(console.error);
              setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
            }}
            onClearAll={() => {
              setNotifications([]);
              setNotifOpen(false);
            }}
            onMarkOneRead={(appId) =>
              setNotifications((prev) =>
                prev.map((n) => (n.id === appId ? { ...n, isRead: true } : n))
              )
            }
          />
        )}

        <FocusGate>{OPEN_POPUPS_ENABLED && <BrowserNotifBanner />}</FocusGate>

        {/* AI Chat — hidden on agent page */}
        {!isAgentPage && (
          <AIChatFAB onClick={() => router.push("/agent")} />
        )}
      </div>
    </TopbarProvider>
    </AuthProvider>
    </OrgProvider>
    </CCThemeProvider>
  );
}
