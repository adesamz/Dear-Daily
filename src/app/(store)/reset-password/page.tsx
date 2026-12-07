import { AuthShell } from "@/components/auth/auth-shell";
import { ResetForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Set a new password", robots: { index: false } };

export default function ResetPage() {
  return <AuthShell title="Set a new password"><ResetForm /></AuthShell>;
}
