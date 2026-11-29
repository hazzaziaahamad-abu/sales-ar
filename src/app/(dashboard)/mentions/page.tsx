"use client";

import { useEffect, useState } from "react";
import { AtSign, Gavel } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { fetchMentionNotifications, fetchPendingDecisionMentions, recordManagerDecision } from "@/lib/supabase/db";
import { Skeleton } from "@/components/ui/skeleton";
import { MentionAlertBanner, MENTIONS_UPDATED_EVENT, buildMentionUrl } from "@/components/mentions/mention-alert-banner";
import { useRouter } from "next/navigation";
import type { MentionNotification } from "@/types";

/**
 * «منشناتي» — تبويبان (البند 10):
 *  • «تحتاج قرار»: ملاحظات وسمها الموظف «🔔 يحتاج قرار المدير» — زر «تم القرار» يكتب القرار في سجل العميل ويُشعر الموظف.
 *  • «تحديثات»: باقي المنشنات (تم التذكير، لا يوجد رد…).
 */
export default function MentionsPage() {
  const { user, activeOrgId } = useAuth();
  const [mentions, setMentions] = useState<MentionNotification[]>([]);
  const [decisions, setDecisions] = useState<MentionNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"decisions" | "updates">("decisions");

  const userName = user?.name;
  const fetchBoth = (name: string) => Promise.all([fetchMentionNotifications(name), fetchPendingDecisionMentions(name)]);
  const reload = () => {
    if (!userName) return;
    fetchBoth(userName).then(([m, d]) => { setMentions(m); setDecisions(d); }).catch(console.error);
  };

  useEffect(() => {
    if (!userName) return;
    let alive = true;
    fetchBoth(userName)
      .then(([m, d]) => {
        if (!alive) return;
        setMentions(m);
        setDecisions(d);
        // لو ما فيه قرارات معلّقة نفتح على التحديثات
        if (d.length === 0) setTab("updates");
      })
      .catch(console.error)
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [userName, activeOrgId]);

  const updates = mentions.filter((m) => !(m.needs_decision && m.decision_status === "pending"));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-[14px] bg-amber-500/15 text-amber-400 flex items-center justify-center">
          <AtSign className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-foreground">منشناتي</h1>
          <p className="text-xs text-muted-foreground">كل من أشار إليك في سجل المتابعة</p>
        </div>
      </div>

      <div className="flex gap-1 rounded-xl bg-muted p-1">
        <button type="button" onClick={() => setTab("decisions")}
          className={`flex-1 rounded-lg py-1.5 text-sm font-bold ${tab === "decisions" ? "bg-card text-foreground" : "text-muted-foreground"}`}>
          🔔 تحتاج قرار {decisions.length > 0 && <span className="mr-1 rounded-full bg-red-500 px-1.5 text-[11px] text-white">{decisions.length}</span>}
        </button>
        <button type="button" onClick={() => setTab("updates")}
          className={`flex-1 rounded-lg py-1.5 text-sm font-bold ${tab === "updates" ? "bg-card text-foreground" : "text-muted-foreground"}`}>
          تحديثات ({updates.length})
        </button>
      </div>

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : tab === "decisions" ? (
        decisions.length === 0 ? (
          <div className="rounded-[14px] border border-border p-8 text-center text-sm text-muted-foreground">ما فيه قرارات معلّقة 👌</div>
        ) : (
          <div className="space-y-2">
            {decisions.map((d) => (
              <DecisionCard key={d.id} m={d} managerName={user?.name ?? "المدير"} onDone={() => { reload(); window.dispatchEvent(new Event(MENTIONS_UPDATED_EVENT)); }} />
            ))}
          </div>
        )
      ) : updates.length === 0 ? (
        <div className="rounded-[14px] border border-border p-8 text-center text-sm text-muted-foreground">ما فيه منشنات لك حالياً</div>
      ) : (
        <MentionAlertBanner key={updates[0]?.id} mentions={updates} onRefresh={() => {}} fullList />
      )}
    </div>
  );
}

function DecisionCard({ m, managerName, onDone }: { m: MentionNotification; managerName: string; onDone: () => void }) {
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const days = Math.floor((Date.now() - new Date(m.created_at).getTime()) / 86400000);

  const submit = async () => {
    setBusy(true); setError(null);
    try { await recordManagerDecision(m, text, managerName); onDone(); }
    catch (e) { setError(e instanceof Error ? e.message : "تعذّر الحفظ"); }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-[14px] border border-red-500/30 bg-red-500/[0.05] p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-red-500/15 px-2 py-0.5 font-bold text-red-400">{m.decision_type || "قرار"}</span>
        <span className="font-bold text-foreground">{m.author_name}</span>
        <span className="text-muted-foreground">على</span>
        <button type="button" className="font-semibold text-cyan hover:underline"
          onClick={() => buildMentionUrl({ entityType: m.entity_type, entityId: m.entity_id, entityName: m.entity_name, noteId: m.note_id }, user).then((u) => router.push(u))}>
          {m.entity_name}
        </button>
        <span className={`mr-auto ${days >= 1 ? "text-amber-400" : "text-muted-foreground"}`}>{days ? `منذ ${days} يوم` : "اليوم"}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm text-foreground">{m.note_text}</p>
      {open ? (
        <div className="space-y-1.5">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} autoFocus
            placeholder="القرار (مثال: موافق على خصم ١٠٪ بشرط الدفع اليوم)"
            className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm" />
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={submit} disabled={busy || !text.trim()} className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-white disabled:opacity-50">
              <Gavel className="h-3.5 w-3.5" /> {busy ? "…" : "اعتماد القرار"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted-foreground">إلغاء</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 px-3 py-1 text-xs font-bold text-emerald-400 hover:bg-emerald-500/10">
          <Gavel className="h-3.5 w-3.5" /> تم القرار
        </button>
      )}
    </div>
  );
}
