import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { formatDateTime, humanize } from "@/lib/utils";
import { StatusBadge } from "@/components/common/status-badge";
import { ContactForm } from "@/components/store/forms";

export const metadata = { title: "Support", robots: { index: false } };

export default async function SupportPage() {
  const viewer = await requireUser("/account/support");
  const sb = await createClient();
  const { data } = await sb.from("support_requests").select("id, topic, order_number, message, status, created_at").eq("user_id", viewer.id).order("created_at", { ascending: false }).limit(30);
  return (
    <div className="space-y-8">
      <h1 className="display-md">Support</h1>
      {(data ?? []).length > 0 && (
        <ul className="space-y-3">
          {data!.map((r) => (
            <li key={r.id} className="rounded-[1.5rem] bg-white p-5 ring-1 ring-border">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-plum">{humanize(r.topic)}{r.order_number ? ` · ${r.order_number}` : ""}</span><StatusBadge status={r.status} /></div>
              <p className="mt-2 line-clamp-2 text-sm">{r.message}</p>
              <p className="mt-2 text-xs text-ink-muted">{formatDateTime(r.created_at)}</p>
            </li>
          ))}
        </ul>
      )}
      <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
        <h2 className="mb-5 font-display text-xl text-plum">New request</h2>
        <ContactForm />
      </section>
    </div>
  );
}
