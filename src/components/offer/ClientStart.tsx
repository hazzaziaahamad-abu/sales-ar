"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { QrCode } from "lucide-react";
import ClientStartForm from "@/components/offer/ClientStartForm";

const KEY = "mp-my-page";
const noop = () => () => {};
const readMine = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const go = (token: string) => { window.location.href = `/offer/meeting?m=${encodeURIComponent(token)}`; };

// نفس ألوان «هوية المنصة» في خطة الاجتماع
const VARS = {
  "--bg": "#F4F5FA", "--surface": "#FFFFFF", "--line": "#E3E6EF", "--line-strong": "#CDD2E1", "--ink": "#171A3A",
  "--body": "#3D4262", "--muted": "#666C8E", "--faint": "#9499B4", "--acc": "#4734A8", "--acc-deep": "#2B1F73",
  fontFamily: "var(--font-tajawal), system-ui, sans-serif", colorScheme: "light",
} as CSSProperties;

export default function ClientStart() {
  const mine = useSyncExternalStore(noop, readMine, () => null);
  return (
    <main dir="rtl" style={VARS} className="grid min-h-[100dvh] place-items-center bg-[var(--bg)] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-xl sm:p-8">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl text-white" style={{ background: "linear-gradient(135deg, var(--acc), var(--acc-deep))" }}><QrCode size={20} /></span>
          <b className="text-base text-[var(--ink)]">قائمة الطلبات</b>
        </div>
        <h1 className="mt-6 text-2xl font-black leading-snug text-[var(--ink)]">خلّنا نجهّز خطة محلك</h1>
        <p className="mb-6 mt-2 text-sm leading-relaxed text-[var(--muted)]">
          اكتب اسم المحل وجوالك، ونفتح لك صفحة خاصة وتذكرة متابعة، وتتحاور مع المساعد الذكي لين تأكد طلبك.
        </p>
        {mine && (
          <button type="button" onClick={() => go(mine)} className="mb-6 w-full rounded-2xl border px-4 py-3 text-sm font-extrabold" style={{ borderColor: "var(--acc)", color: "var(--acc)" }}>
            عندك صفحة سابقة — كمّل من وين وقفت
          </button>
        )}
        <ClientStartForm action="/api/public/client-meeting/start" askKind onDone={({ token }) => {
          if (!token) throw new Error("تعذّر البدء، جرّب مرة ثانية");
          try { localStorage.setItem(KEY, token); } catch { /* ignore */ }
          go(token);
        }} />
        <p className="mt-4 text-center text-[11px] text-[var(--muted)]">نستخدم رقمك للتواصل معك بخصوص طلبك فقط</p>
      </div>
    </main>
  );
}
