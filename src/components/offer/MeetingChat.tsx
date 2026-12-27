"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Headphones, Loader2, MapPin, MessageCircle, Send, Sparkles } from "lucide-react";
import ClientStartForm from "@/components/offer/ClientStartForm";
import { MENU_WHATSAPP_NUMBER, waLink } from "@/components/offer/OfferCta";
import { CHAPTER_LABEL, MAX_MESSAGE, handoffSummary, type Insights, type ChatMessage, type ChatOrder, type ChatView, type OfferTier } from "@/lib/meeting-agent";

export type ChatAction = { chapter?: string; tier?: string; calc?: Record<string, number> };

const fmt = (n: number) => n.toLocaleString("ar-SA-u-ca-gregory");
// نفس نقطة xl: تحتها اللوحة تغطي الصفحة، وفوقها ثابتة جنبها
const isWide = () => window.matchMedia("(min-width: 1280px)").matches;

/**
 * لوحة حوار جانبية بين العميل والمساعد الذكي داخل خطة الاجتماع.
 * الشاشات الكبيرة: عمود ثابت جنب الخطة · الجوال: لوحة تطلع من تحت.
 */
export default function MeetingChat({ token, onAction, onDockChange }: {
  token: string;
  onAction: (a: ChatAction) => void;
  onDockChange: (open: boolean) => void;
}) {
  const [view, setView] = useState<ChatView | null>(null);
  const [open, setOpen] = useState(true);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<OfferTier | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const api = `/api/public/client-meeting/${encodeURIComponent(token)}`;

  const load = useCallback(() =>
    fetch(`${api}/chat`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: ChatView | null) => { if (j?.available) setView(j); })
      .catch(() => { /* الخطة تكمل بدون محادثة */ }), [api]);
  useEffect(() => { load(); }, [load]);

  const shown = !!view && open;
  useEffect(() => { onDockChange(shown); }, [shown, onDockChange]);
  useEffect(() => () => onDockChange(false), [onDockChange]);

  const count = view?.messages.length ?? 0;
  const lastRole = view?.messages.at(-1)?.role;
  // رد المساعد يبدأ من أوله قدام العميل، عشان ما تغطيه البطاقة والأزرار اللي تحته
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const msg = el.querySelector<HTMLElement>("[data-last]");
    const top = lastRole === "agent" && !busy && msg
      ? el.scrollTop + msg.getBoundingClientRect().top - el.getBoundingClientRect().top - 12
      : el.scrollHeight;
    el.scrollTo({ top, behavior: "smooth" });
  }, [count, busy, shown, lastRole]);
  // المراجعة والتأكيد والخطأ تظهر في الآخر
  useEffect(() => {
    if (review || error || view?.order) listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [review, error, view?.order]);

  const post = useCallback(async (path: string, body: unknown) => {
    const r = await fetch(`${api}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "تعذّر الإرسال، جرّب مرة ثانية");
    return j;
  }, [api]);

  if (!view) return null;

  const append = (m: ChatMessage) => setView((v) => v && { ...v, messages: [...v.messages, m] });

  const send = async (value: string) => {
    const message = value.trim();
    if (!message || busy) return;
    setBusy(true); setError(null); setReview(null); setText("");
    append({ role: "client", text: message });
    try {
      const { message: reply, insights } = (await post("chat", { message })) as { message: ChatMessage; insights: Insights };
      append(reply);
      setView((v) => v && { ...v, insights });
      if (reply.calc || isWide()) onAction(isWide() ? reply : { calc: reply.calc });
    } catch (e) {
      // نرجّع الرسالة لمربع الكتابة عشان يعيد الإرسال
      setView((v) => v && { ...v, messages: v.messages.slice(0, -1) });
      setText(message);
      setError(e instanceof Error ? e.message : "تعذّر الإرسال");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (t: OfferTier) => {
    setBusy(true); setError(null);
    try {
      const { order } = (await post("order", { action: "confirm", tier: t.name })) as { order: ChatOrder };
      setView((v) => v && { ...v, order });
      setReview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر إرسال الطلب");
    } finally {
      setBusy(false);
    }
  };

  const callHuman = () => {
    // واتساب يفتح من الرابط نفسه، وهنا نبلّغ الموظف بس
    post("order", { action: "human" })
      .then(() => setView((v) => v && { ...v, human_requested: true }))
      .catch(() => {});
  };

  /** على الجوال: نقفل اللوحة عشان يشوف الجزء المقصود من الخطة. */
  const show = (m: ChatMessage) => {
    if (!isWide()) setOpen(false);
    onAction({ chapter: m.chapter, tier: m.tier });
  };

  const upgrade = view.kind === "upgrade";
  const last = view.messages.at(-1);
  const tierIdx = view.messages.findLastIndex((m) => !!m.tier);
  const lastTier = view.tiers.find((t) => t.name === view.messages[tierIdx]?.tier);
  // «اعتمد الباقة» و«كلم موظف» لها أزرار ثابتة، فما نكررها كردود جاهزة
  const quick = (last?.options ?? []).filter((o) => !/موظف/.test(o) && !(lastTier && /^(اعتمد|أعتمد|أكد|أؤكد)/.test(o)));
  const summary = view.registered
    ? handoffSummary({ name: view.client_name, ticket: view.ticket_number, plan: view.current_plan, insights: view.insights, messages: view.messages, order: view.order })
    : "";
  const waHref = waLink(`السلام عليكم، تحاورت مع المساعد الذكي في قائمة الطلبات وأبغى أكمل مع موظف.${summary ? `\n\nملخص النقاش:\n${summary}` : ""}`, MENU_WHATSAPP_NUMBER);

  if (!open) {
    return (
      <button
        type="button" onClick={() => setOpen(true)}
        className="mp-noprint fixed bottom-20 left-4 z-[55] flex items-center gap-2 rounded-full px-5 py-3.5 text-sm font-extrabold text-white shadow-2xl"
        style={{ background: "linear-gradient(135deg, var(--acc), var(--acc-deep))" }}
      >
        <MessageCircle size={18} /> كمّل الحوار
      </button>
    );
  }

  return (
    <aside
      aria-label="محادثة المساعد الذكي"
      className="mp-noprint fixed inset-x-0 bottom-0 z-[55] flex h-[72dvh] flex-col overflow-hidden rounded-t-3xl border border-[var(--line)] shadow-2xl sm:left-4 sm:right-auto sm:w-[400px] xl:inset-y-0 xl:left-0 xl:h-auto xl:w-[380px] xl:rounded-none xl:border-y-0 xl:border-l-0 xl:shadow-none"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-white" style={{ background: "linear-gradient(135deg, var(--acc), var(--acc-deep))" }}>
          <Sparkles size={18} />
        </span>
        <div className="min-w-0 flex-1 whitespace-nowrap leading-tight">
          <div className="text-sm font-black text-[var(--ink)]">المساعد الذكي</div>
          <div className="text-[11px] text-[var(--muted)]">{view.ticket_number ? `تذكرتك رقم ${view.ticket_number}` : upgrade ? "نطوّر اشتراكك معك" : "نرتّب باقتك معك"}</div>
        </div>
        <a href={waHref} target="_blank" rel="noopener noreferrer" onClick={callHuman}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line-strong)] px-3 py-2 text-xs font-bold text-[var(--body)] hover:bg-[var(--hover)]">
          <Headphones size={14} /> كلّم موظف
        </a>
        <button type="button" onClick={() => setOpen(false)} aria-label="إخفاء المحادثة"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]">
          <ChevronDown size={18} />
        </button>
      </div>

      {!view.registered && (
        <div className="flex-1 overflow-y-auto px-4 py-5">
          <h3 className="text-lg font-black text-[var(--ink)]">حياك الله 👋</h3>
          <p className="mb-5 mt-1 text-sm leading-relaxed text-[var(--muted)]">اكتب بيانات محلك ونبدأ. نفتح لك تذكرة باسمك عشان نتابع معك.</p>
          <ClientStartForm action={`${api}/register`} initialName={view.client_name} onDone={load} />
        </div>
      )}

      {view.registered && <><div ref={listRef} role="log" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
        {view.messages.map((m, i) => (
          <div key={i} data-last={i === count - 1 ? "" : undefined} className={m.role === "client" ? "flex justify-end" : "space-y-2"}>
            <div
              className={`w-fit max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${m.role === "client" ? "rounded-bl-md text-white" : "rounded-br-md border font-medium text-[var(--ink)]"}`}
              style={m.role === "client" ? { background: "var(--acc)" } : {
                background: "color-mix(in srgb, var(--acc) 14%, var(--bg))", borderColor: "color-mix(in srgb, var(--acc) 35%, transparent)",
              }}
            >
              {m.text}
            </div>
            {m.role === "agent" && m.chapter && !m.tier && (
              <button type="button" onClick={() => show(m)} className="flex items-center gap-1.5 text-xs font-bold hover:underline" style={{ color: "var(--acc)" }}>
                <MapPin size={13} /> شوف «{CHAPTER_LABEL[m.chapter]}» في الخطة
              </button>
            )}
            {i === count - 1 && !busy && m.role === "agent" && /موظف/.test([m.text, ...(m.options ?? [])].join(" ")) && (
              <a href={waHref} target="_blank" rel="noopener noreferrer" onClick={callHuman}
                className="flex w-fit items-center gap-2 rounded-full px-5 py-2.5 text-sm font-extrabold text-white" style={{ background: "#15803d" }}>
                <Headphones size={16} /> كلّم موظف مع ملخص النقاش
              </a>
            )}
            {i === tierIdx && lastTier && !view.order && !review && (
              <TierCard tier={lastTier} currentPlan={view.current_plan} disabled={busy}
                onChoose={() => { setError(null); setReview(lastTier); }} onShow={() => show(m)} />
            )}
          </div>
        ))}

        {last?.role === "agent" && !busy && !review && !view.order && quick.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quick.map((o) => (
              <button key={o} type="button" onClick={() => send(o)}
                className="rounded-full border px-4 py-2 text-sm font-bold transition-colors hover:bg-[var(--hover)]"
                style={{ borderColor: "var(--acc)", color: "var(--acc)" }}>
                {o}
              </button>
            ))}
          </div>
        )}

        {busy && !review && (
          <div className="flex w-fit items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--muted)]">
            <Loader2 size={14} className="animate-spin" /> يكتب…
          </div>
        )}

        {review && !view.order && (
          <div className="rounded-3xl border-2 bg-[var(--surface)] p-4" style={{ borderColor: "var(--acc)" }}>
            <div className="mb-2 text-sm font-black text-[var(--ink)]">راجع طلبك قبل التأكيد</div>
            {[
              ["الطلب", upgrade ? "ترقية الاشتراك" : "اشتراك جديد"],
              ...(view.current_plan ? [["باقتك الحالية", view.current_plan]] : []),
              ["الباقة", review.name],
              ["السعر", `${fmt(review.price)} ${review.period}`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-[var(--line)] py-2 text-sm">
                <span className="text-[var(--muted)]">{k}</span><b className="text-[var(--ink)]">{v}</b>
              </div>
            ))}
            <p className="my-3 text-xs leading-relaxed text-[var(--muted)]">
              التأكيد يرسل طلبك للموظف، وما ينسحب منك أي مبلغ. بيتواصل معك للمراجعة والدفع{upgrade ? " وتأكيد المبلغ النهائي للترقية" : ""}.
            </p>
            <button type="button" disabled={busy} onClick={() => confirm(review)}
              className="flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-extrabold text-white disabled:opacity-60" style={{ background: "#15803d" }}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} {upgrade ? "أؤكد طلب الترقية" : "أؤكد طلب الاشتراك"}
            </button>
            <button type="button" disabled={busy} onClick={() => setReview(null)} className="mt-1 w-full py-2 text-xs font-bold text-[var(--muted)]">رجوع للحوار</button>
          </div>
        )}

        {view.order && (
          <div className="rounded-3xl border p-4 text-center" style={{ borderColor: "#15803d66", background: "#15803d14" }}>
            <span className="mx-auto grid h-11 w-11 place-items-center rounded-full text-white" style={{ background: "#15803d" }}><Check size={20} /></span>
            <div className="mt-2 text-base font-black text-[var(--ink)]">وصلنا طلبك 🎉</div>
            <p className="mt-1 text-sm leading-relaxed text-[var(--body)]">
              باقة {view.order.tier} — {fmt(view.order.price)} {view.order.period}. الموظف بيراجع الطلب ويتواصل معك لإكمال الدفع.{view.ticket_number ? ` رقم تذكرتك ${view.ticket_number}.` : ""}
            </p>
          </div>
        )}

        {error && <p role="alert" className="rounded-2xl px-4 py-2.5 text-sm font-bold" style={{ background: "#e11d4814", color: "#e11d48" }}>{error}</p>}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="border-t border-[var(--line)] bg-[var(--surface)] px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-center gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_MESSAGE} placeholder="اكتب ردك أو سؤالك…" aria-label="رسالتك"
            className="min-w-0 flex-1 rounded-full border border-[var(--line-strong)] bg-transparent px-4 py-2.5 text-base text-[var(--ink)] outline-none placeholder:text-[var(--faint)] focus:border-[var(--acc)]" />
          <button type="submit" disabled={busy || !text.trim()} aria-label="إرسال"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white disabled:opacity-40" style={{ background: "var(--acc)" }}>
            <Send size={17} className="-scale-x-100" />
          </button>
        </div>
        <p className="mt-2 text-center text-[11px] text-[var(--muted)]">مساعد ذكي وقد يخطئ · المحادثة تُحفظ ويطّلع عليها فريق قائمة الطلبات</p>
      </form></>}
    </aside>
  );
}

function TierCard({ tier, currentPlan, disabled, onChoose, onShow }: {
  tier: OfferTier; currentPlan: string | null; disabled: boolean; onChoose: () => void; onShow: () => void;
}) {
  const [more, setMore] = useState(false);
  return (
    <div className="rounded-2xl border bg-[var(--surface)] p-3" style={{ borderColor: "var(--acc)" }}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-[11px] font-bold" style={{ color: "var(--acc)" }}>
          {currentPlan ? `ترقية من ${currentPlan} إلى` : "المرشحة لك:"} <b className="text-base text-[var(--ink)]">{tier.name}</b>
        </span>
        <span className="shrink-0 text-[var(--ink)]"><b className="text-base">{fmt(tier.price)}</b> <span className="text-[11px] text-[var(--muted)]">{tier.period}</span></span>
      </div>
      {more && (
        <ul className="mt-2 space-y-1.5">
          {tier.points.map((p) => (
            <li key={p} className="flex items-start gap-2 text-xs leading-relaxed text-[var(--body)]"><Check size={13} className="mt-0.5 shrink-0" style={{ color: "var(--acc)" }} />{p}</li>
          ))}
          <li><button type="button" onClick={onShow} className="text-xs font-bold hover:underline" style={{ color: "var(--acc)" }}>شوفها في الخطة</button></li>
        </ul>
      )}
      <div className="mt-2.5 flex gap-2">
        <button type="button" disabled={disabled} onClick={onChoose} className="flex-1 rounded-full py-2.5 text-sm font-extrabold text-white disabled:opacity-60" style={{ background: "var(--acc)" }}>
          اعتمد هذي الباقة
        </button>
        <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)} className="rounded-full border border-[var(--line-strong)] px-4 text-xs font-bold text-[var(--body)]">{more ? "إخفاء" : "وش تشمل؟"}</button>
      </div>
    </div>
  );
}
