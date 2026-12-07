import Link from "next/link";
import { staffDb, one, pageOf } from "@/lib/admin/data";
import { formatDateTime, humanize } from "@/lib/utils";
import { PageHeader, Table, Td, FilterBar } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { redact } from "@/lib/redact";

export const metadata = { title: "Audit log" };
const PAGE = 50;

function diff(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  if (!before || !after) return null;
  const keys = Object.keys(after).filter((k) => !["updated_at", "search"].includes(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  return keys.slice(0, 8).map((k) => `${k}: ${JSON.stringify(before[k])?.slice(0, 40)} → ${JSON.stringify(after[k])?.slice(0, 40)}`);
}

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit-logs">) {
  const sp = await searchParams;
  const { sb } = await staffDb("audit.read", "/admin/audit-logs");
  const page = pageOf(sp);
  const entity = one(sp.entity);
  const action = one(sp.action);
  let q = sb.from("audit_logs").select("id, actor_id, actor_role, action, entity_type, entity_id, before, after, context, created_at", { count: "exact" });
  if (entity) q = q.eq("entity_type", entity);
  if (action) q = q.eq("action", action);
  const { data, count } = await q.order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const actorIds = [...new Set((data ?? []).map((r) => r.actor_id).filter(Boolean))] as string[];
  const { data: actors } = actorIds.length ? await sb.from("profiles").select("id, email").in("id", actorIds) : { data: [] };
  const who = new Map((actors ?? []).map((a) => [a.id, a.email]));
  const ENTITIES = ["products", "product_variants", "categories", "collections", "orders", "payments", "refunds", "inventory_batches", "user_roles", "role_permissions", "site_settings", "payment_providers", "content_pages", "coupons"];
  return (
    <>
      <PageHeader title="Audit log" description={`${count ?? 0} entries. Append-only: entries can't be edited or deleted. Sensitive values are redacted.`} />
      <FilterBar>
        <select name="entity" defaultValue={entity ?? ""} aria-label="Entity" className="field !w-auto !py-2 text-sm"><option value="">All records</option>{ENTITIES.map((e) => <option key={e} value={e}>{humanize(e)}</option>)}</select>
        <input name="action" defaultValue={action} placeholder="Action (e.g. update)" aria-label="Action" className="field !w-48 !py-2 text-sm" />
        <Button type="submit" size="sm">Filter</Button>
      </FilterBar>
      <Table head={["When", "Who", "Action", "Record", "Change"]} empty="No entries.">
        {(data ?? []).map((r) => {
          const changes = diff(redact(r.before) as Record<string, unknown> | null, redact(r.after) as Record<string, unknown> | null);
          return (
            <tr key={r.id}>
              <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(r.created_at)}</Td>
              <Td className="text-xs">{r.actor_id ? who.get(r.actor_id) ?? r.actor_id.slice(0, 8) : "system"}<span className="block text-ink-muted">{r.actor_role}</span></Td>
              <Td className="font-medium">{humanize(r.action)}</Td>
              <Td className="text-xs">{humanize(r.entity_type)}<span className="block font-mono text-ink-muted">{r.entity_id?.slice(0, 13)}</span></Td>
              <Td className="max-w-md text-xs">{changes ? changes.map((c, i) => <span key={i} className="block truncate">{c}</span>) : <span className="text-ink-muted">{JSON.stringify(redact(r.after ?? r.context ?? r.before))?.slice(0, 140)}</span>}</Td>
            </tr>
          );
        })}
      </Table>
      <div className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={`?page=${page - 1}${entity ? `&entity=${entity}` : ""}`} className="font-semibold text-plum">← Newer</Link> : <span />}
        {(count ?? 0) > page * PAGE && <Link href={`?page=${page + 1}${entity ? `&entity=${entity}` : ""}`} className="font-semibold text-plum">Older →</Link>}
      </div>
    </>
  );
}
