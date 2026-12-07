import { Suspense } from "react";
import { UnsubscribeForm } from "@/components/store/unsubscribe-form";

export const metadata = { title: "Unsubscribe", robots: { index: false } };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  return token ? <UnsubscribeForm token={token} /> : <p className="text-ink-muted">This link is missing its token.</p>;
}

export default function UnsubscribePage({ searchParams }: PageProps<"/unsubscribe">) {
  return (
    <section className="container-page max-w-xl py-24 text-center">
      <h1 className="display-lg mb-8">Email preferences</h1>
      <Suspense fallback={null}><Body searchParams={searchParams} /></Suspense>
    </section>
  );
}
