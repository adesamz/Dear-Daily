"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/env";
import { safeNextPath } from "@/lib/utils";
import { logger } from "@/lib/logger";

export type AuthState = { ok: boolean; message: string } | null;

const email = z.string().trim().toLowerCase().email();
const password = z.string().min(10, "Use at least 10 characters").max(128);

async function limited(key: string, max: number) {
  try {
    await enforceRateLimit(key, max, 15 * 60_000);
    return null;
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

export async function signInAction(_: AuthState, form: FormData): Promise<AuthState> {
  const rl = await limited("login", 10);
  if (rl) return rl;
  const parsed = z.object({ email, password: z.string().min(1).max(128) }).safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { ok: false, message: "Enter your email and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Generic message: never reveal whether an account exists.
  if (error) {
    if (error.code === "email_not_confirmed") return { ok: false, message: "Please confirm your email address first — check your inbox." };
    if (error.status === 429) return { ok: false, message: "Too many sign-in attempts. Please wait a few minutes and try again." };
    return { ok: false, message: "Incorrect email or password." };
  }
  const { data: userData } = await supabase.auth.getUser();
  if (userData.user) {
    const { data: staff } = await createAdminClient()
      .from("user_roles")
      .select("roles!inner(is_staff)")
      .eq("user_id", userData.user.id)
      .eq("roles.is_staff", true)
      .limit(1);
    if (staff && staff.length > 0) redirect("/admin");
  }
  redirect(safeNextPath(String(form.get("next") ?? ""), "/account"));
}

export async function signUpAction(_: AuthState, form: FormData): Promise<AuthState> {
  const rl = await limited("register", 5);
  if (rl) return rl;
  const parsed = z
    .object({ full_name: z.string().trim().min(2).max(120), email, password, terms: z.literal("on"), marketing: z.string().optional() })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, message: first.path[0] === "password" ? first.message : first.path[0] === "terms" ? "Please accept the terms." : "Please complete all fields." };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${siteUrl()}/auth/callback?next=/account`,
      data: { full_name: parsed.data.full_name, marketing_consent: parsed.data.marketing === "on" },
    },
  });
  if (error) {
    logger.warn("auth.signup_failed", { code: error.code });
    if (error.code === "weak_password") return { ok: false, message: "Please choose a stronger password." };
  }
  // Same response whether or not the email is already registered (prevents account enumeration).
  return { ok: true, message: "Check your email to confirm your account, then sign in." };
}

export async function requestPasswordResetAction(_: AuthState, form: FormData): Promise<AuthState> {
  const rl = await limited("reset", 5);
  if (rl) return rl;
  const parsed = email.safeParse(form.get("email"));
  if (parsed.success) {
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${siteUrl()}/auth/callback?next=/reset-password` });
  }
  return { ok: true, message: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePasswordAction(_: AuthState, form: FormData): Promise<AuthState> {
  const rl = await limited("update-password", 10);
  if (rl) return rl;
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { ok: false, message: "Passwords don't match." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return { ok: false, message: "Your reset link has expired. Please request a new one." };
  const { error } = await supabase.auth.updateUser({ password: p.data });
  if (error) return { ok: false, message: error.code === "same_password" ? "Choose a password you haven't used before." : "Couldn't update your password. Please try again." };
  return { ok: true, message: "Your password has been updated." };
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
