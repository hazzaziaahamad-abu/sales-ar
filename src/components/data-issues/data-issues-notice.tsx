"use client";

// تنبيه «بيانات ناقصة» — يقول للموظف وش الناقص في سجلاته ووش يسوي، مع رابط يفتح السجل مباشرة.
// لا يمنع أي حفظ: القديم يبقى زي ما هو، والتنبيه يذكّر فقط.
import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, ChevronLeft } from "lucide-react";
import { ISSUE_LABEL, type DataIssue } from "@/lib/deal-rules";

const PER_GROUP = 5;

export function DataIssuesNotice({ issues, admin = false, title }: { issues: DataIssue[]; admin?: boolean; title?: string }) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(() => {
    const m = new Map<DataIssue["kind"], DataIssue[]>();
    for (const i of issues) m.set(i.kind, [...(m.get(i.kind) ?? []), i]);
    return [...m.entries()];
  }, [issues]);

  if (issues.length === 0) return null;

  return (
    <div className="rounded-[14px] border border-amber-500/40 bg-amber-500/10 p-3 text-sm" dir="rtl">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 text-right">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
        <span className="font-bold text-amber-300">
          {title ?? (admin ? "بيانات ناقصة عند الفريق" : "عندك بيانات ناقصة — كمّلها عشان تنحسب أرقامك صح")}
        </span>
        <span className="flex flex-wrap gap-1.5">
          {groups.map(([kind, list]) => (
            <span key={kind} className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[12px] font-bold text-amber-200">
              {ISSUE_LABEL[kind]}: {list.length}
            </span>
          ))}
        </span>
        <ChevronDown className={`mr-auto h-4 w-4 shrink-0 text-amber-300 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          {groups.map(([kind, list]) => (
            <div key={kind}>
              <p className="mb-1 text-[12px] font-bold text-amber-200">{ISSUE_LABEL[kind]} — {list[0].action}</p>
              {admin ? (
                <AdminSummary list={list} />
              ) : (
                <ul className="space-y-1">
                  {list.slice(0, PER_GROUP).map((i) => (
                    <li key={i.key} className="flex items-center gap-2 rounded-lg bg-black/10 px-2 py-1">
                      <span className="truncate font-medium text-foreground">{i.name}</span>
                      <span className="truncate text-[12px] text-muted-foreground">{i.problem}</span>
                      <Link href={i.href} className="mr-auto flex shrink-0 items-center text-[12px] font-bold text-amber-300 hover:underline">
                        كمّلها <ChevronLeft className="h-3.5 w-3.5" />
                      </Link>
                    </li>
                  ))}
                  {list.length > PER_GROUP && <li className="text-[12px] text-muted-foreground">و {list.length - PER_GROUP} غيرها…</li>}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AdminSummary({ list }: { list: DataIssue[] }) {
  const byOwner = new Map<string, number>();
  for (const i of list) byOwner.set(i.owner?.trim() || "بدون موظف", (byOwner.get(i.owner?.trim() || "بدون موظف") ?? 0) + 1);
  return (
    <div className="flex flex-wrap gap-1.5">
      {[...byOwner.entries()].sort((a, b) => b[1] - a[1]).map(([owner, n]) => (
        <span key={owner} className="rounded-full border border-amber-500/30 px-2 py-0.5 text-[12px] text-foreground">
          {owner}: <span className="font-bold">{n}</span>
        </span>
      ))}
    </div>
  );
}
