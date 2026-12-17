export type DemoTone = "neutral" | "info" | "success" | "warning";

export interface DemoTimelineEvent {
  label: string;
  at: string;
  note: string;
  state: "done" | "current" | "upcoming";
}

export interface DemoApplication {
  reference: string;
  merchant: string;
  item: string;
  amount: number;
  createdAt: string;
  status: string;
  tone: DemoTone;
  timeline: DemoTimelineEvent[];
}

export const DEMO_APPLICATION: DemoApplication = {
  reference: "SAMPLE-ARAF-0001",
  merchant: "Dear & Daily",
  item: "Sample household order",
  amount: 4500000,
  createdAt: "2026-12-10T09:00:00.000Z",
  status: "Simulation only",
  tone: "info",
  timeline: [
    { label: "Application started", at: "2026-12-10T09:00:00.000Z", note: "Sample event. No real application was submitted.", state: "done" },
    { label: "Eligibility check", at: "2026-12-10T09:05:00.000Z", note: "Illustrative result only. Not a credit bureau decision.", state: "done" },
    { label: "Offer review", at: "2026-12-11T09:00:00.000Z", note: "Sample offer shown for demo purposes.", state: "current" },
    { label: "Vendor payment", at: "", note: "No real vendor payment.", state: "upcoming" },
    { label: "Delivery", at: "", note: "No real order fulfilment.", state: "upcoming" },
  ],
};

export const DEMO_REPAYMENTS = [
  { number: 1, due: "2027-01-10T09:00:00.000Z", amount: 1400000, status: "Sample schedule" },
  { number: 2, due: "2027-02-10T09:00:00.000Z", amount: 1400000, status: "Sample schedule" },
  { number: 3, due: "2027-03-10T09:00:00.000Z", amount: 1400000, status: "Sample schedule" },
];

export const DEMO_TRANSACTIONS = [
  {
    reference: "SAMPLE-DD-1001",
    date: "2026-12-10T09:00:00.000Z",
    merchant: "Dear & Daily",
    description: "Sample groceries order",
    amount: 45000,
    status: "Paid (sample)",
  },
  {
    reference: "SAMPLE-ARAF-0001",
    date: "2026-12-11T09:00:00.000Z",
    merchant: "Dear & Daily",
    description: "Sample household order",
    amount: 4500000,
    status: "Offer available (sample)",
  },
];

export const DEMO_PAYMENT_METHODS = [
  { label: "Visa ending 4242", detail: "Sample card - not a real or usable card" },
  { label: "Bank transfer", detail: "Sample payment method - no real account linked" },
];
