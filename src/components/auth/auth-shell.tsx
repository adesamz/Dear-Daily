export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="container-page flex justify-center py-14 sm:py-20">
      <div className="w-full max-w-md rounded-[2rem] bg-white p-7 ring-1 ring-border sm:p-10">
        <h1 className="display-md">{title}</h1>
        {subtitle && <p className="mt-2 text-ink-muted">{subtitle}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}
