import { staffDb } from "@/lib/admin/data";
import { formatMoney, minorToMajorString } from "@/lib/money";
import { formatDateTime } from "@/lib/utils";
import { PageHeader, Panel, Stat } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { StatusBadge } from "@/components/common/status-badge";
import { saveCouponAction } from "@/app/admin/_actions/growth";

export const metadata = { title: "Marketing" };
const input = "field !py-2 text-sm";

type Coupon = { id: string; code: string; description: string | null; discount_type: string; value: number; min_subtotal_minor: number; max_discount_minor: number | null; starts_at: string | null; ends_at: string | null; usage_limit: number | null; per_customer_limit: number | null; first_order_only: boolean; applies_to_sale_items: boolean; is_active: boolean; times_used: number };

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 3_600_000).toISOString().slice(0, 16) : "");

function CouponFields({ c }: { c?: Coupon }) {
  const k = c?.id ?? "new";
  const value = !c ? "" : c.discount_type === "percentage" ? String(c.value / 100) : c.discount_type === "fixed" ? minorToMajorString(c.value) : "";
  return (
    <>
      <div><label className="label" htmlFor={`cc-${k}`}>Code</label><input id={`cc-${k}`} name="code" defaultValue={c?.code} required className={`${input} uppercase`} /></div>
      <div><label className="label" htmlFor={`ct-${k}`}>Type</label><select id={`ct-${k}`} name="discount_type" defaultValue={c?.discount_type ?? "percentage"} className={input}><option value="percentage">% off</option><option value="fixed">₦ off</option><option value="free_delivery">Free delivery</option></select></div>
      <div><label className="label" htmlFor={`cv-${k}`}>Value (% or ₦)</label><input id={`cv-${k}`} name="value" defaultValue={value} inputMode="decimal" className={input} /></div>
      <div><label className="label" htmlFor={`cm-${k}`}>Min. subtotal (₦)</label><input id={`cm-${k}`} name="min_subtotal" defaultValue={c?.min_subtotal_minor ? minorToMajorString(c.min_subtotal_minor) : ""} className={input} /></div>
      <div><label className="label" htmlFor={`cx-${k}`}>Max discount (₦)</label><input id={`cx-${k}`} name="max_discount" defaultValue={c?.max_discount_minor != null ? minorToMajorString(c.max_discount_minor) : ""} className={input} /></div>
      <div><label className="label" htmlFor={`cs-${k}`}>Starts (Lagos)</label><input id={`cs-${k}`} name="starts_at" type="datetime-local" defaultValue={toLocal(c?.starts_at ?? null)} className={input} /></div>
      <div><label className="label" htmlFor={`ce-${k}`}>Ends (Lagos)</label><input id={`ce-${k}`} name="ends_at" type="datetime-local" defaultValue={toLocal(c?.ends_at ?? null)} className={input} /></div>
      <div><label className="label" htmlFor={`cu-${k}`}>Total uses</label><input id={`cu-${k}`} name="usage_limit" type="number" min={1} defaultValue={c?.usage_limit ?? ""} className={input} /></div>
      <div><label className="label" htmlFor={`cp-${k}`}>Uses per customer</label><input id={`cp-${k}`} name="per_customer_limit" type="number" min={1} defaultValue={c?.per_customer_limit ?? ""} className={input} /></div>
      <div className="sm:col-span-3"><label className="label" htmlFor={`cd-${k}`}>Internal description</label><input id={`cd-${k}`} name="description" defaultValue={c?.description ?? ""} className={input} /></div>
      <div className="flex flex-wrap gap-4 text-sm sm:col-span-4">
        <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={c?.is_active ?? true} className="size-4 accent-plum" />Active</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="first_order_only" defaultChecked={c?.first_order_only ?? false} className="size-4 accent-plum" />First order only</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="applies_to_sale_items" defaultChecked={c?.applies_to_sale_items ?? true} className="size-4 accent-plum" />Applies to sale items</label>
      </div>
    </>
  );
}

export default async function MarketingPage() {
  const { sb } = await staffDb("marketing.manage", "/admin/marketing");
  const [{ data: coupons }, { data: redemptions }, { data: consents }] = await Promise.all([
    sb.from("coupons").select("*").order("created_at", { ascending: false }),
    sb.from("coupon_redemptions").select("coupon_id, amount_minor"),
    sb.from("marketing_consents").select("channel, status"),
  ]);
  const disc = new Map<string, number>();
  for (const r of redemptions ?? []) disc.set(r.coupon_id, (disc.get(r.coupon_id) ?? 0) + Number(r.amount_minor));
  const count = (ch: string) => (consents ?? []).filter((c) => c.channel === ch && c.status === "subscribed").length;
  const now = new Date().toISOString();
  return (
    <>
      <PageHeader title="Marketing" description="Promotions are validated and applied by the server at checkout; customers can't change the discount. Messages only go to people who opted in." />
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Email opt-ins" value={count("email")} />
        <Stat label="SMS opt-ins" value={count("sms")} />
        <Stat label="WhatsApp opt-ins" value={count("whatsapp")} />
      </div>
      <p className="mb-8 rounded-xl bg-white p-4 text-sm ring-1 ring-border">Send campaigns from your email/SMS provider using an export of <strong>opted-in</strong> contacts only, and include the unsubscribe link. Transactional messages (order updates) don’t need marketing consent but must not contain promotions.</p>
      <h2 className="mb-4 font-display text-2xl text-plum">Promo codes</h2>
      <div className="space-y-4">
        {((coupons ?? []) as Coupon[]).map((c) => {
          const live = c.is_active && (!c.starts_at || c.starts_at <= now) && (!c.ends_at || c.ends_at > now) && (!c.usage_limit || c.times_used < c.usage_limit);
          return (
            <details key={c.id} className="rounded-2xl bg-white ring-1 ring-border">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-5"><span className="font-mono font-semibold text-plum">{c.code}</span><span className="flex items-center gap-3 text-xs text-ink-muted">{c.times_used} uses · {formatMoney(disc.get(c.id) ?? 0)} given · ends {c.ends_at ? formatDateTime(c.ends_at) : "never"} <StatusBadge status={live ? "active" : "draft"} /></span></summary>
              <AdminForm action={saveCouponAction.bind(null, c.id)} reset={false} className="grid gap-3 border-t border-border p-5 sm:grid-cols-4"><CouponFields c={c} /><Submit className="sm:w-fit">Save</Submit></AdminForm>
            </details>
          );
        })}
        <Panel title="New promo code"><AdminForm action={saveCouponAction.bind(null, null)} className="grid gap-3 sm:grid-cols-4"><CouponFields /><Submit className="sm:w-fit">Create code</Submit></AdminForm></Panel>
      </div>
    </>
  );
}
