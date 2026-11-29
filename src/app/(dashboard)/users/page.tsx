"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import { Shield, Plus, Pencil, Trash2, ChevronDown, Link2, Share2, MessageCircle, Mail, Copy, Check, LogIn, Power, Eye as EyeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "@/components/layout/sidebar";

// Derive pages from sidebar nav items automatically + extra hidden pages
const ALL_PAGES = [
  ...NAV_ITEMS.filter((item) => !(item as { managerOnly?: boolean }).managerOnly).map((item) => ({ slug: item.slug, label: item.label })),
  // Pages not in sidebar but need permission control
  { slug: "sales-guide", label: "دليل المبيعات" },
  { slug: "agent", label: "المساعد الذكي" },
];

interface UserProfile {
  id: string;
  email: string;
  name: string;
  org_id: string;
  role_id: string;
  is_super_admin: boolean;
  extra_org_ids?: string[] | null;
  is_active?: boolean | null;
  /** البند 12: «مشرف — قراءة فقط» */
  is_read_only?: boolean | null;
  roles: { id: string; name: string; slug: string; allowed_pages: string[] };
  organizations: { name: string; name_ar: string };
}

export default function UsersPage() {
  const { user, orgs, impersonate } = useAuth();
  const router = useRouter();

  const enterAsUser = (u: UserProfile) => {
    impersonate({
      id: u.id,
      email: u.email,
      name: u.name,
      orgId: u.org_id,
      roleId: u.roles?.id || u.role_id,
      roleName: u.roles?.name || "",
      allowedPages: u.roles?.allowed_pages || [],
      isSuperAdmin: u.is_super_admin,
    });
    router.push("/dashboard");
  };

  // Redirect non-super-admin
  useEffect(() => {
    if (user && !user.isSuperAdmin) {
      router.replace("/dashboard");
    }
  }, [user, router]);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // User dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userPassword, setUserPassword] = useState("");
  const [userOrgId, setUserOrgId] = useState("");
  const [userExtraOrgs, setUserExtraOrgs] = useState<string[]>([]);
  const [userPages, setUserPages] = useState<string[]>(["dashboard"]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // Delete dialog
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Expanded user (to show pages inline)
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  // Share menu
  const [shareMenuId, setShareMenuId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const getLoginUrl = () => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/login`;
  };

  const buildShareText = (u: UserProfile) => {
    const url = getLoginUrl();
    return `مرحباً ${u.name}،\n\nيمكنك الدخول إلى لوحة التحكم من الرابط التالي:\n${url}\n\nبيانات الدخول:\n📧 البريد: ${u.email}\n\nفي حال نسيت كلمة المرور تواصل مع المدير.`;
  };

  const shareWhatsApp = (u: UserProfile) => {
    window.open(`https://wa.me/?text=${encodeURIComponent(buildShareText(u))}`, "_blank");
    setShareMenuId(null);
  };

  const shareEmail = (u: UserProfile) => {
    const subject = `دعوة للدخول إلى لوحة التحكم`;
    window.open(`mailto:${u.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(buildShareText(u))}`, "_blank");
    setShareMenuId(null);
  };

  const copyLink = (u: UserProfile) => {
    navigator.clipboard.writeText(buildShareText(u));
    setCopiedId(u.id);
    setTimeout(() => setCopiedId(null), 2000);
    setShareMenuId(null);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/users");
    if (res.ok) setUsers(await res.json());
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user?.isSuperAdmin) fetchData();
  }, [user, fetchData]);

  function openDialog(u?: UserProfile) {
    setFormError("");
    if (u) {
      setEditingUser(u);
      setUserName(u.name);
      setUserEmail(u.email);
      setUserPassword("");
      setUserOrgId(u.org_id);
      setUserExtraOrgs(u.extra_org_ids ?? []);
      setUserPages(u.roles?.allowed_pages || ["dashboard"]);
    } else {
      setEditingUser(null);
      setUserName("");
      setUserEmail("");
      setUserPassword("");
      setUserOrgId(orgs[0]?.id || "");
      setUserExtraOrgs([]);
      setUserPages(["dashboard"]);
    }
    setDialogOpen(true);
  }

  async function saveUser() {
    setSaving(true);
    setFormError("");

    const body: Record<string, unknown> = {
      name: userName,
      email: userEmail,
      org_id: userOrgId,
      extra_org_ids: userExtraOrgs.filter((id) => id !== userOrgId),
      allowed_pages: userPages,
    };

    if (!editingUser) {
      body.password = userPassword;
    } else if (userPassword) {
      body.password = userPassword;
    }

    const url = editingUser ? `/api/users/${editingUser.id}` : "/api/users";
    const method = editingUser ? "PATCH" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      setDialogOpen(false);
      fetchData();
    } else {
      const data = await res.json().catch(() => ({}));
      setFormError(data.error || "حدث خطأ أثناء الحفظ");
    }
    setSaving(false);
  }

  // إيقاف/تفعيل حساب الموظف
  const [togglingId, setTogglingId] = useState<string | null>(null);
  async function toggleActive(u: UserProfile) {
    const active = u.is_active !== false;
    if (active && !window.confirm(`إيقاف حساب ${u.name}؟ ما راح يقدر يدخل المنصة لين تفعّله مرة ثانية.`)) return;
    setTogglingId(u.id);
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !active }),
    });
    if (res.ok) fetchData();
    else window.alert((await res.json().catch(() => ({}))).error || "تعذّر تغيير حالة الحساب");
    setTogglingId(null);
  }

  // البند 12: تحويل الحساب إلى «مشرف — قراءة فقط» (أو إرجاعه عادي)
  async function toggleReadOnly(u: UserProfile) {
    const next = !u.is_read_only;
    if (next && !window.confirm(`تحويل ${u.name} إلى «مشرف — قراءة فقط»؟ يشوف الصفحات المسموحة له بدون أي صلاحية تعديل.`)) return;
    setTogglingId(u.id);
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_read_only: next }),
    });
    if (res.ok) fetchData();
    else window.alert((await res.json().catch(() => ({}))).error || "تعذّر تغيير نوع الحساب");
    setTogglingId(null);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await fetch(`/api/users/${deleteTarget.id}`, { method: "DELETE" });
    if (res.ok) {
      setDeleteOpen(false);
      setDeleteTarget(null);
      fetchData();
    }
    setDeleting(false);
  }

  function togglePage(slug: string) {
    setUserPages((prev) =>
      prev.includes(slug) ? prev.filter((p) => p !== slug) : [...prev, slug]
    );
  }

  function getPageLabel(slug: string) {
    return ALL_PAGES.find((p) => p.slug === slug)?.label || slug;
  }

  if (!user?.isSuperAdmin) return null;

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-dim">
            <Shield className="w-5 h-5 text-cyan" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-foreground">إدارة المستخدمين</h2>
            <p className="text-sm text-muted-foreground">إنشاء المستخدمين وتحديد صلاحياتهم</p>
          </div>
        </div>
        <Button onClick={() => openDialog()}>
          <Plus className="w-4 h-4 ml-1.5" />
          مستخدم جديد
        </Button>
      </div>

      {/* Users list */}
      <div className="rounded-2xl border border-border bg-white/[0.02] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground text-sm">جاري التحميل...</div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground text-sm">لا يوجد مستخدمون</div>
        ) : (
          <div className="divide-y divide-white/6">
            {users.map((u) => {
              const isExpanded = expandedUserId === u.id;
              const pages = u.roles?.allowed_pages || [];
              return (
                <div key={u.id}>
                  <div
                    className="flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-3 hover:bg-white/[0.02] transition-colors cursor-pointer"
                    onClick={() => setExpandedUserId(isExpanded ? null : u.id)}
                  >
                    <div className="w-9 h-9 rounded-[14px] bg-cyan-dim flex items-center justify-center text-cyan text-xs font-bold ring-1 ring-cyan/20 shrink-0">
                      {u.name?.[0] || "?"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-foreground">{u.name}</p>
                        {u.is_super_admin && (
                          <Badge variant="outline" className="text-[12px] border-cyan/30 text-cyan">مدير عام</Badge>
                        )}
                        {u.is_active === false && (
                          <Badge variant="outline" className="text-[12px] border-red-500/30 text-red-400">موقوف</Badge>
                        )}
                        {u.is_read_only && (
                          <Badge variant="outline" className="text-[12px] border-sky-500/30 text-sky-400">مشرف — قراءة فقط</Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-[13px] text-muted-foreground">{u.email}</span>
                        <span className="text-white/10 hidden sm:inline">·</span>
                        <span className="text-[13px] text-muted-foreground hidden sm:inline">{u.organizations?.name_ar}</span>
                        <span className="text-white/10 hidden sm:inline">·</span>
                        <span className="text-[13px] text-cyan/70 hidden sm:inline">
                          {u.is_super_admin ? "كل الصفحات" : `${pages.length} صفحة`}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="relative">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShareMenuId(shareMenuId === u.id ? null : u.id);
                          }}
                          title="مشاركة رابط الدخول"
                        >
                          {copiedId === u.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5 text-indigo-400" />}
                        </Button>
                        {shareMenuId === u.id && (
                          <div className="absolute left-0 top-full mt-1 z-50 bg-card border border-border rounded-xl shadow-lg overflow-hidden min-w-[170px]" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => shareWhatsApp(u)}
                              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-foreground hover:bg-white/[0.06] transition-colors"
                            >
                              <MessageCircle className="w-4 h-4 text-emerald-400" />
                              واتساب
                            </button>
                            <button
                              onClick={() => shareEmail(u)}
                              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-foreground hover:bg-white/[0.06] transition-colors"
                            >
                              <Mail className="w-4 h-4 text-blue-400" />
                              بريد إلكتروني
                            </button>
                            <button
                              onClick={() => copyLink(u)}
                              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-foreground hover:bg-white/[0.06] transition-colors"
                            >
                              <Copy className="w-4 h-4 text-gray-400" />
                              نسخ الرسالة
                            </button>
                          </div>
                        )}
                      </div>
                      {u.id !== user?.id && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title={`الدخول كـ ${u.name} (عرض)`}
                          onClick={(e) => { e.stopPropagation(); enterAsUser(u); }}
                        >
                          <LogIn className="w-3.5 h-3.5 text-amber-400" />
                        </Button>
                      )}
                      {u.id !== user?.id && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={togglingId === u.id}
                          title={u.is_active === false ? "تفعيل الحساب" : "إيقاف الحساب"}
                          onClick={(e) => { e.stopPropagation(); toggleActive(u); }}
                        >
                          <Power className={cn("w-3.5 h-3.5", u.is_active === false ? "text-emerald-400" : "text-red-400")} />
                        </Button>
                      )}
                      {u.id !== user?.id && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={togglingId === u.id}
                          title={u.is_read_only ? "إرجاع الحساب عادي (يقدر يعدّل)" : "تحويل إلى مشرف — قراءة فقط"}
                          onClick={(e) => { e.stopPropagation(); toggleReadOnly(u); }}
                        >
                          <EyeIcon className={cn("w-3.5 h-3.5", u.is_read_only ? "text-sky-400" : "text-muted-foreground")} />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon-sm" onClick={(e) => { e.stopPropagation(); openDialog(u); }}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      {u.id !== user?.id && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget({ id: u.id, name: u.name });
                            setDeleteOpen(true);
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-400" />
                        </Button>
                      )}
                      <ChevronDown className={cn("w-4 h-4 text-muted-foreground transition-transform mr-1", isExpanded && "rotate-180")} />
                    </div>
                  </div>

                  {/* Expanded: show page permissions */}
                  {isExpanded && (
                    <div className="px-4 sm:px-5 pb-3 pt-0 space-y-2">
                      {/* Login link */}
                      <div className="rounded-[14px] bg-indigo-500/5 border border-indigo-500/15 p-3 flex items-center gap-3">
                        <Link2 className="w-4 h-4 text-indigo-400 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] text-muted-foreground mb-0.5">رابط الدخول</p>
                          <p className="text-xs text-indigo-300 truncate" dir="ltr">{getLoginUrl()}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => copyLink(u)}
                            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                            title="نسخ"
                          >
                            {copiedId === u.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            onClick={() => shareWhatsApp(u)}
                            className="p-1.5 rounded-lg hover:bg-emerald-500/10 text-gray-400 hover:text-emerald-400 transition-colors"
                            title="واتساب"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => shareEmail(u)}
                            className="p-1.5 rounded-lg hover:bg-blue-500/10 text-gray-400 hover:text-blue-400 transition-colors"
                            title="إيميل"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="rounded-[14px] bg-white/[0.02] border border-border p-3">
                        <p className="text-[13px] text-muted-foreground mb-2">الصفحات المسموح بها:</p>
                        {u.is_super_admin ? (
                          <p className="text-xs text-cyan">كل الصفحات (مدير عام)</p>
                        ) : pages.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {pages.map((slug) => (
                              <span
                                key={slug}
                                className="text-[13px] bg-cyan/10 text-cyan border border-cyan/20 rounded-lg px-2 py-1"
                              >
                                {getPageLabel(slug)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">لا توجد صلاحيات</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ============ USER DIALOG ============ */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingUser ? "تعديل المستخدم" : "مستخدم جديد"}</DialogTitle>
            <DialogDescription>
              {editingUser ? "تعديل بيانات المستخدم وصلاحياته" : "إنشاء مستخدم جديد وتحديد الصفحات المسموح بها"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>الاسم</Label>
              <Input
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="اسم المستخدم"
              />
            </div>

            <div className="space-y-1.5">
              <Label>البريد الإلكتروني</Label>
              <Input
                type="email"
                dir="ltr"
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                placeholder="user@example.com"
              />
            </div>

            <div className="space-y-1.5">
              <Label>{editingUser ? "كلمة المرور الجديدة" : "كلمة المرور"}</Label>
              <Input
                type="password"
                dir="ltr"
                value={userPassword}
                onChange={(e) => setUserPassword(e.target.value)}
                placeholder={editingUser ? "اتركها فارغة إذا لا تريد التغيير" : "••••••••"}
              />
              {editingUser && (
                <p className="text-[12px] text-muted-foreground">اتركها فارغة إذا لا تريد تغيير كلمة المرور</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>المنظمة</Label>
              <Select value={userOrgId} onValueChange={(v) => v && setUserOrgId(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="اختر المنظمة">
                    {orgs.find((o) => o.id === userOrgId)?.nameAr || "اختر المنظمة"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {orgs.map((o) => (
                    <SelectItem key={o.id} value={o.id}>{o.nameAr}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* منظمات إضافية: يقدر يتنقّل لها من القائمة الجانبية */}
            {orgs.some((o) => o.id !== userOrgId) && (
              <div className="space-y-1.5">
                <Label>منظمات إضافية يقدر يفتحها</Label>
                <div className="flex flex-wrap gap-2">
                  {orgs.filter((o) => o.id !== userOrgId).map((o) => {
                    const on = userExtraOrgs.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setUserExtraOrgs((prev) => (on ? prev.filter((x) => x !== o.id) : [...prev, o.id]))}
                        className={cn(
                          "flex items-center gap-1.5 rounded-[14px] border px-3 py-2 text-xs font-medium transition-all",
                          on ? "bg-cyan/15 border-cyan/30 text-cyan" : "bg-white/[0.02] border-border text-muted-foreground hover:bg-white/[0.04]"
                        )}
                      >
                        {on && <Check className="w-3.5 h-3.5" />}
                        {o.nameAr}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Page permissions — directly in user dialog */}
            <div className="space-y-2">
              <Label>الصفحات المسموح بها</Label>
              <div className="grid grid-cols-3 gap-2">
                {ALL_PAGES.map((page) => (
                  <button
                    key={page.slug}
                    type="button"
                    onClick={() => togglePage(page.slug)}
                    className={cn(
                      "rounded-[14px] border px-2.5 py-2 text-xs font-medium transition-all text-right",
                      userPages.includes(page.slug)
                        ? "bg-cyan/15 border-cyan/30 text-cyan"
                        : "bg-white/[0.02] border-border text-muted-foreground hover:bg-white/[0.04]"
                    )}
                  >
                    {page.label}
                  </button>
                ))}
              </div>
              <p className="text-[12px] text-muted-foreground">
                المستخدم سيتمكن فقط من رؤية الصفحات المحددة
              </p>
            </div>

            {formError && (
              <p className="text-sm text-red-400 bg-red-500/10 rounded-[14px] px-3 py-2 border border-red-500/20">
                {formError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              onClick={saveUser}
              disabled={saving || !userName || !userEmail || !userOrgId || userPages.length === 0 || (!editingUser && !userPassword)}
            >
              {saving ? "جاري الحفظ..." : editingUser ? "حفظ التعديلات" : "إنشاء المستخدم"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============ DELETE DIALOG ============ */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>تأكيد الحذف</DialogTitle>
            <DialogDescription>
              هل أنت متأكد من حذف المستخدم &quot;{deleteTarget?.name}&quot;؟
              لا يمكن التراجع عن هذا الإجراء.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>إلغاء</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? "جاري الحذف..." : "حذف"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
