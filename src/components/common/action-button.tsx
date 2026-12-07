"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";

/** Runs a server action, toasts its result and refreshes server data. Optional confirmation prompt. */
export function ActionButton({
  action,
  confirm,
  children,
  pendingLabel,
  ...props
}: Omit<ButtonProps, "onClick" | "action"> & { action: () => Promise<{ ok: boolean; message: string } | null | void>; confirm?: string; pendingLabel?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      {...props}
      disabled={pending || props.disabled}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          try {
            const res = await action();
            if (res) (res.ok ? toast.success : toast.error)(res.message);
            router.refresh();
          } catch {
            toast.error("Something went wrong. Please try again.");
          }
        });
      }}
    >
      {pending ? (pendingLabel ?? "Working…") : children}
    </Button>
  );
}
