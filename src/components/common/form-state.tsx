"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

type State = { ok: boolean; message: string } | null;

/** A <form> bound to a server action with toast feedback. */
export function ActionForm({ action, children, className, resetOnSuccess = false }: { action: (s: State, f: FormData) => Promise<State>; children: React.ReactNode; className?: string; resetOnSuccess?: boolean }) {
  const router = useRouter();
  const [state, formAction] = useActionState(action, null);
  useEffect(() => {
    if (!state) return;
    (state.ok ? toast.success : toast.error)(state.message);
    if (state.ok) router.refresh();
  }, [state, router]);
  return (
    <form action={formAction} className={className} key={resetOnSuccess && state?.ok ? String(Math.random()) : undefined}>
      {children}
    </form>
  );
}
