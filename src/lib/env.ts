import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
  PAYMENT_ENVIRONMENT: z.enum(["test", "live"]).default("test"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  CRON_SECRET: z.string().min(16).optional(),
  PAYSTACK_SECRET_KEY: z.string().optional(),
  FLUTTERWAVE_SECRET_KEY: z.string().optional(),
  FLUTTERWAVE_WEBHOOK_HASH: z.string().optional(),
  ARAF_MODE: z.enum(["simulator", "live", "disabled"]).default("disabled"),
  ARAF_BASE_URL: z.string().url().optional().or(z.literal("")),
  ARAF_CLIENT_ID: z.string().optional(),
  ARAF_CLIENT_SECRET: z.string().optional(),
  ARAF_MERCHANT_ID: z.string().optional(),
  ARAF_WEBHOOK_SECRET: z.string().optional(),
  ARAF_RETURN_URL: z.string().optional(),
  ARAF_CANCEL_URL: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  TERMII_API_KEY: z.string().optional(),
  TERMII_SENDER_ID: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated server environment. Throws a clear error listing missing/invalid keys (never their values). */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server environment configuration: ${keys}`);
  }
  if (parsed.data.NODE_ENV === "production" && parsed.data.ARAF_MODE === "simulator") {
    // The ARAF simulator must never run in production.
    parsed.data.ARAF_MODE = "disabled";
  }
  cached = parsed.data;
  return cached;
}

export const siteUrl = () => env().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
