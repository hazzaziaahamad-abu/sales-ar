"use client";

// صفحة «استبيان البيانات الأولية» العامة: المالكة تدخل كود صالونها وتعبّي بياناتها خطوة خطوة.
// كل «التالي» يحفظ مسودة، و«إرسال» في آخر خطوة ينقل الإجابات لفريق المستشارات.

import React, { useEffect, useState } from "react";
import { ClipboardEdit, KeyRound, Loader2, ArrowRight, ArrowLeft, Send, CheckCircle2, Check, PencilLine } from "lucide-react";
import {
  INTAKE_CODE_LEN, INTAKE_SECTIONS, fieldVisible, formatIntakeCode, intakeProgress, isAnswered, normalizeIntakeCode,
  type IntakeAnswer, type IntakeField,
} from "@/lib/salon-intake";
import { THEMES, accGrad, btnGhost, btnPrimary, card, input } from "@/components/salon-room/ui";

type Phase = "gate" | "form" | "done";

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/public/salon-intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "تعذّر الاتصال — حاولي مرة ثانية");
  return json;
}

export default function SalonIntake() {
  const [phase, setPhase] = useState<Phase>("gate");
  const [code, setCode] = useState("");
  const [salon, setSalon] = useState("");
  const [answers, setAnswers] = useState<Record<string, IntakeAnswer>>({});
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submittedBefore, setSubmittedBefore] = useState(false);

  type OpenRes = { salon_name: string; answers?: Record<string, IntakeAnswer>; submitted_at: string | null };
  const opened = (res: OpenRes, clean: string) => {
    setSalon(res.salon_name);
    setAnswers(res.answers ?? {});
    setSubmittedBefore(!!res.submitted_at);
    setCode(clean);
    setStep(0);
    setPhase("form");
  };

  // الرابط المرسل للعميلة فيه الكود (/intake?c=…) — تدخل مباشرة بدون ما تكتبه.
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    const clean = normalizeIntakeCode(new URLSearchParams(window.location.search).get("c"));
    const done = clean.length !== INTAKE_CODE_LEN ? Promise.resolve() :
      call({ code: clean, action: "open" }).then((res: OpenRes) => opened(res, clean)).catch((err) => setError((err as Error).message));
    done.finally(() => setAuto(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- مرة وحدة عند فتح الرابط
  }, []);

  const enter = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const clean = normalizeIntakeCode(code);
      opened(await call({ code: clean, action: "open" }), clean);
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  };

  const set = (id: string, v: IntakeAnswer) => setAnswers((a) => ({ ...a, [id]: v }));

  const go = async (to: number, action: "save" | "submit" = "save") => {
    setBusy(true); setError("");
    try {
      await call({ code, action, answers });
      if (action === "submit") { setPhase("done"); setSubmittedBefore(true); }
      else setStep(to);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  };

  const section = INTAKE_SECTIONS[step];
  const last = step === INTAKE_SECTIONS.length - 1;
  const prog = intakeProgress(answers);

  return (
    <div dir="rtl" className="min-h-screen w-full overflow-x-hidden bg-[var(--bg)] text-[var(--body)]"
      style={{ ...THEMES.brand, colorScheme: "light", fontFamily: "var(--font-tajawal), Tajawal, system-ui, sans-serif" } as React.CSSProperties}>
      <div className="pointer-events-none fixed inset-x-0 top-0 h-80" style={{ background: "radial-gradient(60% 100% at 50% 0%, color-mix(in srgb, var(--acc) 16%, transparent), transparent 70%)" }} />

      {phase === "gate" && auto && (
        <div className="relative grid min-h-screen place-items-center text-[var(--muted)]"><Loader2 className="animate-spin" size={28} /></div>
      )}

      {phase === "gate" && !auto && (
        <div className="relative grid min-h-screen place-items-center px-4 py-10">
          <form onSubmit={enter} className={`${card} relative w-full max-w-sm p-7 text-center`}>
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl text-[var(--on-acc)] shadow-xl" style={accGrad}><ClipboardEdit size={28} /></span>
            <h1 className="mt-5 text-2xl font-black text-[var(--ink)]">بيانات نشاطك</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">عبّي معلومات صالونك أو خدماتك المنزلية عشان نجهّز لك التحليل والخطة التسويقية قبل الاجتماع.</p>
            <label className="mt-6 block text-right">
              <span className="mb-1 block text-xs font-bold text-[var(--muted)]">كود الدخول (وصلك من المستشارة)</span>
              <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" dir="ltr"
                placeholder="•••• ••••" className={`${input} !py-3 text-center text-xl font-black tracking-[0.3em]`} aria-label="كود الدخول" />
            </label>
            {error && <p className="mt-3 text-xs font-bold text-red-600">{error}</p>}
            <button type="submit" disabled={normalizeIntakeCode(code).length !== INTAKE_CODE_LEN || busy} className={`${btnPrimary} mt-4 w-full !py-3`} style={accGrad}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />} دخول
            </button>
            <p className="mt-4 text-[11px] text-[var(--faint)]">بياناتك تشوفها فقط المستشارة المسؤولة عنك.</p>
          </form>
        </div>
      )}

      {phase === "form" && section && (
        <div className="relative mx-auto max-w-2xl px-4 pb-16 pt-8">
          <header className="mb-5">
            <div className="text-xs font-bold text-[var(--muted)]">استبيان البيانات الأولية</div>
            <h1 className="text-2xl font-black text-[var(--ink)]">{salon}</h1>
            {submittedBefore && <p className="mt-1 text-xs font-bold text-[#16A34A]">وصلتنا إجاباتك — تقدرين تعدّلينها وترسلينها من جديد.</p>}
            <div className="mt-4 flex gap-1.5" aria-label={`الخطوة ${step + 1} من ${INTAKE_SECTIONS.length}`}>
              {INTAKE_SECTIONS.map((s, i) => (
                <button key={s.id} type="button" onClick={() => !busy && go(i)} title={s.title}
                  className="h-1.5 flex-1 rounded-full transition-colors" style={{ background: i <= step ? "var(--acc)" : "var(--line)" }} aria-label={s.title} />
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[11px] font-bold text-[var(--faint)]">
              <span>الخطوة {step + 1} من {INTAKE_SECTIONS.length}</span>
              <span>{prog.done} من {prog.total} سؤال</span>
            </div>
          </header>

          <section className={`${card} p-5 sm:p-6`}>
            <h2 className="text-lg font-black text-[var(--ink)]">{section.title}</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">{section.intro}</p>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {section.fields.filter((f) => fieldVisible(f, answers)).map((f) => <FieldInput key={f.id} f={f} value={answers[f.id]} onChange={(v) => set(f.id, v)} />)}
            </div>
          </section>

          {error && <p className="mt-3 text-center text-sm font-bold text-red-600">{error}</p>}

          <div className="mt-5 flex items-center gap-2">
            {step > 0 && (
              <button onClick={() => go(step - 1)} disabled={busy} className={btnGhost}><ArrowRight size={15} /> السابق</button>
            )}
            <span className="flex-1" />
            {last ? (
              <button onClick={() => go(step, "submit")} disabled={busy} className={`${btnPrimary} !px-6`} style={accGrad}>
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} إرسال
              </button>
            ) : (
              <button onClick={() => go(step + 1)} disabled={busy} className={`${btnPrimary} !px-6`} style={accGrad}>
                {busy ? <Loader2 size={15} className="animate-spin" /> : null} التالي <ArrowLeft size={15} />
              </button>
            )}
          </div>
          <p className="mt-3 text-center text-[11px] text-[var(--faint)]">كل خطوة تنحفظ تلقائياً — تقدرين تطلعين وترجعين تكملين بنفس الكود.</p>
        </div>
      )}

      {phase === "done" && (
        <div className="relative grid min-h-screen place-items-center px-4 py-10">
          <div className={`${card} w-full max-w-sm p-7 text-center`}>
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#16A34A] text-white shadow-xl"><CheckCircle2 size={32} /></span>
            <h1 className="mt-5 text-2xl font-black text-[var(--ink)]">شكراً لك 🌸</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">وصلتنا بيانات «{salon}». المستشارة بتراجعها وتتواصل معك لموعد الاجتماع.</p>
            <p className="mt-1 text-xs text-[var(--faint)]">الكود: <span dir="ltr" className="font-black">{formatIntakeCode(code)}</span></p>
            <button onClick={() => { setStep(0); setPhase("form"); }} className={`${btnGhost} mt-5`}><PencilLine size={14} /> تعديل الإجابات</button>
          </div>
        </div>
      )}
    </div>
  );
}

function FieldInput({ f, value, onChange }: { f: IntakeField; value: IntakeAnswer | undefined; onChange: (v: IntakeAnswer) => void }) {
  const wide = f.kind === "textarea" || f.kind === "multi" || f.kind === "choice";
  const label = (
    <span className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]">
      {f.label}
      {isAnswered(value) && <Check size={13} className="text-[#16A34A]" />}
    </span>
  );

  if (f.kind === "choice" || f.kind === "multi") {
    const sel = f.kind === "multi" ? (Array.isArray(value) ? value : []) : typeof value === "string" ? [value] : [];
    return (
      <div role="group" aria-label={f.label} className={wide ? "sm:col-span-2" : ""}>
        {label}
        {f.kind === "multi" && <span className="-mt-1 mb-1.5 block text-[11px] text-[var(--faint)]">تقدرين تختارين أكثر من خيار</span>}
        <div className="flex flex-wrap gap-1.5">
          {f.options.map((o) => {
            const on = sel.includes(o);
            return (
              <button key={o} type="button" aria-pressed={on}
                onClick={() => onChange(f.kind === "multi" ? (on ? sel.filter((x) => x !== o) : [...sel, o]) : on ? null : o)}
                className="rounded-full border px-3 py-1.5 text-xs font-bold transition-colors"
                style={on ? { ...accGrad, color: "var(--on-acc)", borderColor: "transparent" } : { borderColor: "var(--line)", color: "var(--body)" }}>
                {o}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (f.kind === "textarea") {
    return (
      <label className="block sm:col-span-2">
        {label}
        <textarea value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value.slice(0, 2000))} rows={3} className={`${input} resize-y`} />
      </label>
    );
  }

  if (f.kind === "number") {
    return (
      <label className="block">
        {label}
        <div className="relative">
          <input inputMode="decimal" value={value === null || value === undefined ? "" : String(value)} onChange={(e) => onChange(e.target.value.slice(0, 15))}
            className={`${input} pe-16`} placeholder="تقريبي" />
          <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-[var(--faint)]">{f.unit}</span>
        </div>
      </label>
    );
  }

  const ltr = f.kind === "url" || f.kind === "phone";
  return (
    <label className="block">
      {label}
      <input value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value.slice(0, 300))}
        dir={ltr ? "ltr" : undefined} inputMode={f.kind === "phone" ? "tel" : undefined} placeholder={"placeholder" in f ? f.placeholder : undefined}
        className={`${input} ${ltr ? "text-left" : ""}`} />
    </label>
  );
}
