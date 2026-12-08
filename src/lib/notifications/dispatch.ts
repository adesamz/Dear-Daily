import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { env, siteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { escapeHtml, render } from "./render";

type NotificationRow = {
  id: string; template_key: string; channel: string; recipient: string; payload: Record<string, unknown>; attempts: number;
};

async function sendEmail(to: string, subject: string, text: string): Promise<{ id?: string; skipped?: boolean }> {
  const e = env();
  if (!e.RESEND_API_KEY || !e.EMAIL_FROM) return { skipped: true };
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;background:#FFF9F1;padding:32px;color:#292524">
    <div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;padding:32px">
      <p style="font-family:Georgia,serif;font-size:22px;color:#43283D;margin:0 0 16px">Dear and Daily</p>
      <p style="line-height:1.6">${escapeHtml(text).replace(/\n/g, "<br>")}</p>
      <p style="font-size:12px;color:#78716c;margin-top:24px"><a href="${siteUrl()}/track-order" style="color:#C65678">Track your order</a></p>
    </div></div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: e.EMAIL_FROM, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`email provider HTTP ${res.status}`);
  return { id: ((await res.json()) as { id?: string }).id };
}

async function sendSms(to: string, text: string): Promise<{ id?: string; skipped?: boolean }> {
  const e = env();
  if (!e.TERMII_API_KEY || !e.TERMII_SENDER_ID) return { skipped: true };
  const res = await fetch("https://api.ng.termii.com/api/sms/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to: to.replace(/^\+/, ""), from: e.TERMII_SENDER_ID, sms: text, type: "plain", channel: "generic", api_key: e.TERMII_API_KEY }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`sms provider HTTP ${res.status}`);
  return { id: ((await res.json()) as { message_id?: string }).message_id };
}

/** Send queued notifications. Marketing templates are only sent with an active consent record. */
export async function dispatchNotifications(limit = 50) {
  const db = createAdminClient();
  const { data: rows } = await db
    .from("notification_events")
    .select("id, template_key, channel, recipient, payload, attempts")
    .eq("status", "queued")
    .lt("attempts", 5)
    .order("created_at")
    .limit(limit);
  const { data: templates } = await db.from("notification_templates").select("key, channel, subject, body, is_marketing, is_active");
  let sent = 0;
  for (const n of (rows ?? []) as NotificationRow[]) {
    const t = templates?.find((x) => x.key === n.template_key && x.channel === n.channel && x.is_active);
    if (!t) {
      await db.from("notification_events").update({ status: "skipped", error: "no active template" }).eq("id", n.id);
      continue;
    }
    if (t.is_marketing) {
      const { data: consent } = await db
        .from("marketing_consents")
        .select("status")
        .eq(n.channel === "email" ? "email" : "phone", n.recipient)
        .eq("channel", n.channel)
        .maybeSingle();
      if (consent?.status !== "subscribed") {
        await db.from("notification_events").update({ status: "skipped", error: "no marketing consent" }).eq("id", n.id);
        continue;
      }
    }
    try {
      const body = render(t.body, n.payload);
      const res = n.channel === "email" ? await sendEmail(n.recipient, render(t.subject ?? "Dear and Daily", n.payload), body) : await sendSms(n.recipient, body);
      await db
        .from("notification_events")
        .update({
          status: res.skipped ? "skipped" : "sent",
          error: res.skipped ? "provider not configured" : null,
          provider_message_id: res.id ?? null,
          sent_at: res.skipped ? null : new Date().toISOString(),
          attempts: n.attempts + 1,
        })
        .eq("id", n.id);
      if (!res.skipped) sent++;
    } catch (e) {
      logger.error("notification.send_failed", { id: n.id, channel: n.channel, error: (e as Error).message });
      await db
        .from("notification_events")
        .update({ attempts: n.attempts + 1, error: (e as Error).message.slice(0, 300), status: n.attempts + 1 >= 5 ? "failed" : "queued" })
        .eq("id", n.id);
    }
  }
  return { processed: rows?.length ?? 0, sent };
}
