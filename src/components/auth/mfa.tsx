"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

type Stage = { kind: "loading" } | { kind: "enroll"; factorId: string; qr: string; secret: string } | { kind: "verify"; factorId: string } | { kind: "error"; message: string };

/** TOTP multi-factor: enrol an authenticator app on first use, then verify to upgrade the session to aal2. */
export function MfaPanel({ next }: { next: string }) {
  const [stage, setStage] = useState<Stage>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = createClient();
    (async () => {
      const { data, error } = await sb.auth.mfa.listFactors();
      if (error) return setStage({ kind: "error", message: "Please sign in again." });
      const verified = data.totp.find((f) => f.status === "verified");
      if (verified) return setStage({ kind: "verify", factorId: verified.id });
      // Clean up abandoned, unverified enrolments before starting a new one.
      for (const f of data.all.filter((f) => f.status === "unverified")) await sb.auth.mfa.unenroll({ factorId: f.id });
      const enrol = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
      if (enrol.error) return setStage({ kind: "error", message: "Couldn't start set-up. Please try again." });
      setStage({ kind: "enroll", factorId: enrol.data.id, qr: enrol.data.totp.qr_code, secret: enrol.data.totp.secret });
    })();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (stage.kind !== "enroll" && stage.kind !== "verify") return;
    setBusy(true);
    setError(null);
    const sb = createClient();
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: stage.factorId, code: code.trim() });
    if (error) {
      setError("That code didn't work. Check your authenticator app and try again.");
      setBusy(false);
      return;
    }
    window.location.assign(next);
  }

  if (stage.kind === "loading") return <p className="text-ink-muted">Preparing…</p>;
  if (stage.kind === "error") return <p role="alert" className="text-[var(--color-danger)]">{stage.message}</p>;
  return (
    <form onSubmit={submit} className="space-y-5">
      {stage.kind === "enroll" && (
        <div className="space-y-3">
          <p className="text-sm">Scan this QR code with an authenticator app (Google Authenticator, 1Password, Authy…), then enter the 6-digit code.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={stage.qr} alt="QR code for your authenticator app" className="mx-auto size-48 rounded-xl bg-white p-2 ring-1 ring-border" />
          <details className="text-xs text-ink-muted"><summary className="cursor-pointer">Can&apos;t scan? Enter this key manually</summary><code className="mt-2 block break-all rounded bg-cream p-2">{stage.secret}</code></details>
        </div>
      )}
      <Field label="6-digit code" htmlFor="code">
        <Input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      </Field>
      {error && <p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={busy || code.length !== 6}>{busy ? "Verifying…" : "Verify"}</Button>
    </form>
  );
}
