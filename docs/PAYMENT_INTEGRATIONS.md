# Payment integrations

Every provider implements `PaymentAdapter` (`src/lib/payments/types.ts`): `initialize`, `verify`, `parseWebhook`, `refund`. `src/lib/payments/service.ts` orchestrates them.

## Rules (all providers)

- **Server prices only.**
  - The amount sent to a provider is the order's `total_minor`, computed by `price_cart`/`place_order` in Postgres.
  - The client cannot influence it.
- **Verify, then confirm.**
  - Webhooks are only a *trigger*.
  - `verifyAndApply(reference)` re-queries the provider's verify API and checks the status, the amount (kobo) and the currency.
  - Only then does `confirm_payment` run.
- **Idempotent.**
  - `payment_events` is unique on (provider, event_id), so replayed webhooks are acknowledged and ignored.
  - `confirm_payment` returns `already_confirmed` on repeats.
  - `place_order` is idempotent per `idempotency_key`.
- **Mismatches never pay an order.**
  - An amount or currency difference sets the payment to `amount_mismatch` (or `failed`) and writes a `payment_reconciliations` row.
  - Finance then reviews it in Admin → Payments → Reconciliation.
- **Environment separation.**
  - Every payment row carries `environment`, either `test` or `live`.
  - A `sk_test_…` key with `PAYMENT_ENVIRONMENT=live`, or the reverse, is reported as not ready in Admin → Integrations.
  - Providers can't be enabled in that state.
- **No card data.** Card entry happens on the provider's hosted page. Dear and Daily never receives or stores PANs, CVVs or PINs.
- **Reconciliation job.** `/api/jobs/run` re-verifies `initiated`/`pending` card payments between 10 minutes and 48 hours old, so a lost webhook doesn't strand an order.

## Paystack

- **Initialize:** `POST https://api.paystack.co/transaction/initialize` with the amount in kobo. The callback goes to `/checkout/payment?reference=…`.
- **Verify:** `GET /transaction/verify/:reference`.
- **Webhook:** `POST /api/webhooks/paystack`. The `x-paystack-signature` header must equal HMAC-SHA512(secret key, raw body), compared in constant time.
- **Refunds:** `POST /refund`.
- **Env:** `PAYSTACK_SECRET_KEY`.

## Flutterwave

- **Initialize:** `POST https://api.flutterwave.com/v3/payments`. Flutterwave uses **major** units; conversion is exact through `lib/money.ts`.
- **Verify:** `GET /transactions/verify_by_reference?tx_ref=…`.
- **Webhook:** `POST /api/webhooks/flutterwave`. The `verif-hash` header must equal `FLUTTERWAVE_WEBHOOK_HASH`, compared in constant time.
- **Env:** `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_HASH`.

## Bank transfer (manual)

1. The customer sees the business account details and a unique reference. Stock is held for `bank_transfer.expiry_hours`.
2. The customer may upload a receipt. This only moves the payment to **pending**; it **never** marks the order paid.
3. A finance officer (`payments.verify`) checks the bank statement and records the amount received and the bank reference in Admin → Payments (`verify_bank_transfer`).
   - Exact amount: the payment is confirmed.
   - Any other amount: `amount_mismatch`, and the order stays unpaid.
4. Configure the account in Admin → Settings → Bank transfer (10-digit NUBAN).

## Refunds

- `refunds.request` creates a refund. It can't exceed the amount paid minus previous refunds.
- `refunds.approve` approves it. With `security.refund_dual_control`, the approver must differ from the requester.
- For card payments, completion calls the provider refund API. Bank refunds are completed manually with a reference.
- The order then moves to `partially_refunded` or `refunded`. Every step is audited.

## Going live

Live keys have **not** been used or tested in this build. Before taking real money:

1. Set the live keys and `PAYMENT_ENVIRONMENT=live` in the production environment only.
2. Register the webhook URLs from Admin → Integrations in each dashboard.
3. Make one real low-value purchase per provider, confirm the webhook, the order status and the reconciliation row, then refund it.

## ARAF

See [ARAF_INTEGRATION.md](ARAF_INTEGRATION.md).
