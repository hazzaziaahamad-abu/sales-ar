"use client";

// بطاقة «استبيان البيانات الأولية» داخل بطاقة الصالون: توليد الكود، إرسال الرابط للمالكة،
// متابعة حالتها (ما فتحت / مسودة / أرسلت)، وعرض إجاباتها مقسّمة حسب الأقسام.

import React, { useState } from "react";
import { ClipboardEdit, Copy, MessageCircle, RefreshCw, Ban, ChevronDown, KeyRound, CheckCircle2, Clock, Eye, Loader2 } from "lucide-react";
import { intlPhone } from "@/lib/salon-growth";
import {
  EMPTY_INTAKE, INTAKE_PATH, INTAKE_SECTIONS, answerText, fieldVisible, formatIntakeCode, intakeCosts, intakeProgress, isAnswered, type Intake,
} from "@/lib/salon-intake";
import type { RoomClient } from "@/lib/salon-room";
import { Badge, SectionTitle, accGrad, btnGhost, btnPrimary, card, fmt, timeAgo } from "./ui";

export default function IntakeCard({ client: c, patch, copy }: {
  client: RoomClient; patch: (p: Partial<RoomClient>) => void; copy: (text: string, msg?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const intake: Intake = { ...EMPTY_INTAKE, ...c.intake };
  const answers = intake.answers ?? {};
  const prog = intakeProgress(answers);
  const code = c.intake_code;
  const generating = code === "new";
  // رابط خاص بالصالون: الكود داخله، فالعميلة تفتحه وتعبّي مباشرة.
  const link = `${typeof window === "undefined" ? "" : window.location.origin}${INTAKE_PATH}?c=${code && !generating ? code : ""}`;
  const owner = c.owner_name?.trim();
  const message =
    `${owner ? `أهلاً ${owner}` : "أهلاً"} 🌸\n` +
    `عشان نجهّز تحليل «${c.salon_name}» قبل الاجتماع، عبّي بيانات صالونك من هذا الرابط:\n${link}\n\n` +
    `الأرقام التقريبية تكفي، وتقدرين تحفظين وترجعين تكملين بأي وقت.`;
  const phone = c.phone ? intlPhone(c.phone) : "";

  const status = intake.submitted_at
    ? { label: `أُرسل ${timeAgo(intake.submitted_at)}`, color: "#16A34A", icon: CheckCircle2 }
    : intake.saved_at
      ? { label: `مسودة — آخر حفظ ${timeAgo(intake.saved_at)}`, color: "#D9A21B", icon: Clock }
      : intake.opened_at
        ? { label: `فتحت الرابط ${timeAgo(intake.opened_at)}`, color: "#2563EB", icon: Eye }
        : { label: "ما فتحت الرابط بعد", color: "var(--faint)", icon: Clock };

  return (
    <div className={`${card} p-4`}>
      <SectionTitle icon={ClipboardEdit} title="استبيان البيانات الأولية"
        action={code && !generating ? <Badge color={status.color}><status.icon size={10} /> {status.label}</Badge> : undefined} />

      {!code ? (
        <div className="rounded-2xl bg-[var(--surface-2)] p-3 text-xs text-[var(--muted)]">
          <p>ولّدي رابط خاص لهذا الصالون وأرسليه للمالكة — تعبّي بياناتها (الأهداف، الأرقام، الحسابات، طريقة التشغيل) بنفسها،
            وتنزل إجاباتها تلقائياً في «التشخيص الأولي» بدون ما تمسح شي كتبتيه.</p>
          <button onClick={() => patch({ intake_code: "new" })} className={`${btnPrimary} mt-3 !px-4 !py-2 !text-xs`} style={accGrad}>
            <KeyRound size={13} /> إنشاء رابط للعميلة
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl border border-dashed border-[var(--line-strong)] px-4 py-2 text-center">
              <div className="text-[10px] font-bold text-[var(--faint)]">كود العميل</div>
              <div dir="ltr" className="text-2xl font-black tracking-[0.2em] text-[var(--ink)]">
                {generating ? <Loader2 size={20} className="mx-auto my-1 animate-spin" /> : formatIntakeCode(code)}
              </div>
            </div>
            <div className="min-w-0 flex-1 text-xs text-[var(--muted)]">
              <div className="font-bold">الرابط</div>
              <div dir="ltr" className="truncate text-left font-mono text-[var(--body)]">{link}</div>
              {intake.submitted_at || intake.saved_at ? (
                <div className="mt-1">
                  <div className="mb-1 font-bold">{fmt(prog.done)} من {fmt(prog.total)} سؤال</div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                    <div className="h-full rounded-full" style={{ width: `${(prog.done / prog.total) * 100}%`, background: intake.submitted_at ? "#16A34A" : "var(--acc)" }} />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button disabled={generating} onClick={() => copy(message, "تم نسخ الرسالة مع الرابط")} className={`${btnPrimary} !px-3 !py-1.5 !text-xs`} style={accGrad}>
              <Copy size={13} /> نسخ الرسالة
            </button>
            {phone.length >= 11 && (
              <a href={generating ? undefined : `https://wa.me/${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-3 py-1.5 text-xs font-extrabold text-white">
                <MessageCircle size={13} /> إرسال واتساب
              </a>
            )}
            <button disabled={generating} onClick={() => copy(link, "تم نسخ رابط العميلة")} className={`${btnGhost} !px-3 !py-1.5 !text-xs`}><Copy size={12} /> نسخ الرابط</button>
            <button disabled={generating} onClick={() => { if (confirm("توليد رابط جديد؟ الرابط القديم يتوقف (الإجابات المحفوظة تبقى).")) patch({ intake_code: "new" }); }}
              className={`${btnGhost} !px-3 !py-1.5 !text-xs`}><RefreshCw size={12} /> رابط جديد</button>
            <button disabled={generating} onClick={() => { if (confirm("إيقاف الرابط لهذا الصالون؟ ما تقدر المالكة تفتحه بعدها.")) patch({ intake_code: null }); }}
              className={`${btnGhost} !px-3 !py-1.5 !text-xs`}><Ban size={12} /> إيقاف</button>
          </div>
        </>
      )}

      {prog.done > 0 && (
        <div className="mt-4 border-t border-[var(--line)] pt-3">
          <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 text-right text-sm font-black text-[var(--ink)]" aria-expanded={open}>
            <span className="flex-1">إجابات المالكة {intake.submitted_at ? "" : "(مسودة لم تُرسل)"}</span>
            <ChevronDown size={16} className={`text-[var(--muted)] transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <div className="mt-3 space-y-3">
              {INTAKE_SECTIONS.map((s) => {
                const rows = s.fields.filter((f) => fieldVisible(f, answers) && isAnswered(answers[f.id]));
                if (!rows.length) return null;
                const costs = s.id === "costs" ? intakeCosts(answers) : null;
                return (
                  <div key={s.id} className="rounded-2xl bg-[var(--surface-2)] p-3">
                    <div className="mb-2 text-xs font-black text-[var(--acc)]">{s.title}</div>
                    <dl className="space-y-2">
                      {rows.map((f) => (
                        <div key={f.id} className="text-xs">
                          <dt className="font-bold text-[var(--muted)]">{f.label}</dt>
                          <dd className="mt-0.5 whitespace-pre-wrap text-[var(--ink)]">
                            {answerText(answers[f.id])}{f.kind === "number" ? ` ${f.unit}` : ""}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {costs && (
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--line)] pt-2 text-xs font-black text-[var(--ink)]">
                        <span>الإجمالي ≈ {fmt(costs.total)} ر.س</span>
                        {costs.profit !== null && (
                          <span style={{ color: costs.profit >= 0 ? "#16A34A" : "#DC2626" }}>
                            الربح التقريبي {fmt(costs.profit)} ر.س ({fmt(costs.margin ?? 0)}٪ من الدخل)
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <p className="text-[11px] text-[var(--faint)]">
                الإجابات المرسلة تنزل في «التشخيص الأولي» (محاور النقاش + خط الأساس كأرقام تقديرية) وبيانات المالكة — فقط في الخانات الفاضية.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
