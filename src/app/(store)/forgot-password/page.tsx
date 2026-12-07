import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Reset your password", robots: { index: false } };

export default function ForgotPage() {
  return <AuthShell title="Forgot your password?" subtitle="We'll email you a secure link to set a new one."><ForgotForm /></AuthShell>;
}
