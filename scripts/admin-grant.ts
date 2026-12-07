/**
 * Grant a role to an EXISTING user (who registered normally and confirmed their email).
 * No passwords are created or seeded. Requires SUPABASE_SERVICE_ROLE_KEY in the environment.
 *
 *   npm run admin:grant -- owner@example.com super_admin
 */
import { createClient } from "@supabase/supabase-js";

async function main() {
  const [email, role = "super_admin"] = process.argv.slice(2);
  if (!email) throw new Error("Usage: npm run admin:grant -- <email> [role]");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: roleRow } = await db.from("roles").select("id").eq("id", role).maybeSingle();
  if (!roleRow) throw new Error(`Unknown role "${role}"`);
  const { data: profile } = await db.from("profiles").select("id").ilike("email", email).maybeSingle();
  if (!profile) throw new Error("No user with that email. Ask them to register and confirm their email first.");
  const { error } = await db.from("user_roles").upsert({ user_id: profile.id, role_id: role }, { onConflict: "user_id,role_id" });
  if (error) throw error;
  await db.from("audit_logs").insert({ action: "role.grant.cli", entity_type: "user", entity_id: profile.id, after: { role }, context: { source: "cli" } }).then(() => undefined, () => undefined);
  console.log(`Granted ${role} to ${email}. They will be asked to set up two-step verification on first admin sign-in.`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
