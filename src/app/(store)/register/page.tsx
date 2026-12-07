import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Create an account", robots: { index: false } };

export default function RegisterPage() {
  return <AuthShell title="Create your account" subtitle="Faster checkout, order history and subscriptions."><RegisterForm /></AuthShell>;
}
