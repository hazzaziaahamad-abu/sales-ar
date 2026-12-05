"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Target } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { FocusDesk } from "@/components/focus-desk/focus-desk";
import { ManagerChecksBar } from "@/components/focus-desk/manager-checks";

/**
 * «مكتب الإنجاز» — قائمة مهام شخصية للمالك: شريط جانبي ← سحب للمنتصف ← جلسة تركيز.
 * الحماية: superOnly في القائمة + SUPER_ONLY_SLUGS في التخطيط + هنا + الـAPI (isSuperAdmin).
 */
export default function FocusDeskPage() {
  const { user, isImpersonating, loading } = useAuth();
  const router = useRouter();
  const isOwner = !!user?.isSuperAdmin && !isImpersonating;

  useEffect(() => {
    if (!loading && !isOwner) router.replace("/my-day");
  }, [loading, isOwner, router]);

  if (loading || !isOwner) return null;
  return (
    <div className="max-w-6xl mx-auto pb-16 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-orange-500/15 border border-orange-400/30 flex items-center justify-center">
          <Target className="w-5 h-5 text-orange-300" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-foreground">مكتب الإنجاز</h1>
          <p className="text-xs text-muted-foreground">حط مهامك على الجنب، واسحب وحدة للمنتصف وركّز عليها لين تخلص.</p>
        </div>
      </div>
      <ManagerChecksBar />
      <FocusDesk />
    </div>
  );
}
