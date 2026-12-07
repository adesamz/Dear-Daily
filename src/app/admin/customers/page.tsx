import Link from "next/link";
import { staffDb, one, pageOf, likeSafe } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, humanize } from "@/lib/utils";
import { PageHeader, Panel, Table, Td, FilterBar } from "@/components/admin/ui";
import { ActionButton } from "@/components/common/action-button";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { updateSupportAction, reviewCorporateAction } from "@/app/admin/_actions/operations";

export const metadata = { title: "Customers" };
const PAGE = 40;
const TABS = [["customers", "Customers"], ["support", "Support requests"], ["corporate", "Corporate"]] as const;

export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  const sp = await searchParams;
  const { sb, viewer } = await staffDb("customers.read", "/admin/customers");
  const tab = one(sp.tab) ?? "customers";
  const can = (p: Parameters<typeof viewer.permissions.has>[0]) => viewer.permissions.has(p);
  return (
    <>
      <PageHeader title="Customers" description="Customer records are personal data under the NDPA: view only what you need, and never export or share them outside the business." />
      <nav aria-label="Customer sections" className="mb-6 flex flex-wrap gap-2 text-sm">
        {TABS.filter(([k]) => k === "customers" || (k === "support" ? can("support.manage") : can("corporate.manage"))).map(([k, l]) => (
          <Link key={k} href={`?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`rounded-full px-4 py-2 font-semibold ${tab === k ? "bg-plum text-white" : "bg-white text-plum ring-1 ring-border"}`}>{l}</Link>
        ))}
      </nav>
      {tab === "support" && can("support.manage") ? <Support sb={sb} sp={sp} /> : tab === "corporate" && can("corporate.manage") ? <Corporate sb={sb} /> : <Customers sb={sb} sp={sp} />}
    </>
  );
}

type SB = Awaited<ReturnType<typeof staffDb>>["sb"];
type SPx = Record<string, string | string[] | undefined>;

async function Customers({ sb, sp }: { sb: SB; sp: SPx }) {
  const page = pageOf(sp);
  const q = likeSafe(one(sp.q) ?? "");
  const selected = one(sp.id);
  let query = sb.from("customers").select("id, user_id, email, phone, full_name, is_corporate, created_at", { count: "exact" });
  if (q) query = query.or(`email.ilike.%${q}%,full_name.ilike.%${q}%,phone.ilike.%${q}%`);
  const { data, count } = await query.order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const ids = (data ?? []).map((c) => c.id);
  const { data: orders } = ids.length
    ? await sb.from("orders").select("customer_id, total_minor, payment_status, placed_at").in("customer_id", ids).eq("environment", "live")
    : { data: [] as { customer_id: string; total_minor: number; payment_status: string; placed_at: string }[] };
  const stats = new Map<string, { n: number; spent: number; last: string }>();
  for (const o of orders ?? []) {
    const s = stats.get(o.customer_id) ?? { n: 0, spent: 0, last: "" };
    s.n++;
    if (["paid", "partially_refunded"].includes(o.payment_status)) s.spent += Number(o.total_minor);
    if (o.placed_at > s.last) s.last = o.placed_at;
    stats.set(o.customer_id, s);
  }
  const detail = selected ? await customerDetail(sb, selected) : null;
  return (
    <>
      <FilterBar>
        <input type="hidden" name="tab" value="customers" />
        <input name="q" defaultValue={one(sp.q)} placeholder="Name, email or phone" aria-label="Search customers" className="field !w-72 !py-2 text-sm" />
        <Button type="submit" size="sm">Search</Button>
      </FilterBar>
      {detail}
      <Table head={["Customer", "Contact", "Account", "Live orders", "Paid spend", "Last order", "Joined"]} empty="No customers yet.">
        {(data ?? []).map((c) => {
          const s = stats.get(c.id);
          return (
            <tr key={c.id}>
              <Td><Link href={`?tab=customers&id=${c.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className="font-semibold text-plum hover:underline">{c.full_name || "—"}</Link>{c.is_corporate && <span className="ml-2 text-xs text-ink-muted">corporate</span>}</Td>
              <Td className="text-xs">{c.email}<span className="block text-ink-muted">{c.phone}</span></Td>
              <Td className="text-xs">{c.user_id ? "Registered" : "Guest"}</Td>
              <Td className="tabular-nums">{s?.n ?? 0}</Td>
              <Td className="tabular-nums">{formatMoney(s?.spent ?? 0)}</Td>
              <Td className="text-ink-muted">{s?.last ? formatDate(s.last) : "—"}</Td>
              <Td className="text-ink-muted">{formatDate(c.created_at)}</Td>
            </tr>
          );
        })}
      </Table>
      <div className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={`?tab=customers&page=${page - 1}`} className="font-semibold text-plum">← Previous</Link> : <span />}
        {(count ?? 0) > page * PAGE && <Link href={`?tab=customers&page=${page + 1}`} className="font-semibold text-plum">Next →</Link>}
      </div>
    </>
  );
}

async function customerDetail(sb: SB, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data: c } = await sb.from("customers").select("id, user_id, email, phone, full_name, created_at").eq("id", id).maybeSingle();
  if (!c) return null;
  const [{ data: orders }, { data: addresses }, { data: consents }] = await Promise.all([
    sb.from("orders").select("id, order_number, placed_at, total_minor, payment_status, fulfilment_status, environment").eq("customer_id", id).order("placed_at", { ascending: false }).limit(20),
    sb.from("customer_addresses").select("id, label, street, city, state").eq("customer_id", id),
    c.user_id
      ? sb.from("marketing_consents").select("channel, status, consented_at, withdrawn_at").or(`user_id.eq.${c.user_id},email.eq."${String(c.email).replace(/["\\]/g, "")}"`)
      : sb.from("marketing_consents").select("channel, status, consented_at, withdrawn_at").eq("email", c.email),
  ]);
  return (
    <Panel title={c.full_name || c.email} className="mb-6" actions={<Link href="?tab=customers" className="text-xs font-semibold text-plum underline">Close</Link>}>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="text-sm"><p>{c.email}</p><p>{c.phone ?? "No phone"}</p><p className="mt-2 text-xs text-ink-muted">Customer since {formatDate(c.created_at)} · {c.user_id ? "registered account" : "guest checkouts only"}</p>
          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-ink-muted">Marketing consent</h3>
          <ul className="mt-1 text-xs">{(consents ?? []).map((m, i) => <li key={i}>{humanize(m.channel)}: <StatusBadge status={m.status === "subscribed" ? "active" : m.status} /> {formatDate(m.status === "subscribed" ? m.consented_at : m.withdrawn_at)}</li>)}{!(consents ?? []).length && <li className="text-ink-muted">No consent recorded — do not send marketing.</li>}</ul>
        </div>
        <div className="text-sm"><h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Addresses</h3><ul className="mt-1 space-y-1">{(addresses ?? []).map((a) => <li key={a.id}>{a.label && <strong>{a.label}: </strong>}{a.street}, {a.city}, {a.state}</li>)}{!(addresses ?? []).length && <li className="text-ink-muted">None saved.</li>}</ul></div>
        <div className="text-sm"><h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Recent orders</h3><ul className="mt-1 space-y-1">{(orders ?? []).map((o) => <li key={o.id} className="flex justify-between gap-2"><Link href={`/admin/orders/${o.id}`} className="font-semibold text-plum hover:underline">{o.order_number}{o.environment === "test" && " (test)"}</Link><span className="text-xs">{formatMoney(o.total_minor)} · {humanize(o.fulfilment_status)}</span></li>)}</ul></div>
      </div>
    </Panel>
  );
}

async function Support({ sb, sp }: { sb: SB; sp: SPx }) {
  const status = one(sp.status) ?? "open";
  let q = sb.from("support_requests").select("*").order("created_at", { ascending: false }).limit(100);
  if (status !== "all") q = q.eq("status", status);
  const { data } = await q;
  return (
    <>
      <div className="mb-4 flex gap-2 text-sm">{["open", "in_progress", "resolved", "closed", "all"].map((s) => <Link key={s} href={`?tab=support&status=${s}`} className={`rounded-full px-3 py-1.5 ${s === status ? "bg-plum text-white" : "bg-white ring-1 ring-border"}`}>{humanize(s)}</Link>)}</div>
      <div className="space-y-3">
        {(data ?? []).map((r) => (
          <Panel key={r.id} title={humanize(r.topic)} actions={<StatusBadge status={r.status} />}>
            <p className="whitespace-pre-line text-sm">{r.message}</p>
            <p className="mt-2 text-xs text-ink-muted">{r.name} · {r.email}{r.phone && ` · ${r.phone}`}{r.order_number && ` · order ${r.order_number}`} · {formatDateTime(r.created_at)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline"><a href={`mailto:${r.email}?subject=${encodeURIComponent(`Re: your ${humanize(r.topic).toLowerCase()} request`)}`}>Reply by email</a></Button>
              {r.status !== "in_progress" && <ActionButton size="sm" variant="ghost" action={updateSupportAction.bind(null, r.id, "in_progress")}>Take it</ActionButton>}
              {r.status !== "resolved" && <ActionButton size="sm" variant="ghost" action={updateSupportAction.bind(null, r.id, "resolved")}>Resolved</ActionButton>}
              {r.status !== "closed" && <ActionButton size="sm" variant="ghost" action={updateSupportAction.bind(null, r.id, "closed")}>Close</ActionButton>}
            </div>
          </Panel>
        ))}
        {!(data ?? []).length && <p className="text-sm text-ink-muted">No requests.</p>}
      </div>
    </>
  );
}

async function Corporate({ sb }: { sb: SB }) {
  const [{ data: accounts }, { data: quotes }] = await Promise.all([
    sb.from("corporate_accounts").select("*").order("created_at", { ascending: false }).limit(100),
    sb.from("quotations").select("id, company_name, email, status, requested_items, requested_delivery_date, created_at").order("created_at", { ascending: false }).limit(50),
  ]);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Account applications">
        <ul className="divide-y divide-border text-sm">
          {(accounts ?? []).map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div><p className="font-semibold">{a.company_name}</p><p className="text-xs text-ink-muted">{a.contact_name} · {a.email} · {a.phone} · {humanize(a.business_type)}{a.expected_monthly_volume && ` · ${a.expected_monthly_volume}`}</p></div>
              <div className="flex items-center gap-2"><StatusBadge status={a.status} />{a.status === "pending" && <><ActionButton size="sm" action={reviewCorporateAction.bind(null, a.id, "approved")}>Approve</ActionButton><ActionButton size="sm" variant="ghost" action={reviewCorporateAction.bind(null, a.id, "rejected")}>Decline</ActionButton></>}</div>
            </li>
          ))}
          {!(accounts ?? []).length && <li className="py-2 text-ink-muted">No applications.</li>}
        </ul>
      </Panel>
      <Panel title="Quotation requests">
        <ul className="divide-y divide-border text-sm">
          {(quotes ?? []).map((q) => (
            <li key={q.id} className="py-3"><div className="flex justify-between"><span className="font-semibold">{q.company_name}</span><StatusBadge status={q.status} /></div><p className="text-xs text-ink-muted">{q.email} · wanted {formatDate(q.requested_delivery_date)} · {formatDateTime(q.created_at)}</p><pre className="mt-1 whitespace-pre-wrap text-xs">{typeof q.requested_items === "string" ? q.requested_items : JSON.stringify(q.requested_items, null, 1)}</pre></li>
          ))}
          {!(quotes ?? []).length && <li className="py-2 text-ink-muted">No requests.</li>}
        </ul>
      </Panel>
    </div>
  );
}
