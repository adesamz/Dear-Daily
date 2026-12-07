# Changelog

## 0.1.0 — 2026-12-07 (not yet deployed)

First complete build of the platform, verified against a local Supabase stack.

### Added
- **Storefront:**
  - CMS-driven home, shop with filters, product pages (size variants, FEFO availability), bundles, subscriptions page, cart drawer and page;
  - promo codes, checkout (delivery zones/slots or pickup), order tracking, CMS/policy pages, blog;
  - SEO metadata, sitemap and robots.
- **Accounts:** registration, login, password reset, TOTP MFA; orders, addresses, wishlist, subscriptions, support requests, profile and marketing consents.
- **Admin operating system:**
  - dashboard, orders, customers, subscriptions, delivery planning;
  - products, variants, prices (scheduled, with history), images and media library, bundles, reviews, categories, collections, inventory batches and locations;
  - payments, bank-transfer verification, reconciliation, ARAF sessions, refunds;
  - reports and CSV export, coupons, website CMS with versions and preview, users and roles, integrations, settings and templates, audit log.
- **Delivery portal** for couriers: assigned deliveries, status updates, proof of delivery.
- **Payments:**
  - Paystack and Flutterwave adapters (signature-checked webhooks, re-verification, refunds);
  - manual bank transfer with finance verification;
  - a Pay with ARAF **simulator** (live ARAF not implemented).
- **Background jobs:** payment reconciliation, unpaid-order expiry, batch expiry, scheduled prices, inventory alerts, notification queue.
- **Tests:** unit, DB integration (checkout, payments, ARAF, admin/RBAC/CMS) and Playwright e2e with axe accessibility checks.
- Docs and CI workflow.

### Fixed during verification
- Checkout crashed at runtime: a `"use server"` module exported a non-function.
- Dynamic store routes (products, categories, collections, blog, CMS pages) returned 500 after cache invalidation. `params` are now awaited inside Suspense.
- Store not-found nested a second `<main>` landmark.
- Supabase Auth rate-limit errors are no longer reported as wrong passwords.
- The dev seed disabled admin MFA. It is removed; MFA is always enforced for staff, and `assertPermission` also checks it.
- Staff sessions could not create products: `immutable_tags_text` (used by the product search column) wasn't executable by `authenticated`. Fixed by migration `…000800`.
- A prototype-property leak in the notification template renderer.
