import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { requestDataAction, setMarketingAction, updateProfileAction } from "@/app/actions/account";
import { ActionForm } from "@/components/common/form-state";
import { SubmitButton } from "@/components/common/submit-button";
import { ActionButton } from "@/components/common/action-button";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export const metadata = { title: "Profile & privacy", robots: { index: false } };

export default async function ProfilePage() {
  const viewer = await requireUser("/account/profile");
  const sb = await createClient();
  const [{ data: profile }, { data: consent }] = await Promise.all([
    sb.from("profiles").select("full_name, phone").eq("id", viewer.id).maybeSingle(),
    viewer.email ? createAdminClient().from("marketing_consents").select("status").eq("email", viewer.email).eq("channel", "email").maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const subscribed = consent?.status === "subscribed";
  return (
    <div className="space-y-8">
      <h1 className="display-md">Profile & privacy</h1>
      <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
        <h2 className="mb-5 font-display text-xl text-plum">Your details</h2>
        <ActionForm action={updateProfileAction} className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="pf-name">Full name</label><input id="pf-name" name="full_name" defaultValue={profile?.full_name ?? ""} required className="field" autoComplete="name" /></div>
          <div><label className="label" htmlFor="pf-phone">Mobile</label><input id="pf-phone" name="phone" defaultValue={profile?.phone ?? ""} className="field" type="tel" autoComplete="tel" /></div>
          <div className="sm:col-span-2"><p className="text-sm text-ink-muted">Email: {viewer.email}</p></div>
          <div><SubmitButton>Save details</SubmitButton></div>
        </ActionForm>
        <Button asChild variant="link" className="mt-4 px-0"><Link href="/reset-password">Change password</Link></Button>
      </section>
      <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
        <h2 className="font-display text-xl text-plum">Marketing emails</h2>
        <p className="mt-2 text-sm text-ink-muted">{subscribed ? "You're receiving news and offers." : "You're not receiving marketing emails."} Order updates are always sent.</p>
        <ActionButton className="mt-4" size="sm" variant="outline" action={setMarketingAction.bind(null, !subscribed)}>{subscribed ? "Unsubscribe" : "Subscribe to news & offers"}</ActionButton>
      </section>
      <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
        <h2 className="font-display text-xl text-plum">Your data</h2>
        <p className="mt-2 text-sm text-ink-muted">Under the Nigeria Data Protection Act you can request a copy of your personal data or ask us to delete it. Order records we are legally required to keep are retained and anonymised where possible.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <ActionButton size="sm" variant="outline" action={requestDataAction.bind(null, "export")}>Request my data</ActionButton>
          <ActionButton size="sm" variant="ghost" confirm="Request deletion of your account and personal data?" action={requestDataAction.bind(null, "deletion")}>Request account deletion</ActionButton>
        </div>
      </section>
    </div>
  );
}
