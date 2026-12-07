import { AdminForm, Submit } from "@/components/admin/forms";
import { saveSettingsAction } from "@/app/admin/_actions/settings";
import { minorToMajorString } from "@/lib/money";
import { DEFAULT_BRAND_COLORS } from "@/lib/brand";

type V = Record<string, unknown>;
const input = "field !py-2 text-sm";
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const majorOrBlank = (v: unknown) => (typeof v === "number" ? minorToMajorString(v) : "");

function Text({ name, label, v, hint, ...rest }: { name: string; label: string; v: unknown; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = `set-${name}`;
  return <div><label className="label" htmlFor={id}>{label}</label><input id={id} name={name} defaultValue={str(v)} className={input} {...rest} />{hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}</div>;
}
function Check({ name, label, v }: { name: string; label: string; v: unknown }) {
  return <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={name} defaultChecked={Boolean(v)} className="size-4 accent-plum" />{label}</label>;
}

export function BrandForm({ value }: { value: V }) {
  const colors = { ...DEFAULT_BRAND_COLORS, ...((value.colors ?? {}) as Record<string, string>) };
  return (
    <AdminForm action={saveSettingsAction.bind(null, "brand")} reset={false} className="grid gap-3 sm:grid-cols-2">
      <Text name="name" label="Brand name" v={value.name} required />
      <Text name="tagline" label="Tagline" v={value.tagline} />
      <div className="sm:col-span-2"><Text name="logo_url" label="Logo URL (https)" v={value.logo_url} placeholder="Upload in Media, then paste the link" /></div>
      <fieldset className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-4">
        <legend className="label">Colours (checked for WCAG contrast before saving)</legend>
        {Object.entries(colors).map(([k, c]) => (
          <label key={k} className="flex items-center gap-2 text-sm capitalize"><input type="color" name={`color_${k}`} defaultValue={c.toLowerCase()} className="h-9 w-12 cursor-pointer rounded border border-border" />{k}</label>
        ))}
      </fieldset>
      <Submit className="sm:col-span-2 sm:w-fit">Save brand</Submit>
    </AdminForm>
  );
}

export function AnnouncementForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "announcement")} reset={false} className="space-y-3">
      <Check name="enabled" label="Show announcement bar" v={value.enabled} />
      <div><label className="label" htmlFor="set-messages">Messages (one per line, rotates)</label><textarea id="set-messages" name="messages" rows={3} defaultValue={((value.messages ?? []) as string[]).join("\n")} className={input} /></div>
      <Submit>Save</Submit>
    </AdminForm>
  );
}

export function SeoForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "seo")} reset={false} className="space-y-3">
      <Text name="title" label="Default title" v={value.title} maxLength={70} />
      <Text name="description" label="Default description" v={value.description} maxLength={170} />
      <Text name="og_image" label="Share image URL (https)" v={value.og_image} />
      <Submit>Save</Submit>
    </AdminForm>
  );
}

export function SocialForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "social")} reset={false} className="grid gap-3 sm:grid-cols-2">
      {["instagram", "tiktok", "x", "facebook"].map((k) => <Text key={k} name={k} label={k === "x" ? "X" : k[0].toUpperCase() + k.slice(1)} v={value[k]} placeholder="https://" />)}
      <Submit className="sm:w-fit">Save</Submit>
    </AdminForm>
  );
}

export function ContactForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "contact")} reset={false} className="grid gap-3 sm:grid-cols-2">
      <Text name="email" label="Email" v={value.email} type="email" />
      <Text name="phone" label="Phone" v={value.phone} />
      <Text name="whatsapp" label="WhatsApp" v={value.whatsapp} />
      <Text name="hours" label="Opening hours" v={value.hours} />
      <div className="sm:col-span-2"><Text name="address" label="Address" v={value.address} /></div>
      <Submit className="sm:w-fit">Save</Submit>
    </AdminForm>
  );
}

export function CommerceForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "commerce")} reset={false} className="grid gap-3 sm:grid-cols-2">
      <Text name="reservation_minutes" label="Hold stock while paying (minutes)" v={value.reservation_minutes ?? 30} type="number" min={10} max={240} />
      <Text name="min_shelf_life_days" label="Min. remaining shelf life to sell (days)" v={value.min_shelf_life_days ?? 1} type="number" min={0} max={30} hint="Batches closer to expiry than this are not sold." />
      <div className="grid gap-2 sm:col-span-2 sm:grid-cols-3">
        <Check name="guest_checkout" label="Guest checkout" v={value.guest_checkout} />
        <Check name="subscriptions_enabled" label="Subscriptions" v={value.subscriptions_enabled} />
        <Check name="corporate_enabled" label="Corporate orders" v={value.corporate_enabled} />
        <Check name="reviews_enabled" label="Reviews" v={value.reviews_enabled} />
        <Check name="wishlist_enabled" label="Wishlist" v={value.wishlist_enabled} />
      </div>
      <Submit className="sm:w-fit">Save</Submit>
    </AdminForm>
  );
}

export function TaxForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "tax")} reset={false} className="grid gap-3 sm:grid-cols-2">
      <Text name="label" label="Label" v={value.label ?? "VAT"} />
      <Text name="rate_percent" label="Rate (%)" v={typeof value.rate_bp === "number" ? value.rate_bp / 100 : 7.5} inputMode="decimal" />
      <Check name="enabled" label="Charge tax" v={value.enabled} />
      <Check name="inclusive" label="Prices already include tax" v={value.inclusive} />
      <p className="text-xs text-ink-muted sm:col-span-2">Confirm your tax position with a qualified adviser before enabling.</p>
      <Submit className="sm:w-fit">Save</Submit>
    </AdminForm>
  );
}

export function NotificationsForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "notifications")} reset={false} className="grid gap-3 sm:grid-cols-3">
      <Text name="admin_email" label="Operations alert email" v={value.admin_email} type="email" />
      <Text name="low_stock_threshold" label="Low-stock threshold" v={value.low_stock_threshold ?? 10} type="number" min={0} />
      <Text name="near_expiry_days" label="Near-expiry warning (days)" v={value.near_expiry_days ?? 3} type="number" min={0} max={30} />
      <Submit className="sm:w-fit">Save</Submit>
    </AdminForm>
  );
}

export function BankTransferForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "bank_transfer")} reset={false} className="grid gap-3 sm:grid-cols-2">
      <Text name="bank_name" label="Bank" v={value.bank_name} />
      <Text name="account_name" label="Account name" v={value.account_name} />
      <Text name="account_number" label="Account number (NUBAN)" v={value.account_number} inputMode="numeric" pattern="\d{10}" />
      <Text name="expiry_hours" label="Hold order for (hours)" v={value.expiry_hours ?? 24} type="number" min={1} max={168} />
      <div className="sm:col-span-2"><label className="label" htmlFor="set-instructions">Instructions to customer</label><textarea id="set-instructions" name="instructions" rows={2} defaultValue={str(value.instructions)} className={input} /></div>
      <p className="text-xs text-ink-muted sm:col-span-2">Use only the business’s real account. Uploaded receipts never confirm an order — a finance officer verifies each transfer against the bank statement.</p>
      <Submit className="sm:w-fit">Save</Submit>
    </AdminForm>
  );
}

export function ArafSettingsForm({ value }: { value: V }) {
  return (
    <AdminForm action={saveSettingsAction.bind(null, "araf")} reset={false} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><Check name="display" label="Show Pay with ARAF to eligible customers" v={value.display} /></div>
      <Text name="min_order" label="Minimum order (₦)" v={majorOrBlank(value.min_order_minor)} inputMode="decimal" />
      <Text name="max_order" label="Maximum order (₦)" v={majorOrBlank(value.max_order_minor)} inputMode="decimal" />
      <div className="sm:col-span-2"><Text name="eligible_category_ids" label="Eligible category IDs (blank = all)" v={((value.eligible_category_ids ?? []) as string[]).join(", ")} /></div>
      <div className="sm:col-span-2"><Text name="eligible_product_ids" label="Eligible product IDs (blank = per-product flag)" v={((value.eligible_product_ids ?? []) as string[]).join(", ")} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="set-disclosure">Customer disclosure</label><textarea id="set-disclosure" name="disclosure" rows={4} defaultValue={str(value.disclosure)} className={input} /></div>
      <Submit className="sm:w-fit">Save</Submit>
    </AdminForm>
  );
}
