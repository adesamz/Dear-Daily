"use client";

import Link from "next/link";
import { ArrowLeft, CheckCircle2, Circle, Clock3, FileText, ShieldCheck, TriangleAlert } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import type { ArafDemoProfile } from "@/lib/araf-demo/types";
import type { ArafAccountData } from "@/lib/araf-demo/account-data";
import {
  DEMO_APPLICATION,
  DEMO_PAYMENT_METHODS,
  DEMO_REPAYMENTS,
  DEMO_TRANSACTIONS,
  type DemoApplication,
} from "./sample-data";

type Tab = "home" | "credit" | "profile" | "tracker" | "transactions" | "repayments" | "documents" | "support";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "home", label: "Home" },
  { id: "credit", label: "Credit assessment" },
  { id: "profile", label: "Profile & KYC" },
  { id: "tracker", label: "Financing tracker" },
  { id: "transactions", label: "Transactions" },
  { id: "repayments", label: "Repayments" },
  { id: "documents", label: "Documents" },
  { id: "support", label: "Support" },
];

const money = (value: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(value);

const date = (value: string) =>
  value
    ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value))
    : "Not available";

function Tag({ children, tone = "sample" }: { children: ReactNode; tone?: "sample" | "live" | "neutral" | "warn" | "good" }) {
  const styles = {
    sample: "bg-blush text-plum",
    live: "bg-pistachio text-plum",
    neutral: "bg-cream text-plum border border-border",
    warn: "bg-[#FFF4D6] text-[#7A4B00]",
    good: "bg-[#E7F5EC] text-[#1F6A45]",
  } as const;
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[tone]}`}>{children}</span>;
}

function Panel({ title, children, tag, description }: { title: string; children: ReactNode; tag?: ReactNode; description?: string }) {
  return (
    <section className="rounded-[1.5rem] border border-border bg-white p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-plum">{title}</h2>
          {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
        </div>
        {tag}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-[1.25rem] border border-border bg-white p-4">
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-plum">{value}</p>
      <p className="mt-2 text-xs text-ink-muted">{note}</p>
    </div>
  );
}

function ChecklistRow({ label, status, detail }: { label: string; status: "complete" | "pending" | "demo"; detail: string }) {
  const icon = status === "complete" ? <CheckCircle2 className="h-4 w-4 text-[#2F7A4F]" /> : status === "pending" ? <Clock3 className="h-4 w-4 text-[#A16207]" /> : <Circle className="h-4 w-4 text-plum/40" />;
  const badge = status === "complete" ? <Tag tone="live">Available</Tag> : status === "pending" ? <Tag tone="warn">Action needed</Tag> : <Tag tone="neutral">Demo only</Tag>;
  return (
    <li className="flex items-start justify-between gap-4 rounded-xl bg-cream px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5">{icon}</span>
        <div>
          <p className="font-medium text-plum">{label}</p>
          <p className="text-sm text-ink-muted">{detail}</p>
        </div>
      </div>
      {badge}
    </li>
  );
}

function useProfileCompletion(profile: ArafDemoProfile) {
  return useMemo(() => {
    const items = [!!profile.name.trim(), !!profile.email.trim(), !!profile.phone?.trim(), !!profile.id.trim()];
    return Math.round((items.filter(Boolean).length / items.length) * 100);
  }, [profile]);
}

function lastActivity(app: DemoApplication) {
  const last = [...app.timeline].reverse().find((e) => e.at);
  return last ? { label: last.label, at: last.at } : { label: "No activity yet", at: "" };
}

function Home({ profile, go, transactions }: { profile: ArafDemoProfile; go: (tab: Tab) => void; transactions: Array<{reference:string;date:string;merchant:string;description:string;amount:number;status:string}> }) {
  const completion = useProfileCompletion(profile);
  const activity = lastActivity(DEMO_APPLICATION);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Stat label="Welcome" value={profile.name.split(/\s+/)[0] || "Customer"} note="Signed in with your Dear & Daily account." />
        <Stat label="Profile completion" value={`${completion}%`} note="Based on live Dear & Daily contact details only." />
        <Stat label="Verification status" value="Not verified" note="No BVN/NIN verification has been run in this demo." />
        <Stat label="Last activity" value={date(activity.at)} note={activity.label} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr,0.8fr]">
        <Panel title="Credit assessment" tag={<Tag tone="neutral">Simulator</Tag>} description="Check an indicative eligibility path before starting a real application.">
          <div className="rounded-xl border border-plum/10 bg-pistachio/40 p-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 text-plum" />
              <div>
                <p className="font-semibold text-plum">No credit score or limit is shown here</p>
                <p className="mt-1 text-sm text-ink-muted">This demo only explains the journey. Real eligibility, limits and approvals come from ARAF backend checks after consent and identity verification.</p>
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" onClick={() => go("credit")}>Check credit eligibility</Button>
            <Button type="button" variant="outline" onClick={() => go("profile")}>Complete profile</Button>
          </div>
        </Panel>

        <Panel title="Financing summary" tag={<Tag>Sample</Tag>} description="Illustrative only. No real financing record.">
          <dl className="grid gap-3 text-sm">
            <div className="flex items-center justify-between gap-4"><dt className="text-ink-muted">Active applications</dt><dd className="font-semibold text-plum">1 sample</dd></div>
            <div className="flex items-center justify-between gap-4"><dt className="text-ink-muted">Next repayment</dt><dd className="font-semibold text-plum">Sample only</dd></div>
            <div className="flex items-center justify-between gap-4"><dt className="text-ink-muted">Outstanding</dt><dd className="font-semibold text-plum">Sample only</dd></div>
          </dl>
          <Button type="button" size="sm" variant="link" className="mt-3 px-0" onClick={() => go("tracker")}>Open financing tracker</Button>
        </Panel>
      </div>

      <Panel title="Recent activity" tag={transactions.length ? <Tag tone="live">Live</Tag> : <Tag>Sample</Tag>} description={transactions.length ? "Recent Dear & Daily order/payment activity for your account." : "Sample records are labelled and do not represent real payments."}>
        <ul className="space-y-3">
          {(transactions.length ? transactions : DEMO_TRANSACTIONS).map((tx) => (
            <li key={tx.reference} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream px-4 py-3">
              <div>
                <p className="font-medium text-plum">{tx.description}</p>
                <p className="text-sm text-ink-muted">{tx.reference} · {date(tx.date)}</p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-plum">{money(tx.amount)}</p>
                <p className="text-xs text-ink-muted">{tx.status}</p>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

type AssessmentResult = { status: "eligible" | "review" | "incomplete"; title: string; detail: string } | null;

function CreditAssessment({ profile }: { profile: ArafDemoProfile }) {
  const [income, setIncome] = useState("");
  const [employment, setEmployment] = useState("salary");
  const [amount, setAmount] = useState("4500000");
  const [tenor, setTenor] = useState("3");
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<AssessmentResult>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!profile.email || !profile.name) {
      setResult({ status: "incomplete", title: "Profile incomplete", detail: "Your Dear & Daily profile needs basic contact details before a real assessment can start." });
      return;
    }
    if (!consent) { setError("Please confirm the demo consent to continue."); return; }
    const amt = Number(amount);
    const monthlyIncome = Number(income);
    if (!monthlyIncome || monthlyIncome < 50000) {
      setResult({ status: "review", title: "More information needed (simulation)", detail: "A real assessment would need verified income and identity details. No credit bureau check was run." });
      return;
    }
    if (!amt || amt > monthlyIncome * 6) {
      setResult({ status: "review", title: "Indicative review (simulation)", detail: "Based on the values entered, a real application may require review or a lower amount. This is not a decline or approval." });
      return;
    }
    setResult({ status: "eligible", title: "Indicatively eligible to continue (simulation)", detail: "You can proceed to a real application flow when backend integration is enabled. This is not a credit approval, limit, or financing offer." });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr,0.9fr]">
      <Panel title="Credit eligibility check" tag={<Tag tone="neutral">Simulator</Tag>} description="Simulation only. No real credit bureau, BVN, or ARAF backend call is made.">
        <form className="space-y-4" onSubmit={run}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Monthly income (NGN)" htmlFor="income">
              <Input id="income" inputMode="numeric" value={income} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setIncome(e.target.value.replace(/[^\d]/g, ""))} placeholder="e.g. 500000" />
            </Field>
            <Field label="Employment type" htmlFor="employment">
              <Select id="employment" value={employment} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setEmployment(e.target.value)}>
                <option value="salary">Salaried</option>
                <option value="business">Business owner</option>
                <option value="contract">Contract</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Requested amount (NGN)" htmlFor="amount">
              <Input id="amount" inputMode="numeric" value={amount} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAmount(e.target.value.replace(/[^\d]/g, ""))} />
            </Field>
            <Field label="Preferred tenor" htmlFor="tenor">
              <Select id="tenor" value={tenor} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setTenor(e.target.value)}>
                <option value="1">1 month</option>
                <option value="3">3 months</option>
                <option value="6">6 months</option>
              </Select>
            </Field>
          </div>
          <label className="flex items-start gap-3 rounded-xl bg-cream px-4 py-3 text-sm text-ink-muted">
            <input type="checkbox" className="mt-1 accent-plum" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I understand this is a demo simulation. No real credit check is run and no real application is submitted.</span>
          </label>
          {error && <p className="text-sm text-[#A16207]">{error}</p>}
          <Button type="submit">Run eligibility simulation</Button>
        </form>
      </Panel>

      <Panel title="Result" tag={result ? <Tag tone={result.status === "eligible" ? "good" : "warn"}>Simulation result</Tag> : <Tag tone="neutral">Waiting</Tag>}>
        {!result ? (
          <p className="text-sm text-ink-muted">Complete the form to see an indicative simulation result. No score, limit, or approval will be generated.</p>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl bg-cream p-4">
              <p className="font-semibold text-plum">{result.title}</p>
              <p className="mt-1 text-sm text-ink-muted">{result.detail}</p>
            </div>
            <ul className="space-y-2 text-sm text-ink-muted">
              <li>• Identity verification: not performed.</li>
              <li>• Credit bureau check: not performed.</li>
              <li>• Financing offer: not issued.</li>
              <li>• Application submission: not submitted.</li>
            </ul>
          </div>
        )}
      </Panel>
    </div>
  );
}

function ProfileKyc({ profile }: { profile: ArafDemoProfile }) {
  const [bvn, setBvn] = useState("");
  const [nin, setNin] = useState("");
  const [address, setAddress] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const completion = useProfileCompletion(profile);

  const saveDemo = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSavedNote("Demo only: no data was saved or submitted. Real KYC requires secure backend storage and provider verification.");
  };

  return (
    <div className="space-y-6">
      <Panel title="Verification checklist" tag={<Tag tone="neutral">Demo</Tag>} description="Live profile details come from Dear & Daily. KYC actions below are non-functional simulations.">
        <ul className="space-y-3">
          <ChecklistRow label="Personal details" status={profile.name && profile.email ? "complete" : "pending"} detail="Name and email are read from your signed-in Dear & Daily profile." />
          <ChecklistRow label="Phone number" status={profile.phone ? "complete" : "pending"} detail={profile.phone ? "Phone number available from your Dear & Daily records." : "No phone number found on the profile."} />
          <ChecklistRow label="BVN / NIN verification" status="demo" detail="Not verified. Do not enter real BVN/NIN in this demo." />
          <ChecklistRow label="Address verification" status="pending" detail="No address has been verified." />
          <ChecklistRow label="Proof of address" status="pending" detail="No document uploaded. Uploads are disabled in this demo." />
        </ul>
        <p className="mt-4 text-sm text-ink-muted">Profile completion (live fields): {completion}%.</p>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Live Dear & Daily profile" tag={<Tag tone="live">Live</Tag>}>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-sm text-ink-muted">Name</dt><dd className="font-semibold text-plum">{profile.name}</dd></div>
            <div><dt className="text-sm text-ink-muted">Email</dt><dd className="font-semibold text-plum">{profile.email || "-"}</dd></div>
            <div><dt className="text-sm text-ink-muted">Phone</dt><dd className="font-semibold text-plum">{profile.phone || "-"}</dd></div>
            <div><dt className="text-sm text-ink-muted">Dear &amp; Daily customer ID</dt><dd className="break-all font-mono text-sm text-plum">{profile.id}</dd></div>
          </dl>
          <p className="mt-4 text-sm text-ink-muted">This data is loaded server-side from your authenticated D&amp;D session. No customer ID is accepted from the URL.</p>
        </Panel>

        <Panel title="Identity (demo only)" tag={<Tag tone="warn">Not submitted</Tag>} description="For safety, this demo does not verify or store identity numbers.">
          <form className="space-y-4" onSubmit={saveDemo}>
            <Field label="BVN (demo input)" htmlFor="bvn">
              <Input id="bvn" value={bvn} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setBvn(e.target.value.replace(/[^\d]/g, "").slice(0, 11))} placeholder="Do not enter a real BVN" inputMode="numeric" />
            </Field>
            <Field label="NIN (demo input)" htmlFor="nin">
              <Input id="nin" value={nin} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNin(e.target.value.replace(/[^\d]/g, "").slice(0, 11))} placeholder="Do not enter a real NIN" inputMode="numeric" />
            </Field>
            <div className="rounded-xl border border-[#F2D9A6] bg-[#FFF9EA] p-3 text-sm text-[#7A4B00]">
              <div className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /><p>Real BVN/NIN verification is blocked in this demo. No identity number is sent to ARAF or stored.</p></div>
            </div>
            <Button type="submit" variant="outline">Save demo state</Button>
          </form>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Address & proof of address" tag={<Tag tone="warn">Not submitted</Tag>}>
          <form className="space-y-4" onSubmit={saveDemo}>
            <Field label="Residential address" htmlFor="address">
              <Input id="address" value={address} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAddress(e.target.value)} placeholder="Address (demo only)" />
            </Field>
            <Field label="Proof of address (utility bill)" htmlFor="proof" hint="Uploads are disabled in this demo. Real uploads require private storage, signed URLs, review, and expiry controls.">
              <Input id="proof" type="file" disabled />
            </Field>
            <Button type="submit" variant="outline">Save demo state</Button>
          </form>
        </Panel>

        <Panel title="Bank information" tag={<Tag tone="neutral">Demo only</Tag>} description="No PIN, password, or OTP is collected.">
          <form className="space-y-4" onSubmit={saveDemo}>
            <Field label="Bank name" htmlFor="bank"><Input id="bank" value={bankName} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setBankName(e.target.value)} placeholder="Bank name" /></Field>
            <Field label="Account number" htmlFor="acct"><Input id="acct" value={accountNumber} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAccountNumber(e.target.value.replace(/[^\d]/g, "").slice(0, 10))} placeholder="Account number" inputMode="numeric" /></Field>
            <Field label="Account name" htmlFor="acctname"><Input id="acctname" value={accountName} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAccountName(e.target.value)} placeholder="Account name" /></Field>
            <Button type="submit" variant="outline">Save demo state</Button>
          </form>
        </Panel>
      </div>

      {savedNote && <div className="rounded-xl border border-pistachio bg-pistachio/40 p-4 text-sm text-plum">{savedNote}</div>}
    </div>
  );
}

function FinancingTracker() {
  const [stage, setStage] = useState(2); // 0-based index in timeline
  const stages = DEMO_APPLICATION.timeline;
  return (
    <div className="space-y-6">
      <Panel title="Financing tracker" tag={<Tag tone="neutral">Simulator</Tag>} description="This tracker uses labelled sample events. It does not show real ARAF backend status.">
        <div className="mb-4 rounded-xl bg-cream p-4 text-sm text-ink-muted">
          <p className="font-medium text-plum">Application: {DEMO_APPLICATION.reference}</p>
          <p>{DEMO_APPLICATION.item} · {DEMO_APPLICATION.merchant} · {money(DEMO_APPLICATION.amount)}</p>
        </div>
        <div className="mb-5 max-w-md">
          <Field label="Simulate progress (demo only)" htmlFor="stage">
            <Select id="stage" value={stage} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStage(Number(e.target.value))}>
              {stages.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
            </Select>
          </Field>
        </div>
        <ol className="space-y-3">
          {stages.map((s, i) => {
            const state = i < stage ? "done" : i === stage ? "current" : "upcoming";
            return (
              <li key={s.label} className="flex gap-4 rounded-xl border border-border bg-white px-4 py-3">
                <div className="mt-0.5">
                  {state === "done" ? <CheckCircle2 className="h-5 w-5 text-[#2F7A4F]" /> : state === "current" ? <Clock3 className="h-5 w-5 text-[#A16207]" /> : <Circle className="h-5 w-5 text-plum/30" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-plum">{s.label}</p>
                    <Tag tone={state === "done" ? "good" : state === "current" ? "warn" : "neutral"}>{state === "done" ? "Completed (sample)" : state === "current" ? "Current (sample)" : "Upcoming"}</Tag>
                  </div>
                  <p className="mt-1 text-sm text-ink-muted">{s.note}</p>
                  <p className="mt-1 text-xs text-ink-muted">{s.at ? date(s.at) : "No date — sample stage"}</p>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="mt-5 rounded-xl border border-[#F2D9A6] bg-[#FFF9EA] p-4 text-sm text-[#7A4B00]">
          Real statuses (eligibility, submission, approval, vendor payment, dispatch, delivery) will only appear after ARAF backend integration is verified.
        </div>
      </Panel>
    </div>
  );
}

function Transactions({ transactions }: { transactions: Array<{reference:string;date:string;merchant:string;description:string;amount:number;status:string}> }) {
  return (
    <div className="space-y-6">
      <Panel title="Transactions" tag={<Tag>Sample</Tag>} description="Illustrative records only. No real payment or order was created by this demo.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-ink-muted"><tr><th className="py-2 pr-4">Reference</th><th className="py-2 pr-4">Date</th><th className="py-2 pr-4">Merchant</th><th className="py-2 pr-4">Description</th><th className="py-2 pr-4">Amount</th><th className="py-2">Status</th></tr></thead>
            <tbody>
              {(transactions.length ? transactions : DEMO_TRANSACTIONS).map((tx) => (
                <tr key={tx.reference} className="border-t border-border align-top">
                  <td className="py-3 pr-4 font-mono text-xs text-plum">{tx.reference}</td>
                  <td className="py-3 pr-4 text-ink-muted">{date(tx.date)}</td>
                  <td className="py-3 pr-4">{tx.merchant}</td>
                  <td className="py-3 pr-4">{tx.description}</td>
                  <td className="py-3 pr-4 font-medium text-plum">{money(tx.amount)}</td>
                  <td className="py-3"><Tag tone="neutral">{tx.status}</Tag></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Payment methods" tag={<Tag>Sample</Tag>}>
        <ul className="space-y-3">
          {DEMO_PAYMENT_METHODS.map((method) => (
            <li key={method.label} className="flex items-center justify-between gap-4 rounded-xl bg-cream px-4 py-3">
              <div><p className="font-semibold text-plum">{method.label}</p><p className="text-sm text-ink-muted">{method.detail}</p></div>
              <Tag tone="neutral">Sample</Tag>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function Repayments({ account }: { account: ArafAccountData }) {
  const total = DEMO_REPAYMENTS.reduce((s, r) => s + r.amount, 0);
  return (
    <Panel title="Repayments" tag={<Tag>Sample</Tag>} description="Illustrative schedule. No real repayment is due and no real balance is tracked here.">
      <div className="grid gap-4 sm:grid-cols-3 mb-5">
        <div className="rounded-xl bg-cream p-4"><p className="text-sm text-ink-muted">Total scheduled (sample)</p><p className="mt-1 text-xl font-semibold text-plum">{money(total)}</p></div>
        <div className="rounded-xl bg-cream p-4"><p className="text-sm text-ink-muted">Amount repaid</p><p className="mt-1 text-xl font-semibold text-plum">Not available</p></div>
        <div className="rounded-xl bg-cream p-4"><p className="text-sm text-ink-muted">Outstanding</p><p className="mt-1 text-xl font-semibold text-plum">Not available</p></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-sm">
          <thead className="text-ink-muted"><tr><th className="py-2 pr-4">Instalment</th><th className="py-2 pr-4">Due date</th><th className="py-2 pr-4">Amount</th><th className="py-2">Status</th></tr></thead>
          <tbody>
            {DEMO_REPAYMENTS.map((row) => (
              <tr key={row.number} className="border-t border-border">
                <td className="py-3 pr-4">{row.number}</td>
                <td className="py-3 pr-4">{date(row.due)}</td>
                <td className="py-3 pr-4 font-medium text-plum">{money(row.amount)}</td>
                <td className="py-3"><Tag tone="neutral">{row.status}</Tag></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-ink-muted">Repayment balances will be shown only from verified ARAF/core-banking records when integration is live.</p>
    </Panel>
  );
}

export function ArafDemoDashboard({ profile, account }: { profile: ArafDemoProfile; account: ArafAccountData }) {
  const realTransactions = account.payments.map((p) => {
    const order = account.orders.find((o) => o.id === p.order_id);
    const session = account.arafSessions.find((s) => s.payment_id === p.id || s.order_id === p.order_id);
    return {
      reference: order?.order_number ?? p.reference,
      date: p.paid_at ?? p.created_at,
      merchant: "Dear & Daily",
      description: session ? "Pay with ARAF checkout" : (p.provider === "araf" ? "Pay with ARAF" : "Order payment"),
      amount: p.amount_minor / 100,
      status: p.status === "success" ? "Paid" : p.status === "pending" ? "Pending" : p.status === "failed" ? "Failed" : p.status,
    };
  });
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
          Your name, email and phone are live from your signed-in Dear &amp; Daily profile. Transactions, repayments and financing
          records marked Sample/Simulator are illustrative only. No real credit check, KYC verification, payment or financing record is created here.
        </p>
      </section>

      <nav aria-label="ARAF demo dashboard" className="mb-6 flex gap-1 overflow-x-auto border-b border-border pb-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setTab(item.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === item.id ? "bg-plum text-white" : "text-plum hover:bg-blush"}`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "home" && <Home profile={profile} go={setTab} transactions={realTransactions} />}
      {tab === "credit" && <CreditAssessment profile={profile} />}
      {tab === "profile" && <ProfileKyc profile={profile} />}
      {tab === "tracker" && <FinancingTracker />}
      {tab === "transactions" && <Transactions transactions={realTransactions} />}
      {tab === "repayments" && <Repayments account={account} />}
      {tab === "documents" && (
        <Panel title="Documents" tag={<Tag tone="neutral">Demo</Tag>} description="Real documents appear only when a real application exists.">
          <div className="rounded-xl bg-cream p-4 text-sm text-ink-muted">
            <div className="flex items-start gap-3"><FileText className="mt-0.5 h-4 w-4 text-plum" /><p>No real documents are available. Acceptance records, offer summaries and signed documents will be listed here after verified ARAF integration.</p></div>
          </div>
        </Panel>
      )}
      {tab === "support" && (
        <Panel title="Support" tag={<Tag tone="neutral">Demo</Tag>}>
          <p className="text-sm text-ink-muted">For this management demo, contact the Dear &amp; Daily team. Real ARAF financing support will quote an application reference and use official Alternative Bank channels.</p>
        </Panel>
      )}
    </main>
  );
}
