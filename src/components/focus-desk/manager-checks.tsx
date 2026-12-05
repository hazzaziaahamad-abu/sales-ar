"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, Loader2, Plus, RotateCw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * «المراجعات الدورية» 🔁 — بار أعلى «مكتب الإنجاز» لمهام دائمة تتكرر مراجعتها
 * (صلاحية الدومينات، رصيد الرسائل، شهادة https…). كل وحدة لها مدة، ولونها حسب حالتها:
 * أحمر متأخرة · أصفر اليوم/بكرة · أخضر باقي لها. «راجعت ✓» يصفّر العدّاد.
 */

export interface ManagerCheck {
  id: string;
  title: string;
  every_days: number;
  link: string;
  last_checked_at: string | null;
  last_note: string;
  sort_order: number;
  created_at: string;
}

const DAY = 86_400_000;
const num = (n: number) => n.toLocaleString("ar-SA");
const EVERY_PRESETS: { days: number; label: string }[] = [
  { days: 1, label: "يومياً" },
  { days: 7, label: "أسبوعياً" },
  { days: 14, label: "كل أسبوعين" },
  { days: 30, label: "شهرياً" },
  { days: 90, label: "كل ٣ شهور" },
];
const SUGGESTIONS: { title: string; every_days: number }[] = [
  { title: "صلاحية الدومينات", every_days: 30 },
  { title: "رصيد الرسائل النصية", every_days: 7 },
  { title: "دومين menuspages (https)", every_days: 7 },
];

const everyLabel = (d: number) => EVERY_PRESETS.find((p) => p.days === d)?.label ?? `كل ${num(d)} يوم`;
const daysWord = (n: number) => (n === 1 ? "يوم" : n === 2 ? "يومين" : `${num(n)} أيام`);

type Status = { tone: "late" | "soon" | "ok"; label: string; rank: number };
function statusOf(c: ManagerCheck, now: number): Status {
  if (!c.last_checked_at) return { tone: "late", label: "ما رُوجعت", rank: -1e9 };
  const due = new Date(c.last_checked_at).getTime() + c.every_days * DAY;
  const left = due - now;
  if (left <= 0) {
    const late = Math.floor(-left / DAY);
    return { tone: "late", label: late === 0 ? "مستحقة الحين" : `متأخرة ${daysWord(late)}`, rank: left };
  }
  const days = Math.ceil(left / DAY);
  if (days <= 1) return { tone: "soon", label: "مستحقة بكرة", rank: left };
  return { tone: days <= 2 ? "soon" : "ok", label: `بعد ${daysWord(days)}`, rank: left };
}
const TONE = {
  late: { chip: "border-red-400/40 bg-red-500/10", dot: "bg-red-400", text: "text-red-300" },
  soon: { chip: "border-amber-400/40 bg-amber-500/10", dot: "bg-amber-400", text: "text-amber-300" },
  ok: { chip: "border-emerald-400/25 bg-emerald-500/[0.06]", dot: "bg-emerald-400", text: "text-emerald-300" },
};
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("ar-SA", { timeZone: "Asia/Riyadh", day: "numeric", month: "short" });

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "تعذّر الاتصال");
  return json as T;
}

export function ManagerChecksBar() {
  const [checks, setChecks] = useState<ManagerCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [openId, setOpenId] = useState<string | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { checks } = await api<{ checks: ManagerCheck[] }>("/api/manager-checks");
      setChecks(checks);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  // تحديث الحالات كل دقيقة (لو الصفحة مفتوحة طويلاً)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const sorted = useMemo(
    () => checks.map((c) => ({ c, s: statusOf(c, now) })).sort((a, b) => a.s.rank - b.s.rank),
    [checks, now],
  );
  const lateCount = sorted.filter((x) => x.s.tone === "late").length;

  const upsert = (c: ManagerCheck) => setChecks((p) => (p.some((x) => x.id === c.id) ? p.map((x) => (x.id === c.id ? c : x)) : [...p, c]));
  const quickCheck = async (c: ManagerCheck) => {
    setBusyId(c.id);
    try {
      const { check } = await api<{ check: ManagerCheck }>(`/api/manager-checks/${c.id}`, { method: "PATCH", body: JSON.stringify({ checked: true }) });
      upsert(check);
      setNow(Date.now());
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const opened = openId && openId !== "new" ? checks.find((c) => c.id === openId) ?? null : null;

  return (
    <div className="rounded-3xl glass-surface border border-border p-3 sm:p-4 space-y-3" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <RotateCw className="w-4 h-4 text-violet-300" />
          <h2 className="font-extrabold text-foreground text-sm sm:text-base">مراجعات دورية</h2>
          {lateCount > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-400/30">
              {num(lateCount)} مستحقة
            </span>
          )}
        </div>
        <button onClick={() => setOpenId("new")} className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground">
          <Plus className="w-3.5 h-3.5" /> إضافة
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-3"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
      ) : error ? (
        <p className="text-sm text-red-300 text-center py-2">{error}</p>
      ) : checks.length === 0 ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">مهام دائمة تحتاج تتطمن عليها كل فترة. أضف من الاقتراحات أو اكتب وحدة:</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <SuggestionChip key={s.title} s={s} onAdded={upsert} />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 snap-x">
          {sorted.map(({ c, s }) => {
            const t = TONE[s.tone];
            return (
              <div key={c.id} className={cn("snap-start shrink-0 flex items-center gap-2 rounded-2xl border pr-3 pl-1.5 py-1.5 min-w-[180px] max-w-[260px]", t.chip)}>
                <button onClick={() => setOpenId(c.id)} className="flex-1 min-w-0 text-right">
                  <p className="text-sm font-bold text-foreground truncate">{c.title}</p>
                  <p className={cn("text-[11px] font-semibold flex items-center gap-1.5", t.text)}>
                    <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", t.dot)} />
                    <span className="truncate">{s.label} · {everyLabel(c.every_days)}</span>
                  </p>
                </button>
                <button title="راجعت" onClick={() => quickCheck(c)} disabled={busyId === c.id}
                  className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-white/[0.06] text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50">
                  {busyId === c.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" strokeWidth={3} />}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {openId && (
        <CheckDialog
          check={opened}
          onClose={() => setOpenId(null)}
          onSaved={(c) => { upsert(c); setNow(Date.now()); setOpenId(null); }}
          onDeleted={(id) => { setChecks((p) => p.filter((x) => x.id !== id)); setOpenId(null); }}
        />
      )}
    </div>
  );
}

function SuggestionChip({ s, onAdded }: { s: { title: string; every_days: number }; onAdded: (c: ManagerCheck) => void }) {
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const { check } = await api<{ check: ManagerCheck }>("/api/manager-checks", { method: "POST", body: JSON.stringify(s) });
      onAdded(check);
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <button onClick={add} disabled={busy}
      className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border border-dashed border-violet-400/40 text-violet-200 hover:bg-violet-500/10 disabled:opacity-50">
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
      {s.title} <span className="text-muted-foreground font-normal">· {everyLabel(s.every_days)}</span>
    </button>
  );
}

/** نافذة المراجعة: «راجعت» مع ملاحظة، أو تعديل الاسم/المدة/الرابط، أو حذف. check = null ← إضافة جديدة. */
function CheckDialog({ check, onClose, onSaved, onDeleted }: {
  check: ManagerCheck | null;
  onClose: () => void;
  onSaved: (c: ManagerCheck) => void;
  onDeleted: (id: string) => void;
}) {
  const isNew = !check;
  const [title, setTitle] = useState(check?.title ?? "");
  const [every, setEvery] = useState(check?.every_days ?? 7);
  const [link, setLink] = useState(check?.link ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"check" | "save" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const edited = !isNew && (title.trim() !== check.title || every !== check.every_days || link.trim() !== check.link);
  const fields = { title, every_days: every, link };

  const run = async (kind: "check" | "save" | "delete") => {
    if (kind === "delete" && !confirm(`حذف «${check!.title}» من المراجعات؟`)) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "delete") {
        await api(`/api/manager-checks/${check!.id}`, { method: "DELETE" });
        onDeleted(check!.id);
        return;
      }
      if (isNew) {
        const { check: c } = await api<{ check: ManagerCheck }>("/api/manager-checks", { method: "POST", body: JSON.stringify(fields) });
        onSaved(c);
        return;
      }
      const body = kind === "check" ? { ...(edited ? fields : {}), checked: true, note } : fields;
      const { check: c } = await api<{ check: ManagerCheck }>(`/api/manager-checks/${check!.id}`, { method: "PATCH", body: JSON.stringify(body) });
      onSaved(c);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[250] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md p-3" onClick={onClose}>
      <div className="w-full max-w-md rounded-3xl glass-surface border border-border p-5 space-y-4 hover:translate-y-0 text-right animate-in slide-in-from-bottom-4"
        dir="rtl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-muted-foreground">🔁 مراجعة دورية</p>
            <p className="text-lg font-extrabold text-foreground leading-snug break-words">{isNew ? "مراجعة جديدة" : check.title}</p>
            {!isNew && (
              <p className="text-xs text-muted-foreground mt-1">
                {check.last_checked_at ? `آخر مراجعة: ${fmtDate(check.last_checked_at)}` : "ما رُوجعت للحين"}
                {check.last_note ? ` — ${check.last_note}` : ""}
              </p>
            )}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
        </div>

        {!isNew && check.link && (
          <a href={check.link} target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 w-full py-2 rounded-full border border-violet-400/30 text-violet-200 text-sm font-bold hover:bg-violet-500/10">
            <ExternalLink className="w-4 h-4" /> افتح الرابط
          </a>
        )}

        {!isNew && (
          <div className="space-y-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
              placeholder="ملاحظة (اختياري) — مثلاً: الرصيد ١٢٠٠ رسالة، تنتهي ٢٠٢٧/٣"
              className="w-full rounded-xl border border-border bg-white/[0.03] px-3 py-2 text-sm focus:outline-none focus:border-emerald-400/60" />
            <button onClick={() => run("check")} disabled={!!busy}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-full text-base font-extrabold bg-emerald-500 text-white hover:bg-emerald-400 disabled:opacity-60">
              {busy === "check" ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" strokeWidth={3} />} راجعت
            </button>
          </div>
        )}

        <div className={cn("space-y-3", !isNew && "pt-3 border-t border-border")}>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">الاسم</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus={isNew}
              placeholder="مثلاً: صلاحية الدومينات"
              className="w-full rounded-xl border border-border bg-white/[0.03] px-3 py-2 text-sm focus:outline-none focus:border-violet-400/60" />
          </label>
          <div className="space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">تتكرر</span>
            <div className="flex flex-wrap gap-1.5">
              {EVERY_PRESETS.map((p) => (
                <button key={p.days} onClick={() => setEvery(p.days)}
                  className={cn("px-3 py-1.5 rounded-full text-xs font-bold border transition",
                    every === p.days ? "bg-violet-500/20 text-violet-200 border-violet-400/50" : "border-border text-muted-foreground hover:text-foreground")}>
                  {p.label}
                </button>
              ))}
              <label className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-border text-xs text-muted-foreground">
                كل
                <input type="number" min={1} max={365} value={every} onChange={(e) => setEvery(Number(e.target.value) || 0)}
                  className="w-10 bg-transparent text-foreground font-bold text-center focus:outline-none" style={{ fontFamily: "system-ui, sans-serif" }} />
                يوم
              </label>
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-muted-foreground">رابط (اختياري)</span>
            <input value={link} onChange={(e) => setLink(e.target.value)} maxLength={500} dir="ltr"
              placeholder="https://…"
              className="w-full rounded-xl border border-border bg-white/[0.03] px-3 py-2 text-sm text-left focus:outline-none focus:border-violet-400/60" />
          </label>
        </div>

        {error && <p className="text-sm text-red-300">{error}</p>}

        <div className="flex items-center gap-2">
          {(isNew || edited) && (
            <button onClick={() => run("save")} disabled={!!busy || !title.trim() || every < 1 || every > 365}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-full text-sm font-extrabold bg-violet-500 text-white hover:bg-violet-400 disabled:opacity-50">
              {busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : isNew ? <Plus className="w-4 h-4" /> : <Check className="w-4 h-4" />}
              {isNew ? "أضف" : "حفظ التعديل"}
            </button>
          )}
          {!isNew && (
            <button onClick={() => run("delete")} disabled={!!busy}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-bold text-muted-foreground hover:text-red-300">
              {busy === "delete" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} حذف
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
