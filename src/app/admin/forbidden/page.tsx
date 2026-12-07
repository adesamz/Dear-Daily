import Link from "next/link";

export const metadata = { title: "Access denied" };

export default function Forbidden() {
  return (
    <div className="mx-auto max-w-lg py-20 text-center">
      <h1 className="font-display text-3xl text-plum">You don&apos;t have access to that area</h1>
      <p className="mt-3 text-ink-muted">Your role doesn&apos;t include this permission. Ask a Super Admin if you need it.</p>
      <Link href="/admin" className="mt-6 inline-block font-semibold text-plum underline">Back to dashboard</Link>
    </div>
  );
}
