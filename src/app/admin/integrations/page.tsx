import { staffDb } from "@/lib/admin/data";
import { providerReadiness } from "@/lib/payments/readiness";
import { env, siteUrl } from "@/lib/env";
import { minorToMajorString } from "@/lib/money";
import { formatDateTime, humanize } from "@/lib/utils";
import { PageHeader, Panel, Table, Td } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { StatusBadge } from "@/components/common/status-badge";
import { updateProviderAction } from "@/app/admin/_actions/settings";

export const metadata = { title: "Integrations" };
const input = "field !py-2 text-sm";

export default async function IntegrationsPage() {
  const { sb, viewer } = await staffDb("integrations.manage", "/admin/integrations");
  const [{ data: providers }, { data: bank }, { data: jobs }] = await Promise.all([
    sb.from("payment_providers").select("*").order("position"),
    sb.from("site_settings").select("value").eq("key", "bank_transfer").single(),
    sb.from("background_jobs").select("id, job_type, status, attempts, last_error, run_at, finished_at").order("created_at", { ascending: false }).limit(15),
  ]);
  const ready = providerReadiness((bank?.value ?? {}) as Record<string, string | null>);
  const byId = new Map(ready.map((r) => [r.id, r]));
  const canConfigure = viewer.permissions.has("payments.configure");
  const e = env();
  return (
    <>
      <PageHeader title="Integrations" description="Connection status for payments, messaging and background jobs. Secrets are set as environment variables in the hosting dashboard and are never displayed here." />
      <div className={`mb-6 rounded-2xl p-4 text-sm ring-1 ${e.PAYMENT_ENVIRONMENT === "live" ? "bg-sage-100 ring-sage/30" : "bg-[#fdf1d8] ring-[#ecd29a]"}`}>
        Payment environment: <strong>{e.PAYMENT_ENVIRONMENT === "live" ? "LIVE — real money" : "TEST — no real money moves"}</strong>. Orders and payments are tagged with this environment and test data never appears in live reports.
      </div>
      <Table head={["Integration", "Status", "Mode", "What’s missing"]}>
        {ready.map((r) => (
          <tr key={r.id}>
            <Td className="font-medium">{r.label}</Td>
            <Td><StatusBadge status={r.ready ? "active" : "pending"} /></Td>
            <Td className="text-ink-muted">{r.mode}</Td>
            <Td className="text-xs text-ink-muted">{r.missing.join(", ") || "—"}</Td>
          </tr>
        ))}
      </Table>
      <Panel title="Webhook URLs" className="mt-6">
        <p className="mb-2 text-sm text-ink-muted">Register these in each provider’s dashboard. Each webhook is signature-checked, de-duplicated and re-verified with the provider’s API before an order is marked paid.</p>
        <ul className="space-y-1 font-mono text-xs">
          <li>Paystack: {siteUrl()}/api/webhooks/paystack</li>
          <li>Flutterwave: {siteUrl()}/api/webhooks/flutterwave</li>
          <li>ARAF: {siteUrl()}/api/webhooks/araf <span className="font-sans text-ink-muted">(only once a live ARAF integration exists)</span></li>
        </ul>
      </Panel>

      <h2 className="mb-4 mt-10 font-display text-2xl text-plum">Checkout payment methods</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {(providers ?? []).map((p) => {
          const r = byId.get(p.id);
          return (
            <Panel key={p.id} title={p.display_name} actions={<StatusBadge status={p.is_enabled ? "active" : "draft"} />}>
              <AdminForm action={updateProviderAction.bind(null, p.id)} reset={false} className="grid gap-3 sm:grid-cols-2">
                <fieldset disabled={!canConfigure} className="contents">
                  <div className="sm:col-span-2"><label className="label" htmlFor={`dn-${p.id}`}>Name at checkout</label><input id={`dn-${p.id}`} name="display_name" defaultValue={p.display_name} className={input} /></div>
                  <div className="sm:col-span-2"><label className="label" htmlFor={`de-${p.id}`}>Description</label><input id={`de-${p.id}`} name="description" defaultValue={p.description ?? ""} className={input} /></div>
                  <div><label className="label" htmlFor={`mn-${p.id}`}>Min order (₦)</label><input id={`mn-${p.id}`} name="min_order" defaultValue={p.min_order_minor != null ? minorToMajorString(p.min_order_minor) : ""} className={input} /></div>
                  <div><label className="label" htmlFor={`mx-${p.id}`}>Max order (₦)</label><input id={`mx-${p.id}`} name="max_order" defaultValue={p.max_order_minor != null ? minorToMajorString(p.max_order_minor) : ""} className={input} /></div>
                  <div><label className="label" htmlFor={`po-${p.id}`}>Order</label><input id={`po-${p.id}`} name="position" type="number" defaultValue={p.position} className={input} /></div>
                  <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="is_enabled" defaultChecked={p.is_enabled} className="size-4 accent-plum" />Offer at checkout</label>
                  {r && !r.ready && <p className="text-xs text-[var(--color-warning)] sm:col-span-2">Not ready: {r.missing.join(", ")}.</p>}
                  {canConfigure && <Submit className="sm:w-fit">Save</Submit>}
                </fieldset>
              </AdminForm>
            </Panel>
          );
        })}
      </div>

      <Panel title="Recent background jobs" className="mt-8">
        <ul className="divide-y divide-border text-sm">
          {(jobs ?? []).map((j) => (
            <li key={j.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{humanize(j.job_type)} <StatusBadge status={j.status} />{j.last_error && <span className="ml-2 text-xs text-[var(--color-danger)]">{j.last_error.slice(0, 100)}</span>}</span><span className="text-xs text-ink-muted">attempts {j.attempts} · {formatDateTime(j.finished_at ?? j.run_at)}</span></li>
          ))}
          {(jobs ?? []).length === 0 && <li className="py-2 text-ink-muted">No jobs yet.</li>}
        </ul>
      </Panel>
    </>
  );
}
