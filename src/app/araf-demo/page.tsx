import { redirect } from "next/navigation";

import { ArafDemoDashboard } from "@/components/araf-demo/dashboard";
import { getArafDemoProfile } from "@/lib/araf-demo/profile";
import { getArafAccountData } from "@/lib/araf-demo/account-data";

export const metadata = {
  title: "Pay with ARAF customer portal demo",
  robots: { index: false },
};

// This route validates a per-request D&D session, so it cannot be part of the static shell.
export const instant = false;

export default async function ArafDemoPage() {
  const profile = await getArafDemoProfile();
  if (!profile) redirect("/login?next=/araf-demo");
  const account = await getArafAccountData(profile.id);

  return <ArafDemoDashboard profile={profile} account={account} />;
}
