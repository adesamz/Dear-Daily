"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { courierUpdateAction } from "@/app/actions/delivery";
import { Button } from "@/components/ui/button";

export function CourierActions({ deliveryId, status, fulfilmentStatus }: { deliveryId: string; status: string; fulfilmentStatus: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(courierUpdateAction, null);
  // The chosen sub-form closes after a successful update: it stays open only while no newer success exists.
  const [chosen, setChosen] = useState<{ mode: "none" | "delivered" | "failed"; at: typeof state }>({ mode: "none", at: null });
  const mode = state?.ok && state !== chosen.at ? "none" : chosen.mode;
  const setMode = (m: "none" | "delivered" | "failed") => setChosen({ mode: m, at: state });
  useEffect(() => {
    if (!state) return;
    (state.ok ? toast.success : toast.error)(state.message);
    if (state.ok) router.refresh();
  }, [state, router]);
  if (["delivered", "returned", "cancelled"].includes(status)) return <p className="rounded-2xl bg-sage-100 p-4 text-center font-semibold text-[var(--color-success)]">Completed</p>;
  const simple = (act: string, label: string) => (
    <form action={action}><input type="hidden" name="delivery_id" value={deliveryId} /><input type="hidden" name="action" value={act} /><Button type="submit" size="lg" className="w-full" disabled={pending}>{label}</Button></form>
  );
  return (
    <section className="space-y-3">
      {["assigned", "pending", "failed"].includes(status) && simple("collected", "I've collected the order")}
      {status === "collected" && fulfilmentStatus !== "out_for_delivery" && simple("out_for_delivery", "Start delivery")}
      {(status === "out_for_delivery" || fulfilmentStatus === "out_for_delivery") && mode === "none" && (
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" onClick={() => setMode("delivered")}>Delivered</Button>
          <Button size="lg" variant="outline" onClick={() => setMode("failed")}>Couldn&apos;t deliver</Button>
        </div>
      )}
      {mode !== "none" && (
        <form action={action} className="space-y-3 rounded-2xl bg-white p-5 ring-1 ring-border">
          <input type="hidden" name="delivery_id" value={deliveryId} />
          <input type="hidden" name="action" value={mode} />
          {mode === "delivered" ? (
            <>
              <div><label className="label" htmlFor="rn">Received by</label><input id="rn" name="recipient_name" required className="field" /></div>
              <div><label className="label" htmlFor="pf">Proof photo (optional)</label><input id="pf" name="proof" type="file" accept="image/*" capture="environment" className="block w-full text-sm" /></div>
            </>
          ) : (
            <div><label className="label" htmlFor="rs">What happened?</label><select id="rs" name="reason" required className="field"><option value="">Choose…</option><option>Customer unreachable</option><option>Customer not available</option><option>Wrong or incomplete address</option><option>Customer refused delivery</option><option>Product issue</option><option>Vehicle or safety issue</option></select></div>
          )}
          <div><label className="label" htmlFor="nt">Note (optional)</label><input id="nt" name="note" className="field" maxLength={300} /></div>
          <div className="flex gap-3"><Button type="submit" disabled={pending} className="flex-1">{pending ? "Saving…" : "Confirm"}</Button><Button type="button" variant="ghost" onClick={() => setMode("none")}>Back</Button></div>
        </form>
      )}
    </section>
  );
}
