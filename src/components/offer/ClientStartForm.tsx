"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { saudiMobile } from "@/lib/meeting-agent";

const field = "mt-1.5 w-full rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] px-4 py-3 text-base text-[var(--ink)] outline-none placeholder:text-[var(--faint)] focus:border-[var(--acc)]";

/** اسم المحل ورقم الجوال — شرط قبل ما يبدأ العميل. */
export default function ClientStartForm({ action, initialName = "", askKind = false, onDone }: {
  action: string; initialName?: string; askKind?: boolean; onDone: (res: { token?: string }) => void | Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [kind, setKind] = useState<"new" | "upgrade">("new");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) { setError("اكتب اسم المحل"); return; }
    if (!saudiMobile(phone)) { setError("اكتب جوال سعودي صحيح مثل 05XXXXXXXX"); return; }
    setBusy(true); setError(null);
    try {
      const r = await fetch(action, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, phone, kind }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error);
      await onDone(j);
    } catch (err) {
      setError((err instanceof Error && err.message) || "تعذّر البدء، جرّب مرة ثانية");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <label className="block text-sm font-bold text-[var(--body)]">اسم المحل
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="organization" placeholder="مثال: كوفي رواق" className={field} />
      </label>
      <label className="block text-sm font-bold text-[var(--body)]">رقم الجوال
        <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" maxLength={20} placeholder="05XXXXXXXX" className={`${field} text-right`} />
      </label>
      {askKind && (
        <fieldset>
          <legend className="text-sm font-bold text-[var(--body)]">هل أنت مشترك معنا؟</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {([["new", "عميل جديد"], ["upgrade", "مشترك حالي"]] as const).map(([k, l]) => (
              <label key={k} className="cursor-pointer rounded-2xl border px-4 py-3 text-center text-sm font-bold focus-within:ring-2 focus-within:ring-[var(--acc)]"
                style={kind === k ? { background: "var(--acc)", borderColor: "var(--acc)", color: "white" } : { borderColor: "var(--line-strong)", color: "var(--body)" }}>
                <input type="radio" name="kind" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />{l}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {error && <p role="alert" className="text-sm font-bold" style={{ color: "#e11d48" }}>{error}</p>}
      <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-base font-extrabold text-white disabled:opacity-60"
        style={{ background: "linear-gradient(135deg, var(--acc), var(--acc-deep))" }}>
        {busy && <Loader2 size={17} className="animate-spin" />} ابدأ الآن
      </button>
    </form>
  );
}
