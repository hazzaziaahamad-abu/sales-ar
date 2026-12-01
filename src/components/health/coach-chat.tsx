"use client";

import { useRef, useState } from "react";
import { Compass, Loader2, Send } from "lucide-react";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };
const SUGGESTIONS = ["وش أهم شي أسويه الحين؟", "ليش أأجل نفس المهمة؟", "كيف أمشي؟ وضعي اليوم؟"];

/** «اسأل المدرب» — مختصر وصريح، سياقه بيانات القسم فقط (/api/coach/chat). */
export function CoachChat() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const send = async (q: string) => {
    if (!q.trim() || busy) return;
    const next = [...msgs, { role: "user" as const, content: q.trim() }];
    setMsgs(next); setText(""); setBusy(true); setError(null);
    try {
      const r = await fetch("/api/coach/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "تعذّر الرد");
      setMsgs([...next, { role: "assistant", content: j.text }]);
      setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <section className="rounded-2xl border border-cyan-500/20 bg-card p-4">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between">
        <span className="flex items-center gap-2 text-base font-bold text-foreground"><Compass className="h-4 w-4 text-cyan-400" /> اسأل المدرب</span>
        <span className="text-xs text-muted-foreground">{open ? "إخفاء" : "افتح"}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-muted-foreground">مختصر وصريح، ويعرف بيانات هالقسم فقط. ما يعطي نصائح طبية.</p>
          {msgs.length === 0 && (
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:text-foreground">{s}</button>)}
            </div>
          )}
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {msgs.map((m, i) => (
              <div key={i} className={cn("whitespace-pre-line rounded-xl px-3 py-2 text-sm", m.role === "user" ? "ms-8 bg-violet-500/15 text-foreground" : "me-8 border border-cyan-500/20 bg-cyan-500/[0.06] text-foreground")}>{m.content}</div>
            ))}
            {busy && <div className="me-8 flex items-center gap-2 rounded-xl border border-cyan-500/20 px-3 py-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> يفكر…</div>}
            <div ref={end} />
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-2">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="اسأل…" aria-label="سؤال للمدرب"
              className="h-10 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring dark:bg-input/30" />
            <button type="submit" disabled={busy || !text.trim()} aria-label="إرسال" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-200 disabled:opacity-40"><Send className="h-4 w-4" /></button>
          </form>
        </div>
      )}
    </section>
  );
}
