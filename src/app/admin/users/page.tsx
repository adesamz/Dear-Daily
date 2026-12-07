import { staffDb } from "@/lib/admin/data";
import { formatDate } from "@/lib/utils";
import { PageHeader, Panel, Table, Td } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { ActionButton } from "@/components/common/action-button";
import { grantRoleAction, revokeRoleAction } from "@/app/admin/_actions/growth";

export const metadata = { title: "Users & roles" };

export default async function UsersPage() {
  const { sb, viewer } = await staffDb("users.manage", "/admin/users");
  const [{ data: roles }, { data: grants }, { data: rp }] = await Promise.all([
    sb.from("roles").select("id, name, description, is_staff, requires_mfa").eq("is_staff", true).order("name"),
    sb.from("user_roles").select("user_id, role_id, granted_at"),
    sb.from("role_permissions").select("role_id, permission_id"),
  ]);
  const ids = [...new Set((grants ?? []).map((g) => g.user_id))];
  const { data: profiles } = ids.length ? await sb.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const prof = new Map((profiles ?? []).map((p) => [p.id, p]));
  const roleName = new Map((roles ?? []).map((r) => [r.id, r.name]));
  const byUser = new Map<string, { role_id: string; granted_at: string }[]>();
  for (const g of grants ?? []) byUser.set(g.user_id, [...(byUser.get(g.user_id) ?? []), g]);
  const permsOf = (role: string) => (rp ?? []).filter((x) => x.role_id === role).map((x) => x.permission_id);
  return (
    <>
      <PageHeader title="Users & roles" description="Staff sign up like anyone else, then you grant a role here. Every role except delivery requires two-factor authentication. All changes are audited." />
      <Panel title="Grant a role" className="mb-6">
        <AdminForm action={grantRoleAction} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_auto]">
          <div><label className="label" htmlFor="email">Account email</label><input id="email" name="email" type="email" required className="field !py-2 text-sm" /></div>
          <div><label className="label" htmlFor="role_id">Role</label><select id="role_id" name="role_id" className="field !py-2 text-sm">{(roles ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
          <Submit>Grant</Submit>
        </AdminForm>
      </Panel>
      <Table head={["Person", "Roles", "Since"]} empty="No staff yet.">
        {[...byUser.entries()].map(([uid, rs]) => {
          const p = prof.get(uid);
          return (
            <tr key={uid}>
              <Td><span className="font-medium">{p?.full_name || "—"}</span><span className="block text-xs text-ink-muted">{p?.email ?? uid}</span>{uid === viewer.id && <span className="text-xs font-semibold text-sage">you</span>}</Td>
              <Td><div className="flex flex-wrap gap-2">{rs.map((r) => (
                <span key={r.role_id} className="inline-flex items-center gap-1 rounded-full bg-cream px-3 py-1 text-xs font-semibold text-plum ring-1 ring-border">{roleName.get(r.role_id) ?? r.role_id}
                  {uid !== viewer.id && <ActionButton size="sm" variant="ghost" className="!h-5 !px-1 text-xs" aria-label={`Remove ${r.role_id}`} confirm={`Remove ${roleName.get(r.role_id)} from ${p?.email ?? "this user"}?`} action={revokeRoleAction.bind(null, uid, r.role_id)}>×</ActionButton>}
                </span>
              ))}</div></Td>
              <Td className="text-ink-muted">{formatDate(rs.map((r) => r.granted_at).sort()[0])}</Td>
            </tr>
          );
        })}
      </Table>
      <h2 className="mb-4 mt-10 font-display text-2xl text-plum">What each role can do</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(roles ?? []).map((r) => (
          <Panel key={r.id} title={r.name} actions={<span className="text-xs text-ink-muted">{r.requires_mfa ? "MFA required" : "no MFA"}</span>}>
            <p className="text-sm text-ink-muted">{r.description}</p>
            <p className="mt-3 text-xs leading-relaxed">{permsOf(r.id).join(" · ")}</p>
          </Panel>
        ))}
      </div>
    </>
  );
}
