"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { ArafDemoProfile } from "@/lib/araf-demo/types";

type Tab = "home" | "applications" | "financing" | "purchases" | "documents" | "profile" | "support";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "home", label: "Home" },
  { id: "applications", label: "Applications" },
  { id: "financing", label: "My Financing" },
  { id: "purchases", label: "Purchases" },
  { id: "documents", label: "Documents" },
  { id: "profile", label: "Profile" },
  { id: "support", label: "Support" },
];

const money = (value: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(value);

const date = (value: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(value),
  );

const SAMPLE_APPLIED_AT = "2026-12-10T09:00:00.000Z";

const SAMPLE_PURCHASES = [
  {
    reference: "SAMPLE-DD-1001",
    description: "Sample groceries order",
    date: SAMPLE_APPLIED_AT,
    amount: 45000,
    status: "Payment confirmed (sample)",
  },
  {
    reference: "SAMPLE-ARAF-0001",
    description: "Sample household order",
    date: "2026-12-11T09:00:00.000Z",
    amount: 4500000,
    status: "Sample offer available",
  },
];

const SAMPLE_PAYMENT_METHODS = [
  { label: "Visa ending 4242", detail: "Sample card - not a real or usable card" },
  { label: "Bank transfer", detail: "Sample payment method - no real account linked" },
];

const SAMPLE_REPAYMENTS = [
  { number: 1, due: "2027-01-10T09:00:00.000Z", amount: 1400000 },
  { number: 2, due: "2027-02-10T09:00:00.000Z", amount: 1400000 },
  { number: 3, due: "2027-03-10T09:00:00.000Z", amount: 1400000 },
];

function SampleTag() {
  return <span className="rounded-full bg-blush px-2.5 py-1 text-xs font-semibold text-plum">Sample</span>;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[1.5rem] border border-border bg-white p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-display text-xl text-plum">{title}</h2>
        <SampleTag />
      </div>
      {children}
    </section>
  );
}

function PaymentMethods() {
  return (
    <section className="rounded-[1.5rem] border border-border bg-white p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-display text-xl text-plum">Payment methods (sample)</h2>
        <SampleTag />
      </div>
      <ul className="space-y-3">
        {SAMPLE_PAYMENT_METHODS.map((method) => (
          <li key={method.label} className="flex items-center justify-between gap-4 rounded-xl bg-cream px-4 py-3">
            <div>
              <p className="font-semibold text-plum">{method.label}</p>
              <p className="text-sm text-ink-muted">{method.detail}</p>
            </div>
            <span className="shrink-0 rounded-full border border-plum/20 px-2.5 py-1 text-xs text-plum">Sample</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Home({ profile, go }: { profile: ArafDemoProfile; go: (tab: Tab) => void }) {
  const first = profile.name.split(/\s+/)[0] || "Customer";
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Panel title={`Welcome, ${first}`}>
          <p className="text-ink-muted">This demo shows your live Dear &amp; Daily contact details.</p>
          <p className="mt-3 text-sm text-plum">Dear &amp; Daily customer ID: <span className="font-mono">{profile.id}</span></p>
        </Panel>
        <Panel title="Active applications">
          <p className="display-md">1</p>
          <p className="mt-2 text-sm text-ink-muted">Sample application only. No real financing application was created.</p>
          <Button type="button" size="sm" variant="link" className="mt-2 px-0" onClick={() => go("applications")}>
            View sample application
          </Button>
        </Panel>
        <Panel title="Next repayment">
          <p className="display-md">{money(1400000)}</p>
          <p className="mt-2 text-sm text-ink-muted">Illustrative schedule. No repayment is due.</p>
        </Panel>
      </div>
      <div className="rounded-[1.5rem] border border-pistachio bg-pistachio/50 p-5">
        <p className="font-semibold text-plum">Demo account ready</p>
        <p className="mt-1 text-sm text-ink-muted">
          Real profile, sample financing and sample payment history. Nothing here starts a payment or a financing application.
        </p>
      </div>
      <PaymentMethods />
    </div>
  );
}

function Applications() {
  return (
    <Panel title="Sample financing applications">
      <div className="rounded-xl border border-border bg-cream p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold text-plum">SAMPLE-ARAF-0001</p>
          <SampleTag />
        </div>
        <p className="mt-1 text-sm text-ink-muted">Sample household order, requested {money(4500000)}.</p>
        <ol className="mt-4 space-y-2 border-l border-plum/20 pl-4 text-sm">
          <li>Sample: applied on {date(SAMPLE_APPLIED_AT)}</li>
          <li>Sample: approved on {date("2026-12-11T09:00:00.000Z")}</li>
        </ol>
        <p className="mt-4 text-sm text-ink-muted">Sample timeline only. This is not a real financing application.</p>
      </div>
    </Panel>
  );
}

function Financing() {
  return (
    <Panel title="Sample facility summary">
      <dl className="grid gap-4 sm:grid-cols-2">
        <div><dt className="text-sm text-ink-muted">Facility status</dt><dd className="font-semibold text-plum">SAMPLE_ACTIVE</dd></div>
        <div><dt className="text-sm text-ink-muted">Financing amount</dt><dd className="font-semibold text-plum">{money(4000000)}</dd></div>
        <div><dt className="text-sm text-ink-muted">Outstanding (sample)</dt><dd className="font-semibold text-plum">{money(4200000)}</dd></div>
        <div><dt className="text-sm text-ink-muted">Monthly repayment (sample)</dt><dd className="font-semibold text-plum">{money(1400000)}</dd></div>
      </dl>
      <h3 className="mt-6 font-semibold text-plum">Sample repayment schedule</h3>
      <table className="mt-2 w-full text-left text-sm">
        <thead className="text-ink-muted"><tr><th className="py-2">No.</th><th className="py-2">Due date</th><th className="py-2">Amount</th></tr></thead>
        <tbody>
          {SAMPLE_REPAYMENTS.map((row) => (
            <tr key={row.number} className="border-t border-border">
              <td className="py-2">{row.number}</td>
              <td className="py-2">{date(row.due)}</td>
              <td className="py-2">{money(row.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-sm text-ink-muted">No real facility, balance or repayment schedule is shown.</p>
    </Panel>
  );
}

function Purchases() {
  return (
    <div className="space-y-6">
      <Panel title="Sample payment history">
        <ul className="space-y-3">
          {SAMPLE_PURCHASES.map((item) => (
            <li key={item.reference} className="rounded-xl border border-border bg-cream p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-semibold text-plum">{item.description}</p>
                <SampleTag />
              </div>
              <p className="mt-1 text-sm text-ink-muted">{item.reference} - {date(item.date)} - {item.status}</p>
              <p className="mt-2 font-semibold text-plum">{money(item.amount)}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-muted">These are illustrative records. No real payment or order was created by this demo.</p>
      </Panel>
      <PaymentMethods />
    </div>
  );
}

function ProfileTab({ profile }: { profile: ArafDemoProfile }) {
  return (
    <section className="rounded-[1.5rem] border border-border bg-white p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-xl text-plum">Live Dear &amp; Daily profile</h2>
        <span className="rounded-full bg-pistachio px-2.5 py-1 text-xs font-semibold text-plum">Live</span>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <div><dt className="text-sm text-ink-muted">Name</dt><dd className="font-semibold text-plum">{profile.name}</dd></div>
        <div><dt className="text-sm text-ink-muted">Email</dt><dd className="font-semibold text-plum">{profile.email || "-"}</dd></div>
        <div><dt className="text-sm text-ink-muted">Phone</dt><dd className="font-semibold text-plum">{profile.phone || "-"}</dd></div>
        <div><dt className="text-sm text-ink-muted">Dear &amp; Daily customer ID</dt><dd className="break-all font-mono text-sm text-plum">{profile.id}</dd></div>
      </dl>
      <p className="mt-5 text-sm text-ink-muted">
        BVN, bank details, OTPs, password hashes and payment credentials are intentionally not shown.
      </p>
    </section>
  );
}

export function ArafDemoDashboard({ profile }: { profile: ArafDemoProfile }) {
  const [tab, setTab] = useState<Tab>("home");

  return (
    <main className="container-page py-10 sm:py-14">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow">Pay with ARAF</p>
          <h1 className="display-md mt-2">Customer portal demo</h1>
          <p className="mt-2 text-ink-muted">Signed in via Dear &amp; Daily as {profile.name}</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/account"><ArrowLeft /> Back to account</Link>
        </Button>
      </header>

      <section aria-label="Demo notice" className="mb-6 rounded-[1.5rem] border border-plum/10 bg-pistachio/60 p-5">
        <p className="font-semibold text-plum">Management demo</p>
        <p className="mt-1 text-sm text-ink-muted">
          Your name, email and phone are live from your signed-in Dear &amp; Daily profile. Transactions and payment methods
          marked Sample are illustrative only; no real payment or financing record is shown.
        </p>
      </section>

      <nav aria-label="ARAF demo dashboard" className="mb-6 flex gap-1 overflow-x-auto border-b border-border pb-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setTab(item.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === item.id ? "bg-plum text-white" : "text-plum hover:bg-blush"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "home" && <Home profile={profile} go={setTab} />}
      {tab === "applications" && <Applications />}
      {tab === "financing" && <Financing />}
      {tab === "purchases" && <Purchases />}
      {tab === "documents" && (
        <Panel title="Documents">
          <p className="text-ink-muted">No documents are loaded in this demo.</p>
        </Panel>
      )}
      {tab === "profile" && <ProfileTab profile={profile} />}
      {tab === "support" && (
        <Panel title="Support">
          <p className="text-ink-muted">
            For this management demo, contact the Dear &amp; Daily team. No ARAF support ticket is created.
          </p>
        </Panel>
      )}
    </main>
  );
}
