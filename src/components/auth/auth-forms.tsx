"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { requestPasswordResetAction, signInAction, signUpAction, updatePasswordAction, type AuthState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

function Msg({ state }: { state: AuthState }) {
  if (!state) return null;
  return <p role={state.ok ? "status" : "alert"} className={state.ok ? "rounded-xl bg-sage-100 p-3 text-sm text-[var(--color-success)]" : "rounded-xl bg-[#fde8e6] p-3 text-sm text-[var(--color-danger)]"}>{state.message}</p>;
}

function PasswordInput({ id, name, autoComplete }: { id: string; name: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} name={name} type={show ? "text" : "password"} required autoComplete={autoComplete} className="pr-12" />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-plum hover:bg-blush">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signInAction, null);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="next" value={next} />
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" required autoComplete="email" /></Field>
      <Field label="Password" htmlFor="password"><PasswordInput id="password" name="password" autoComplete="current-password" /></Field>
      <div className="flex justify-end text-sm"><Link href="/forgot-password" className="font-semibold text-berry-700 hover:underline">Forgot password?</Link></div>
      <Msg state={state} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
      <p className="text-center text-sm text-ink-muted">New here? <Link href={`/register?next=${encodeURIComponent(next)}`} className="font-semibold text-plum underline">Create an account</Link></p>
    </form>
  );
}

export function RegisterForm() {
  const [state, action, pending] = useActionState(signUpAction, null);
  if (state?.ok) return <Msg state={state} />;
  return (
    <form action={action} className="space-y-5">
      <Field label="Full name" htmlFor="full_name"><Input id="full_name" name="full_name" required autoComplete="name" /></Field>
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" required autoComplete="email" /></Field>
      <Field label="Password" htmlFor="password" hint="At least 10 characters"><PasswordInput id="password" name="password" autoComplete="new-password" /></Field>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="terms" required className="mt-0.5 size-4 accent-berry" /> <span>I agree to the <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy policy</Link>.</span></label>
      <label className="flex items-start gap-2 text-sm text-ink-muted"><input type="checkbox" name="marketing" className="mt-0.5 size-4 accent-berry" /> Send me news and offers by email (optional).</label>
      <Msg state={state} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Creating account…" : "Create account"}</Button>
      <p className="text-center text-sm text-ink-muted">Already have an account? <Link href="/login" className="font-semibold text-plum underline">Sign in</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestPasswordResetAction, null);
  if (state?.ok) return <Msg state={state} />;
  return (
    <form action={action} className="space-y-5">
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" required autoComplete="email" /></Field>
      <Msg state={state} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Sending…" : "Send reset link"}</Button>
    </form>
  );
}

export function ResetForm() {
  const [state, action, pending] = useActionState(updatePasswordAction, null);
  if (state?.ok) return <div className="space-y-4"><Msg state={state} /><Button asChild className="w-full"><Link href="/account">Go to my account</Link></Button></div>;
  return (
    <form action={action} className="space-y-5">
      <Field label="New password" htmlFor="password" hint="At least 10 characters"><PasswordInput id="password" name="password" autoComplete="new-password" /></Field>
      <Field label="Confirm password" htmlFor="confirm"><PasswordInput id="confirm" name="confirm" autoComplete="new-password" /></Field>
      <Msg state={state} />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Saving…" : "Update password"}</Button>
    </form>
  );
}
