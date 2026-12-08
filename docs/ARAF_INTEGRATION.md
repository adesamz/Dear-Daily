# Pay with ARAF

> **Live ARAF is not implemented.** No ARAF API documentation, credentials or merchant agreement were available. Inventing endpoints or payload formats would be unsafe, so `live-client.ts` refuses every call (`ArafUnavailableError`) and `LIVE_ARAF_IMPLEMENTED = false`. What exists is a **simulator**, which is used for development and tests. **It is refused when `NODE_ENV=production`**: `env()` forces `ARAF_MODE=disabled`, and `assertSimulatorAllowed()` throws.

## Principle: approval is not payment

ARAF (financing) can approve a customer before any money moves. Dear and Daily treats these as **non-payment** states:
- `application_*`
- `under_review`
- `offer_available`
- `offer_accepted`
- `settlement_pending`

Goods are released only when ARAF reports **`settled`** with a settlement record whose amount (kobo) and currency equal the order total. The event must also be signed and arrive in a valid transition order. Anything else leaves the order unpaid:
- a wrong amount gives `amount_mismatch` plus a reconciliation row;
- skipping states is rejected by `araf_transition_allowed`;
- a bad or stale signature gets HTTP 401;
- a replayed event ID is acknowledged as a duplicate.

## Design

| Piece | File |
|---|---|
| Status model (`ARAF_STATUSES`), client interface | `src/lib/payments/araf/types.ts` |
| Client selection by `ARAF_MODE` (`simulator`, `live`, `disabled`) | `src/lib/payments/araf/index.ts` |
| Simulator client (sessions `sim_<uuid>`, local simulator page) | `src/lib/payments/araf/simulator-client.ts`, `/checkout/araf-simulator` |
| Live client stub (refuses) | `src/lib/payments/araf/live-client.ts` |
| Webhook signature (simulator format) | `src/lib/payments/araf/signature.ts` |
| Webhook handling | `src/lib/payments/araf/service.ts`, `POST /api/webhooks/araf` |
| State machine | `araf_transition_allowed`, `araf_apply_status` (Postgres) |
| Admin | Admin → Payments → ARAF (sessions, event timeline, settings, eligibility, disclosure) |

The simulator webhook header is `x-araf-signature: t=<unix>,v1=<hex HMAC-SHA256(ARAF_WEBHOOK_SECRET, "<t>.<raw body>")>`, with a 5-minute tolerance. **This is our own simulator format, not ARAF's.** The live client must use whatever ARAF documents.

The configuration names in `.env.example` (`ARAF_BASE_URL`, `ARAF_CLIENT_ID`, …) are **proposals** and must be checked against ARAF's documentation.

## Eligibility and disclosure

Admin → Payments → ARAF controls:
- whether ARAF is shown;
- the minimum and maximum order value;
- eligible categories and products.

The checkout disclosure, which must be at least 40 characters, says that ARAF decides eligibility and that approval is not payment. Dear and Daily performs no credit assessment, stores no BVN/NIN, and offers no credit of its own.

## Go-live test plan (to run in ARAF's sandbox once documentation exists)

1. Happy path: application → offer → accept → settlement for the exact amount. The order is paid once.
2. Decline: the order stays unpaid and the reservation is released at expiry.
3. Approval with no settlement within the hold window: the order expires unpaid.
4. Settlement amount differs by ₦1: `amount_mismatch`, not paid.
5. Duplicate and out-of-order webhooks: no double processing, no illegal transitions.
6. Reversal after settlement: the payment is marked reversed and finance is alerted.
7. Sandbox events must be rejected by a production deployment, and the reverse.

The simulator version of scenarios 1, 4 and 5 (plus the bad-signature and stale-timestamp checks) is automated in `tests/db/araf.test.ts`.
