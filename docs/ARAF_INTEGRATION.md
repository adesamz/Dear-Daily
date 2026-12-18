# Pay with ARAF

The demo has a documented **sandbox** integration. The production/live client is intentionally not implemented and `ARAF_MODE` is forced to `disabled` on the real production app until ARAF approves go-live.

The customer flow is server-created checkout session → redirect to ARAF’s returned `checkout_url` → ARAF-hosted sign-in/registration and identity verification → signed ARAF webhook. Dear & Daily sends the order and basic contact details; ARAF owns BVN/OTP verification and the customer account. Once identity is verified, ARAF’s checkout tracking screen offers a single-use handoff to the customer dashboard.

## Principle: approval is not payment

ARAF (financing) can approve a customer before any money moves. Dear and Daily treats these as **non-payment** states:
- `application_*`
- `under_review`
- `offer_available`
- `offer_accepted`
- `settlement_pending`

Goods are released only after a signed `goods.release_authorized` event is received and Dear & Daily independently retrieves `GET /api/v1/releases/{reference}` from Pay with ARAF. The API record must confirm an active, simulated release, confirmed vendor payment, matching application/order references, and the correct amount and currency. The settlement reference stored in Dear & Daily is the vendor payment reference, not the release reference. Anything else leaves the order unpaid:
- a wrong amount gives `amount_mismatch` plus a reconciliation row;
- skipping states is rejected by `araf_transition_allowed`;
- a bad or stale signature gets HTTP 401;
- a replayed event ID is acknowledged as a duplicate.

## Design

| Piece | File |
|---|---|
| Status model (`ARAF_STATUSES`), client interface | `src/lib/payments/araf/types.ts` |
| Client selection by `ARAF_MODE` (`sandbox`, `live`, `disabled`) | `src/lib/payments/araf/index.ts` |
| Documented sandbox API client | `src/lib/payments/araf/sandbox-client.ts` |
| Live client stub (refuses) | `src/lib/payments/araf/live-client.ts` |
| Webhook handling | `src/lib/payments/araf/service.ts`, `POST /api/webhooks/araf` |
| State machine | `araf_transition_allowed`, `araf_apply_status` (Postgres) |
| Admin | Admin → Payments → ARAF (sessions, event timeline, settings, eligibility, disclosure) |

## Sandbox checkout requirements

- The API key must be a sandbox `sk_test_…` key with the `checkout:write` scope.
- Dear & Daily sends only the customer name, email and phone in the server-to-server session request. It does not collect, store or submit BVN or OTP data. ARAF’s hosted checkout handles existing-customer sign-in, new-customer registration and identity verification. During sandbox testing, use only the synthetic identity supplied in [ARAF’s sandbox guide](https://docs.pay.araf.ng/sandbox) when ARAF itself requests it; never enter a real BVN.
- The partner, vendor (`ARAF_VENDOR_REFERENCE`) and item categories must be active/approved in ARAF sandbox.
- ARAF requires `amount` to equal the sum of `unit_amount × quantity` for all items. Dear and Daily must not silently alter product prices to force this match. Cart discounts, delivery fees, or taxes therefore need an ARAF-approved representation before those carts can be financed.
- The exact origins of both `return_url` and `cancel_url` must be approved for the partner. ARAF's docs say origin changes are handled by the Bank's onboarding team. Demo origin: `https://dear-daily-demo.vercel.app`.
- The app stores the ARAF application reference and redirects only to ARAF's returned `checkout_url`; it does not construct a generic ARAF login/checkout link.
- Never treat returning from hosted checkout as payment. A signed `goods.release_authorized` event with the matching amount is required before the order is confirmed.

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
7. Sandbox events must be rejected by a production deployment.
8. A signed release webhook with a suspended, revoked, non-simulated, wrong-order or wrong-amount release must never mark the order paid.

The sandbox client request, webhook signature, replay-window, sandbox-mode and authoritative release checks are covered by `tests/unit/araf-sandbox.test.ts` and the database state-machine tests.
