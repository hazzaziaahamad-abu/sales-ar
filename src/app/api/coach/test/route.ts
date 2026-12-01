import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireOwner } from "@/lib/health/owner-auth";
import { deliver, type Channel } from "@/lib/health/coach-server";
import { riyadhClock } from "@/lib/health/time";

export const runtime = "nodejs";

/** POST /api/coach/test — رسالة تجربة يطلبها المالك بنفسه (داخل التطبيق + واتساب)، وتنسجّل في coach_messages. */
export async function POST() {
  const owner = await requireOwner();
  if (owner instanceof NextResponse) return owner;
  const now = new Date();
  const m = { kind: `test:${now.getTime()}`, title: "رسالة تجربة", content: "المدرب متصل. هذي رسالة تجربة من «صحتي وانضباطي».", url: "/health-discipline", urgent: false };
  const results: Record<string, { status: string; error: string | null }> = {};
  for (const channel of ["in_app", "whatsapp"] as Channel[]) {
    const r = await deliver(owner, channel, m);
    results[channel] = r;
    await supabaseAdmin.from("coach_messages").insert({
      user_id: owner.id, kind: m.kind, day: riyadhClock(now).ymd, channel, type: "test", title: m.title, content: m.content, url: m.url,
      status: r.status, delivered: r.status === "sent", sent_at: now.toISOString(), error: r.error,
    });
  }
  return NextResponse.json({ ok: true, results });
}
