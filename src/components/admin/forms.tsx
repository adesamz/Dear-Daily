"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";

type State = { ok: boolean; message: string } | null;

/** Admin form bound to a server action: toast result, refresh data, optionally reset. */
export function AdminForm({ action, children, className, reset = true }: { action: (s: State, f: FormData) => Promise<State>; children: React.ReactNode; className?: string; reset?: boolean }) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState(action, null);
  useEffect(() => {
    if (!state) return;
    (state.ok ? toast.success : toast.error)(state.message);
    if (state.ok) {
      if (reset) ref.current?.reset();
      router.refresh();
    }
  }, [state, router, reset]);
  return (
    <form ref={ref} action={formAction} className={className} aria-busy={pending}>
      <fieldset disabled={pending} className="contents">{children}</fieldset>
    </form>
  );
}

export function Submit({ children, ...props }: ButtonProps) {
  return <Button type="submit" size="sm" {...props}>{children}</Button>;
}
