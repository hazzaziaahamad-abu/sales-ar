"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { Employee, FollowUpNote } from "@/types";
import { fetchFollowUpNotes, createFollowUpNote, updateFollowUpNote, deleteFollowUpNote, fetchEmployees, fetchUserProfiles, createMentionNotification, createReminder, fetchUpcomingReminders, dismissReminder, fetchDecisionManagers, DECISION_TYPES } from "@/lib/supabase/db";
import type { Reminder } from "@/lib/supabase/db";
import { useAuth } from "@/lib/auth-context";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MessageSquarePlus, Send, Clock, AtSign, Pencil, Trash2, Check, X, Bell, BellOff, CalendarClock } from "lucide-react";

interface FollowUpLogProps {
  entityType: "deal" | "renewal" | "ticket";
  entityId: string;
  entityName: string;
}

export function FollowUpLogButton({ entityType, entityId, entityName }: FollowUpLogProps) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<FollowUpNote[]>([]);
  const [newNote, setNewNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();

  /* Edit state */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  /* Delete confirm state */
  const [deletingId, setDeletingId] = useState<string | null>(null);

  /* People for @mention (employees + user profiles merged) */
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [mentionNames, setMentionNames] = useState<string[]>([]);
  const [showMentions, setShowMentions] = useState(false);
  const [mentionFilter, setMentionFilter] = useState("");
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionStart, setMentionStart] = useState(-1);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  /* البند 10: «🔔 يحتاج قرار المدير» */
  const [decisionOn, setDecisionOn] = useState(false);
  const [decisionType, setDecisionType] = useState<string>("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [managers, setManagers] = useState<string[]>([]);

  /* Reminder state */
  const [showReminderPicker, setShowReminderPicker] = useState(false);
  const [reminderDate, setReminderDate] = useState("");
  const [reminderTime, setReminderTime] = useState("");
  const [savingReminder, setSavingReminder] = useState(false);
  const [reminders, setReminders] = useState<Reminder[]>([]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([
      fetchFollowUpNotes(entityType, entityId),
      fetchEmployees(),
      fetchUpcomingReminders(),
      fetchUserProfiles(),
      fetchDecisionManagers().catch(() => [] as string[]),
    ]).then(([n, e, r, profiles, mgrs]) => {
      setManagers(mgrs as string[]);
      setNotes(n);
      setEmployees(e as Employee[]);
      setReminders((r as Reminder[]).filter((rem) => rem.entity_id === entityId));
      // Merge employee names + user profile names (dedup, user_profiles takes priority for name matching)
      const empNames = (e as Employee[]).map((emp) => emp.name);
      const profileNames = (profiles as { id: string; name: string; email: string }[]).map((p) => p.name).filter(Boolean);
      const merged = [...new Set([...profileNames, ...empNames])];
      setMentionNames(merged);
    }).catch(console.error).finally(() => setLoading(false));
  }, [open, entityType, entityId]);

  const filteredEmployees = mentionNames.filter((name) =>
    !mentionFilter || name.includes(mentionFilter)
  );

  const insertMention = useCallback((name: string) => {
    const textarea = textareaRef.current;
    if (!textarea || mentionStart === -1) return;
    const before = newNote.slice(0, mentionStart);
    const cursor = textarea.selectionStart;
    const after = newNote.slice(cursor);
    const inserted = before + `@${name} ` + after;
    setNewNote(inserted);
    setShowMentions(false);
    setMentionFilter("");
    setMentionStart(-1);
    setTimeout(() => {
      textarea.focus();
      const pos = before.length + name.length + 2;
      textarea.setSelectionRange(pos, pos);
    }, 0);
  }, [newNote, mentionStart]);

  function handleNoteChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const val = e.target.value;
    setNewNote(val);

    const cursor = e.target.selectionStart;
    const before = val.slice(0, cursor);

    const atIdx = before.lastIndexOf("@");
    if (atIdx !== -1 && (atIdx === 0 || before[atIdx - 1] === " " || before[atIdx - 1] === "\n")) {
      const query = before.slice(atIdx + 1);
      if (!query.includes("\n")) {
        setMentionStart(atIdx);
        setMentionFilter(query);
        setShowMentions(true);
        setMentionIndex(0);
        return;
      }
    }
    setShowMentions(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (showMentions && filteredEmployees.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setMentionIndex((i) => Math.min(i + 1, filteredEmployees.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setMentionIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        insertMention(filteredEmployees[mentionIndex]);
      } else if (e.key === "Escape") {
        setShowMentions(false);
      }
      return;
    }
    if (e.key === "Enter" && e.ctrlKey) handleAdd();
  }

  function extractMentions(text: string): string[] {
    return [...new Set(mentionNames.filter((name) => text.includes(`@${name}`)))];
  }

  async function handleAdd() {
    if (!newNote.trim()) return;
    if (decisionOn && !decisionType) { setDecisionError("اختر نوع القرار المطلوب"); return; }
    setDecisionError(null);
    setSaving(true);
    try {
      const authorName = user?.name || user?.email || "مستخدم";
      const dType = decisionOn ? decisionType : null;
      const created = await createFollowUpNote(entityType, entityId, newNote.trim(), authorName, dType);
      setNotes((prev) => [created, ...prev]);

      const mentionedNames = extractMentions(newNote);
      const notified = new Set<string>();
      // «يحتاج قرار»: المدير المذكور بالاسم، وإلا كل مدراء المنشنات
      const mentionedManagers = mentionedNames.filter((n) => managers.includes(n.trim()));
      const decisionTo = dType ? (mentionedManagers.length ? mentionedManagers : managers) : [];
      for (const name of [...new Set([...mentionedNames, ...decisionTo])]) {
        if (name === authorName) continue; // no self-notification
        if (notified.has(name)) continue;  // no duplicates in same message
        notified.add(name);
        createMentionNotification(created.id, entityType, entityId, entityName, name, authorName, newNote.trim(), decisionTo.includes(name) ? dType : null)
          .catch((err) => console.error("[mention] FAILED to create notification for:", name, err));
      }

      setNewNote("");
      setDecisionOn(false);
      setDecisionType("");
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  /* Edit handler */
  async function handleEditSave(noteId: string) {
    if (!editText.trim()) return;
    setEditSaving(true);
    try {
      const editorName = user?.name || user?.email || "مستخدم";
      const updated = await updateFollowUpNote(noteId, editText.trim(), editorName);
      setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
      setEditingId(null);
      setEditText("");
    } catch (err) {
      console.error(err);
    } finally {
      setEditSaving(false);
    }
  }

  /* Reminder handler */
  async function handleSaveReminder() {
    if (!reminderDate || !reminderTime) return;
    setSavingReminder(true);
    try {
      const remindAt = new Date(`${reminderDate}T${reminderTime}:00`).toISOString();
      const authorName = user?.name || user?.email || "مستخدم";
      const created = await createReminder({
        entity_type: entityType,
        entity_id: entityId,
        entity_name: entityName,
        note_text: newNote.trim() || undefined,
        remind_at: remindAt,
        user_name: authorName,
      });
      setReminders((prev) => [...prev, created]);
      setShowReminderPicker(false);
      setReminderDate("");
      setReminderTime("");
    } catch (err) {
      console.error(err);
    } finally {
      setSavingReminder(false);
    }
  }

  /* Delete handler */
  async function handleDelete(noteId: string) {
    try {
      await deleteFollowUpNote(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      setDeletingId(null);
    } catch (err) {
      console.error(err);
    }
  }

  function formatReminderTime(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "short", day: "numeric", month: "short" }) +
      " " + d.toLocaleTimeString("ar-SA-u-ca-gregory", { hour: "2-digit", minute: "2-digit" });
  }

  function formatDateTime(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("ar-SA-u-ca-gregory", { day: "numeric", month: "short", year: "numeric" }) +
      " — " +
      d.toLocaleTimeString("ar-SA-u-ca-gregory", { hour: "2-digit", minute: "2-digit" });
  }

  function renderNoteText(text: string) {
    if (employees.length === 0) return text;
    const names = employees.map((e) => e.name).sort((a, b) => b.length - a.length);
    const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const regex = new RegExp(`(@(?:${escaped.join("|")}))`, "g");
    const parts = text.split(regex);
    return parts.map((part, i) =>
      part.startsWith("@") && names.some((n) => part === `@${n}`) ? (
        <span key={i} className="text-amber font-bold">{part}</span>
      ) : (
        <span key={i}>{part}</span>
      )
    );
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="p-1.5 rounded-md hover:bg-amber/10 text-amber transition-colors"
        title="سجل المتابعة"
      >
        <MessageSquarePlus className="w-3.5 h-3.5" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-right">
              سجل متابعة — {entityName}
            </DialogTitle>
          </DialogHeader>

          {/* Add note input */}
          <div className="relative">
            <div className="flex gap-2 items-start">
              <div className="flex-1 relative">
                <textarea
                  ref={textareaRef}
                  value={newNote}
                  onChange={handleNoteChange}
                  onKeyDown={handleKeyDown}
                  placeholder="أضف تعليق... اكتب @ لمنشن موظف"
                  className="w-full min-h-[70px] rounded-lg border border-border bg-card p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-cyan resize-none"
                  dir="rtl"
                />
                {/* Mention suggestions dropdown */}
                {showMentions && filteredEmployees.length > 0 && (
                  <div className="mt-1 w-full bg-card border border-border rounded-lg shadow-lg p-2 flex flex-wrap gap-1.5 max-h-[40vh] overflow-y-auto overscroll-contain">
                    {filteredEmployees.map((name, idx) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => insertMention(name)}
                        className={`flex items-center gap-1.5 rounded-full border ps-1 pe-3 py-1 text-sm transition-colors ${
                          idx === mentionIndex ? "border-cyan/50 bg-cyan/10 text-cyan" : "border-border text-foreground hover:bg-white/5"
                        }`}
                      >
                        <div className="w-6 h-6 rounded-full bg-amber/15 text-amber flex items-center justify-center text-xs font-bold flex-shrink-0">
                          {name.charAt(0)}
                        </div>
                        <span className="font-medium whitespace-nowrap">{name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <Button
                  onClick={handleAdd}
                  disabled={!newNote.trim() || saving}
                  size="sm"
                  className="bg-cyan hover:bg-cyan/80 text-background"
                >
                  <Send className="w-4 h-4 ml-1" />
                  {saving ? "..." : "إضافة"}
                </Button>
                <button
                  onClick={() => {
                    const textarea = textareaRef.current;
                    if (textarea) {
                      const cursor = textarea.selectionStart;
                      const before = newNote.slice(0, cursor);
                      const after = newNote.slice(cursor);
                      const needSpace = before.length > 0 && before[before.length - 1] !== " " && before[before.length - 1] !== "\n";
                      const prefix = needSpace ? " @" : "@";
                      setNewNote(before + prefix + after);
                      setMentionStart(before.length + (needSpace ? 1 : 0));
                      setShowMentions(true);
                      setMentionFilter("");
                      setTimeout(() => {
                        textarea.focus();
                        const pos = cursor + prefix.length;
                        textarea.setSelectionRange(pos, pos);
                      }, 0);
                    }
                  }}
                  className="p-1.5 rounded-md border border-amber/30 text-amber hover:bg-amber/10 transition-colors"
                  title="منشن موظف @"
                >
                  <AtSign className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setShowReminderPicker((p) => !p)}
                  className={`p-1.5 rounded-md border transition-colors ${showReminderPicker ? "border-cc-purple/60 bg-cc-purple/15 text-cc-purple" : "border-cc-purple/30 text-cc-purple hover:bg-cc-purple/10"}`}
                  title="تذكير بتاريخ ووقت"
                >
                  <Bell className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* البند 10: يحتاج قرار المدير */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => { setDecisionOn((v) => !v); setDecisionError(null); }}
                className={`rounded-md border px-2 py-1 text-xs font-bold transition-colors ${decisionOn ? "border-red-500/60 bg-red-500/15 text-red-400" : "border-border text-muted-foreground hover:text-foreground"}`}
                title="الملاحظة تطلع للمدير في تبويب «تحتاج قرار» بدل التحديثات"
              >
                🔔 يحتاج قرار المدير
              </button>
              {decisionOn && DECISION_TYPES.map((t) => (
                <button key={t} type="button" onClick={() => { setDecisionType(t); setDecisionError(null); }}
                  className={`rounded-full border px-2 py-0.5 text-[11px] ${decisionType === t ? "border-red-500 bg-red-500/15 text-red-300" : "border-border text-muted-foreground"}`}>
                  {t}
                </button>
              ))}
              {decisionOn && <span className="text-[11px] text-muted-foreground">اكتب المطلوب بوضوح (مثال: خصم ١٠٪ لأنه يدفع سنوي)</span>}
              {decisionError && <span className="text-[11px] text-red-400">{decisionError}</span>}
            </div>

            {/* Reminder picker */}
            {showReminderPicker && (
              <div className="mt-2 p-3 rounded-lg border border-cc-purple/30 bg-cc-purple/5 space-y-2">
                <p className="text-xs font-medium text-cc-purple flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5" />
                  تذكيرني بهذه الصفقة في:
                </p>
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={reminderDate}
                    onChange={(e) => setReminderDate(e.target.value)}
                    className="flex-1 rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-cc-purple"
                  />
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={(e) => setReminderTime(e.target.value)}
                    className="w-28 rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-cc-purple"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleSaveReminder}
                    disabled={!reminderDate || !reminderTime || savingReminder}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium bg-cc-purple/20 text-cc-purple hover:bg-cc-purple/30 disabled:opacity-40 transition-colors"
                  >
                    <Bell className="w-3 h-3" />
                    {savingReminder ? "جاري الحفظ..." : "حفظ التذكير"}
                  </button>
                  <button
                    onClick={() => setShowReminderPicker(false)}
                    className="px-3 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-white/5 transition-colors"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {/* Active reminders for this entity */}
            {reminders.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {reminders.map((rem) => (
                  <div key={rem.id} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-cc-purple/20 bg-cc-purple/5 text-xs">
                    <div className="flex items-center gap-1.5 text-cc-purple min-w-0">
                      <Bell className="w-3 h-3 shrink-0" />
                      <span className="truncate">{formatReminderTime(rem.remind_at)}</span>
                      {rem.note_text && <span className="text-muted-foreground truncate">— {rem.note_text.slice(0, 30)}</span>}
                    </div>
                    <button
                      onClick={async () => {
                        await dismissReminder(rem.id);
                        setReminders((prev) => prev.filter((r) => r.id !== rem.id));
                      }}
                      className="p-0.5 rounded hover:bg-white/10 text-muted-foreground hover:text-red-400 transition-colors shrink-0"
                      title="إلغاء التذكير"
                    >
                      <BellOff className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notes list */}
          <div className="flex-1 min-h-0 overflow-y-auto space-y-3 mt-2">
            {loading ? (
              <div className="text-center text-muted-foreground text-sm py-8">جاري التحميل...</div>
            ) : notes.length === 0 ? (
              <div className="text-center text-muted-foreground text-sm py-8">لا توجد ملاحظات بعد</div>
            ) : (
              notes.map((n) => (
                <div key={n.id} className="p-3 rounded-lg border border-border/50 bg-card/50 group">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-cyan">{n.author_name}</span>
                      {n.edited_at && (
                        <span className="text-[12px] text-amber/70">(معدّل بواسطة {n.edited_by})</span>
                      )}
                      {n.decision_status === "pending" && (
                        <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-400">🔔 يحتاج قرار{n.decision_type ? `: ${n.decision_type}` : ""}</span>
                      )}
                      {n.decision_status === "decided" && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-400" title={n.decision_text ?? ""}>✅ تم القرار{n.decided_by ? ` — ${n.decided_by}` : ""}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {/* Edit & Delete buttons - visible on hover */}
                      {editingId !== n.id && deletingId !== n.id && (
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => { setEditingId(n.id); setEditText(n.note); setDeletingId(null); }}
                            className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-amber transition-colors"
                            title="تعديل"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => { setDeletingId(n.id); setEditingId(null); }}
                            className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-red-400 transition-colors"
                            title="حذف"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                      <span className="flex items-center gap-1 text-[12px] text-muted-foreground">
                        <Clock className="w-3 h-3" />
                        {formatDateTime(n.created_at)}
                      </span>
                    </div>
                  </div>

                  {/* Delete confirmation */}
                  {deletingId === n.id ? (
                    <div className="flex items-center justify-between p-2 rounded-lg bg-red-500/10 border border-red-500/20">
                      <span className="text-sm text-red-400">هل تريد حذف هذا التعليق؟</span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleDelete(n.id)}
                          className="px-2 py-1 rounded text-xs bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
                        >
                          حذف
                        </button>
                        <button
                          onClick={() => setDeletingId(null)}
                          className="px-2 py-1 rounded text-xs bg-white/5 text-gray-400 hover:bg-white/10 transition-colors"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : editingId === n.id ? (
                    /* Edit mode */
                    <div className="space-y-2">
                      <textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="w-full min-h-[60px] rounded-lg border border-amber/30 bg-card p-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-amber resize-none"
                        dir="rtl"
                        autoFocus
                      />
                      <div className="flex items-center gap-1.5 justify-end">
                        <button
                          onClick={() => handleEditSave(n.id)}
                          disabled={!editText.trim() || editSaving}
                          className="flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-amber/15 text-amber hover:bg-amber/25 disabled:opacity-40 transition-colors"
                        >
                          <Check className="w-3 h-3" />
                          {editSaving ? "..." : "حفظ"}
                        </button>
                        <button
                          onClick={() => { setEditingId(null); setEditText(""); }}
                          className="flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-white/5 text-gray-400 hover:bg-white/10 transition-colors"
                        >
                          <X className="w-3 h-3" />
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Normal display */
                    <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{renderNoteText(n.note)}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
