import type { RetargetAnalysis } from "@/lib/retarget";
import type { RenewalSummaryAi } from "@/lib/renewal-report";
import type { SalesType } from "@/lib/sales-types";

export interface Deal {
  id: string;
  org_id: string;
  client_code?: string;
  sales_type?: SalesType;
  client_name: string;
  client_phone?: string;
  deal_value: number;
  source?: string;
  stage: string;
  probability: number;
  assigned_rep_id?: string;
  /** الموظف الموكل له المبيعة — تُحتسب له */
  assigned_rep_name?: string;
  /** من أضاف الرقم (قد يختلف عن الموكل له) */
  added_by_name?: string;
  cycle_days: number;
  deal_date?: string;
  close_date?: string;
  plan?: string;
  marketer_name?: string;
  loss_reason?: string;
  /** نص السبب لما يكون «أخرى» */
  loss_note?: string | null;
  /** شهر الحملة (YYYY-MM) — إلزامي في النموذج لمصدر «حملة اعلانية» */
  campaign_month?: string | null;
  /** قناة الحملة: ميتا / واتي / قوقل — إلزامية في النموذج لمصدر «حملة اعلانية» */
  campaign_channel?: string | null;
  /** اسم الحملة (اختياري) */
  campaign_name?: string | null;
  category?: string;
  notes?: string;
  last_contact?: string;
  callback_date?: string;
  collection_status?: "محصّل" | "معلق" | "متأخر";
  month?: number;
  year?: number;
  created_at: string;
  updated_at: string;
}

export interface Ticket {
  id: string;
  org_id: string;
  ticket_number?: number;
  request_type?: "problem" | "service";
  client_name: string;
  client_phone?: string;
  issue: string;
  issue_category?: string;
  issue_subcategory?: string;
  open_time?: string;
  priority: string;
  status: string;
  assigned_agent_id?: string;
  assigned_agent_name?: string;
  open_date?: string;
  due_date?: string;
  resolved_date?: string | null;
  response_time?: string;
  response_time_minutes?: number;
  month?: number;
  year?: number;
  /** سبب آخر إعادة فتح للتذكرة بعد ما انحلّت */
  reopen_reason?: string | null;
  reopen_count?: number;
  reopened_at?: string | null;
  reopened_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Employee {
  id: string;
  org_id: string;
  name: string;
  role?: string;
  email?: string;
  phone?: string;
  status: string;
  avatar_url?: string;
  created_at: string;
}

export interface KPISnapshot {
  id: string;
  org_id: string;
  month: number;
  year: number;
  total_revenue: number;
  total_deals: number;
  closed_deals: number;
  close_rate: number;
  avg_deal_value: number;
  avg_cycle_days: number;
  avg_probability: number;
  target_revenue: number;
  revenue_gap: number;
  stage_contact: number;
  stage_quote: number;
  stage_negotiate: number;
  stage_closed: number;
  total_tickets: number;
  tickets_open: number;
  tickets_in_progress: number;
  tickets_resolved: number;
  tickets_urgent: number;
  tickets_high: number;
  tickets_normal: number;
  resolution_rate: number;
  urgent_rate: number;
  created_at: string;
}

export interface EmployeeScore {
  id: string;
  org_id: string;
  employee_id: string;
  month: number;
  year: number;
  overall_score: number;
  close_rate_score: number;
  revenue_score: number;
  deal_count_score: number;
  cycle_speed_score: number;
  consistency_score: number;
  revenue: number;
  deals_won: number;
  total_deals: number;
  close_rate: number;
  avg_deal_value: number;
  avg_cycle_days: number;
  ai_summary?: string;
  ai_strengths?: { point: string; metric: string; value: string }[];
  ai_improvements?: { point: string; metric: string; value: string; target: string }[];
  ai_tip?: string;
  ai_forecast?: string;
  ai_comparison?: { vs_team_avg: number; vs_last_month: number; rank: number; total_reps: number };
  ai_analyzed_at?: string;
  created_at: string;
}

export interface Project {
  id: string;
  org_id: string;
  name: string;
  team?: string;
  start_date?: string;
  due_date?: string;
  progress: number;
  total_tasks: number;
  remaining_tasks: number;
  status_tag?: string;
  created_at: string;
  updated_at: string;
}

export interface Package {
  id: string;
  org_id: string;
  name: string;
  original_price: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Partnership {
  id: string;
  org_id: string;
  name: string;
  type?: string;
  status?: string;
  value: number;
  manager_name?: string;
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  org_id: string;
  customer_name: string;
  avatar?: string;
  stars: number;
  type: "very_satisfied" | "satisfied" | "neutral" | "needs_improvement" | "unsatisfied";
  category?: string;
  review_date?: string;
  comment?: string;
  created_at: string;
  updated_at: string;
}

export interface Renewal {
  id: string;
  org_id: string;
  client_code?: string;
  customer_name: string;
  customer_phone?: string;
  plan_name: string;
  plan_price: number;
  renewal_date: string;
  payment_date?: string | null;
  status: string;
  cancel_reason?: string;
  assigned_rep?: string;
  notes?: string;
  sales_type?: SalesType;
  collection_status?: "محصّل" | "معلق" | "متأخر";
  /** المبيعة التي نُقل إليها العميل من «لم يجدد إلى الآن» */
  sales_deal_id?: string | null;
  /** «لم يجدد إلى الآن»: متى ومن تحقق أنه جاهز لإعادة الاستهداف (فاضي = قيد المراجعة) */
  retarget_verified_at?: string | null;
  retarget_verified_by?: string | null;
  retarget_ai?: RetargetAnalysis | null;
  /** التقرير الذكي في «ملخص التجديدات» بالسكرتير التنفيذي */
  summary_ai?: RenewalSummaryAi | null;
  created_at: string;
  updated_at: string;
}

export interface Referral {
  id: string;
  org_id: string;
  referrer_name: string;
  referrer_phone?: string;
  referred_name: string;
  referred_phone?: string;
  status: string;
  reward_amount: number;
  reward_paid: boolean;
  converted: boolean;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface MonthlyExpense {
  id: string;
  org_id: string;
  category: string;
  amount: number;
  description?: string;
  expense_date: string;
  month: number;
  year: number;
  created_at: string;
  updated_at: string;
}

export interface MonthlyBudget {
  id: string;
  org_id: string;
  category: string;
  planned_amount: number;
  month: number;
  year: number;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface StartupCost {
  id: string;
  org_id: string;
  category: string;
  item_name: string;
  amount: number;
  paid_date?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface Marketer {
  id: string;
  org_id: string;
  name: string;
  phone?: string;
  commission_rate: number;
  is_active: boolean;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface Alert {
  id: string;
  org_id: string;
  type: "critical" | "warning" | "opportunity";
  category: string;
  message: string;
  employee_id?: string;
  deal_id?: string;
  ticket_id?: string;
  is_read: boolean;
  is_dismissed: boolean;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  suggested_questions?: string[];
  created_at: string;
}

export interface ExcelUpload {
  id: string;
  org_id: string;
  user_id: string;
  filename: string;
  file_url?: string;
  sheets_count: number;
  deals_imported: number;
  tickets_imported: number;
  status: string;
  mapping_result?: Record<string, unknown>;
  error_message?: string;
  created_at: string;
}

// ─── Sales Performance Guide Types ─────────────────────────────────────────

export interface SalesActivity {
  id: string;
  org_id: string;
  employee_id?: string;
  employee_name?: string;
  activity_date: string;
  activity_type: "call" | "demo" | "followup" | "meeting" | "quote" | "whatsapp";
  result?: "positive" | "pending" | "no_answer" | "negative";
  deal_id?: string;
  client_name?: string;
  notes?: string;
  created_at: string;
}

export interface SalesTarget {
  id: string;
  org_id: string;
  period_type: "daily" | "weekly" | "monthly";
  target_key: string;
  target_value: number;
  min_value: number;
  label_ar?: string;
  created_at: string;
  updated_at: string;
}

export interface RepWeeklyScore {
  id: string;
  org_id: string;
  employee_id?: string;
  employee_name?: string;
  week_start: string;
  week_end: string;
  total_points: number;
  level?: "excellent" | "advanced" | "good" | "needs_improvement" | "danger";
  calls_count: number;
  demos_count: number;
  followups_count: number;
  quotes_sent: number;
  deals_closed: number;
  revenue: number;
  created_at: string;
}

export interface PipPlan {
  id: string;
  org_id: string;
  employee_id?: string;
  employee_name?: string;
  start_date: string;
  end_date: string;
  status: "active" | "completed" | "failed" | "cancelled";
  current_week: number;
  week1_notes?: string;
  week2_notes?: string;
  week3_notes?: string;
  week4_notes?: string;
  target_percentage: number;
  actual_percentage: number;
  reason?: string;
  weekly_goals?: { week: number; goal: string }[];
  improvement_actions?: string[];
  evaluation_criteria?: string[];
  followup_day?: string;
  consequence?: string;
  created_at: string;
  updated_at: string;
}

export interface SalesGuideSetting {
  id: string;
  org_id: string;
  setting_key: "pipeline_stages" | "activity_points" | "score_levels";
  setting_value: PipelineStageItem[] | ActivityPointItem[] | ScoreLevelItem[];
  updated_at: string;
}

export interface PipelineStageItem {
  stage: string;
  probability: number;
  color: string;
}

export interface ActivityPointItem {
  key: string;
  label: string;
  icon: string;
  points: number;
}

export interface ScoreLevelItem {
  value: string;
  label: string;
  emoji: string;
  minPoints: number;
  color: string;
}

export interface SalesMessage {
  id: string;
  org_id: string;
  category: "new_client" | "renewal_client" | "cashier_client";
  msg_type: "message" | "script";
  product?: "menu" | "reservations";
  title: string;
  content: string;
  avg_rating: number;
  ratings_count: number;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface SalesMessageRating {
  id: string;
  message_id: string;
  org_id: string;
  rating: number;
  comment?: string;
  rated_by?: string;
  created_at: string;
}

export interface AppNotification {
  id: string;
  type: "urgent_ticket" | "overdue_project" | "high_workload" | "near_complete" | "negotiating" | "crud_action" | "mention";
  icon: string;
  message: string;
  section: string;
  timestamp: string;
  isRead: boolean;
  /** Extra routing info — used by mention notifications to navigate to the exact note */
  metadata?: {
    entityId?: string;
    entityType?: "deal" | "renewal" | "ticket";
    noteId?: string;
    entityName?: string;
    mentionNotifId?: string; // DB row id — used to mark as read
  };
}

export interface FollowUpNote {
  id: string;
  org_id: string;
  entity_type: "deal" | "renewal" | "ticket";
  entity_id: string;
  note: string;
  author_name: string;
  edited_at?: string;
  edited_by?: string;
  created_at: string;
}

export interface MentionNotification {
  id: string;
  org_id: string;
  note_id: string;
  entity_type: "deal" | "renewal" | "ticket";
  entity_id: string;
  entity_name: string;
  mentioned_name: string;
  author_name: string;
  note_text: string;
  is_read: boolean;
  created_at: string;
}

export interface TargetClient {
  id: string;
  org_id: string;
  client_name: string;
  client_phone?: string;
  plan?: string;
  source?: string;
  month: number;
  year: number;
  target_date?: string;
  contact_status: "pending" | "contacted" | "no_answer" | "postponed";
  satisfaction_result?: "very_satisfied" | "satisfied" | "neutral" | "needs_improvement" | "unsatisfied";
  notes?: string;
  assigned_rep?: string;
  /** When the row was created by selecting a deal, links back to that deal. */
  deal_id?: string;
  /** Sales section the linked deal belongs to (used to open it in place). */
  sales_type?: SalesType;
  /** Suggested pitch (loyalty cards / cashier) for imported subscribers. */
  recommendation?: string;
  recommendation_priority?: "high" | "medium" | "low";
  /** Subscription end date (YYYY-MM-DD). */
  expiry_date?: string | null;
  /** Set once the client agreed and was moved to مبيعات الدعم / التجديدات. */
  transferred_to?: "support" | "renewals";
  transferred_at?: string;
  /** deals.id (support) or renewals.id (renewals) created by the transfer. */
  transferred_ref?: string;
  /** Employee who performed the transfer (a successful upgrade). */
  transferred_by?: string;
  /** Employee who picked this client as their daily target. */
  target_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TargetClientLog {
  id: string;
  org_id: string;
  client_id: string;
  kind: "note" | "contact" | "transfer";
  contact_status?: string;
  satisfaction_result?: string;
  note?: string;
  author_name?: string;
  created_at: string;
}

export interface PendingDeal {
  id: string;
  org_id: string;
  sales_type: SalesType;
  client_name: string;
  client_phone?: string;
  deal_value: number;
  source?: string;
  stage?: string;
  plan?: string;
  assigned_rep_name?: string;
  notes?: string;
  submitter_name?: string;
  status: "pending" | "approved" | "rejected";
  reviewed_at?: string;
  reviewed_by?: string;
  created_at: string;
  updated_at: string;
}

export interface EmployeeTask {
  id: string;
  org_id: string;
  title: string;
  description?: string;
  task_type: "general" | "call" | "meeting" | "followup" | "renewal" | "support";
  priority: "low" | "medium" | "high" | "urgent";
  status: "pending" | "in_progress" | "completed" | "cancelled";
  assigned_to: string;
  assigned_to_name: string;
  assigned_by?: string;
  assigned_by_name?: string;
  due_date?: string;
  due_time?: string;
  start_date?: string;
  completed_at?: string;
  client_name?: string;
  client_phone?: string;
  entity_type?: "deal" | "renewal" | "ticket";
  entity_id?: string;
  notes?: string;
  completion_notes?: string;
  time_estimate?: number;
  time_started_at?: string;
  time_spent_minutes?: number;
  source_plan_idea_id?: string;
  created_at: string;
  updated_at: string;
}

// ─── MARKETING PLANS ─────────────────────────────────────────────────────────

export interface MarketingPlan {
  id: string;
  org_id: string;
  title: string;
  segment: string;
  related_product?: string;
  objective?: string;
  market_notes?: string;
  start_date?: string;
  end_date?: string;
  status: "draft" | "in_progress" | "done" | "archived";
  created_at: string;
  updated_at: string;
}

export interface PlanAxis {
  id: string;
  plan_id: string;
  title: string;
  description?: string;
  sort_order: number;
  created_at: string;
}

export interface PlanIdea {
  id: string;
  plan_id: string;
  axis_id?: string;
  content_type: "story" | "video" | "post" | "whatsapp" | "gift_card" | "other";
  title: string;
  description?: string;
  status: "idea" | "converted" | "done";
  created_at: string;
}

export interface GiftOffer {
  id: string;
  org_id: string;
  bundle_id?: string;
  client_name: string;
  client_phone?: string;
  entity_type: "renewal" | "deal";
  entity_id?: string;
  gift_title: string;
  gift_description?: string;
  gift_type: "discount" | "free_month" | "upgrade" | "custom";
  gift_value?: string;
  gift_emoji?: string;
  box_color?: string;
  status: "pending" | "opened" | "accepted" | "rejected";
  opened_at?: string;
  accepted_at?: string;
  rejected_at?: string;
  created_by?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface AcademyContent {
  id: string;
  org_id: string;
  section: "menu" | "reservations";
  title: string;
  content: string;
  sort_order: number;
  is_published: boolean;
  created_by?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface ProductFeature {
  id: string;
  org_id: string;
  section: "menu" | "reservations";
  category: string;
  title: string;
  description: string;
  marketing_text: string;
  icon: string;
  sort_order: number;
  created_by?: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface TrainingKnowledge {
  id: string;
  org_id: string;
  topic_key: string;
  topic_title: string;
  topic_prompt: string;
  product_knowledge: string;
  system_wrapper: string;
  updated_by?: string;
  created_at: string;
  updated_at: string;
}

export interface TrainingSessionLog {
  id: string;
  org_id: string;
  user_name: string;
  topic_key: string;
  topic_title: string;
  platform: string;
  status: "started" | "completed";
  message_count: number;
  started_at: string;
  completed_at?: string;
}

export interface LearningStage {
  id: string;
  org_id: string;
  stage_number: number;
  title: string;
  icon: string;
  color: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface LearningLesson {
  id: string;
  org_id: string;
  stage_id: string;
  lesson_key: string;
  title: string;
  duration: string;
  points: string[];
  task?: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface LearningQuiz {
  id: string;
  org_id: string;
  lesson_id: string;
  question: string;
  options: string[];
  correct_answer: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface DealKpiStage {
  id: string;
  deal_id: string;
  stage_number: number;
  stage_name: string;
  stage_weight: number;
  assigned_to?: string;
  assigned_name?: string;
  completed_at?: string;
  notes?: string;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  org_id: string;
  action: "create" | "update" | "delete";
  section: string;
  section_label: string;
  entity_id?: string;
  entity_title?: string;
  user_name?: string;
  details?: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Scheduled / routine tasks (AI agent)
// ---------------------------------------------------------------------------

export type ScheduledTaskActionType = "notify_underperformers" | "custom_message";
export type ScheduledTaskStatus = "active" | "paused" | "completed";
export type ScheduledTaskFrequency = "once" | "daily" | "weekly" | "monthly";

/** WHO the task reaches. */
export interface TaskAudience {
  kind: "underperformers" | "employees" | "phones" | "all_team";
  employee_ids?: string[];
  /** Employee names (resolved to phones by the executor — case-insensitive). */
  employee_names?: string[];
  phones?: string[];
  /** overall_score below this counts as underperforming (default 70). */
  threshold?: number;
  /** "current_month" or an explicit period. */
  period?: "current_month" | { month: number; year: number };
}

/** WHAT the task sends. `template` supports {name} {revenue} {target} {gap} {score}. */
export interface TaskMessage {
  template: string;
  include_image?: boolean;
  image_template?: "performance" | "announcement" | "reminder";
  link?: string;
}

export interface TaskActionConfig {
  audience: TaskAudience;
  message: TaskMessage;
  channel?: "whatsapp";
}

export interface ScheduledTask {
  id: string;
  org_id: string;
  title: string;
  description?: string | null;
  action_type: ScheduledTaskActionType;
  action_config: TaskActionConfig;
  status: ScheduledTaskStatus;
  frequency: ScheduledTaskFrequency;
  at_hour: number;
  at_minute: number;
  weekday?: number | null;
  day_of_month?: number | null;
  run_at?: string | null;
  timezone: string;
  next_run_at?: string | null;
  last_run_at?: string | null;
  run_count: number;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScheduledTaskRun {
  id: string;
  task_id: string;
  org_id: string;
  status: "running" | "success" | "partial" | "failed";
  started_at: string;
  finished_at?: string | null;
  recipients_total: number;
  recipients_sent: number;
  summary?: string | null;
  details?: {
    recipients?: { name?: string; phone: string; ok: boolean; error?: string }[];
    error?: string;
  } | null;
  created_at: string;
}

