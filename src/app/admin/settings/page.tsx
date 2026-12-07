import Link from "next/link";
import { staffDb } from "@/lib/admin/data";
import { PageHeader, Panel } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { saveTemplateAction } from "@/app/admin/_actions/settings";
import { ContactForm, CommerceForm, TaxForm, NotificationsForm, BankTransferForm } from "./sections";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { sb, viewer } = await staffDb("settings.write", "/admin/settings");
  const [{ data: rows }, { data: templates }] = await Promise.all([
    sb.from("site_settings").select("key, value"),
    sb.from("notification_templates").select("id, key, channel, audience, subject, body, is_active, is_marketing").order("key"),
  ]);
  const v = Object.fromEntries((rows ?? []).map((r) => [r.key, (r.value ?? {}) as Record<string, unknown>]));
  return (
    <>
      <PageHeader title="Settings" description="Store-wide behaviour. Brand, SEO and announcements live under Website; payment methods under Integrations." actions={<Link href="/admin/website" className="text-sm font-semibold text-plum underline">Website settings →</Link>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Store & checkout"><CommerceForm value={v.commerce ?? {}} /></Panel>
        <Panel title="Contact details"><ContactForm value={v.contact ?? {}} /></Panel>
        <Panel title="Operations alerts"><NotificationsForm value={v.notifications ?? {}} /></Panel>
        <Panel title="Tax"><TaxForm value={v.tax ?? {}} /></Panel>
        {viewer.permissions.has("payments.configure") && <Panel title="Bank transfer account" className="lg:col-span-2"><BankTransferForm value={v.bank_transfer ?? {}} /></Panel>}
        <Panel title="Security" className="lg:col-span-2">
          <p className="text-sm">Multi-factor authentication is <strong>required</strong> for every staff role except delivery personnel, and is enforced on every admin request and in the database. It can’t be switched off here.</p>
        </Panel>
      </div>
      <h2 className="mb-4 mt-10 font-display text-2xl text-plum">Message templates</h2>
      <p className="mb-4 max-w-2xl text-sm text-ink-muted">Variables in double braces (e.g. {"{{order_number}}"}) are filled in when sent. Marketing templates are only sent to people who have opted in.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {(templates ?? []).map((t) => (
          <Panel key={t.id} title={t.key} actions={<span className="text-xs text-ink-muted">{t.channel} · {t.audience}{t.is_marketing && " · marketing"}</span>}>
            <AdminForm action={saveTemplateAction.bind(null, t.id)} reset={false} className="space-y-2">
              {t.channel === "email" && <input name="subject" defaultValue={t.subject ?? ""} aria-label="Subject" className="field !py-2 text-sm" />}
              <textarea name="body" defaultValue={t.body} rows={t.channel === "sms" ? 3 : 6} aria-label="Body" className="field !py-2 font-mono text-xs" />
              <div className="flex items-center justify-between"><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={t.is_active} className="size-4 accent-plum" />Active</label><Submit>Save</Submit></div>
            </AdminForm>
          </Panel>
        ))}
      </div>
    </>
  );
}
