# Database schema

Migrations are in `supabase/migrations` and apply in filename order:

| File | Contents |
|---|---|
| `…000100_foundation.sql` | Profiles, roles, permissions, `has_permission`/`my_permissions`/MFA helpers, site settings, audit log |
| `…000200_catalogue_cms.sql` | Brands, categories, attributes, products, variants, images, bundles, collections, price history, media, CMS pages/blocks/versions, `publish_content_page` |
| `…000300_inventory_commerce.sql` | Locations, batches (FEFO), movements, reservations, carts, orders, items, payments, payment events, refunds, reconciliation |
| `…000400_growth_ops.sql` | Coupons, subscriptions, delivery zones/slots/deliveries/assignments, customers, consents, support, corporate, reviews, wishlists, ARAF sessions, notifications, jobs |
| `…000500_commerce_functions.sql` | `price_cart`, `place_order`, `create_payment`, `confirm_payment`, `fail_payment`, refunds, cancellations, inventory functions, courier functions, reports |
| `…000600_rls_grants_storage.sql` | RLS policies, guard triggers, function grants, storage buckets and policies |
| `…000700_templates.sql` | Notification templates |
| `…000800_fix_search_vector_grant.sql` | Lets staff sessions evaluate the products search column (found by the DB tests) |

## Conventions

- Money is `bigint` kobo in `*_minor` columns. Currency is `NGN`.
- Timestamps are `timestamptz`. "Business dates" use Africa/Lagos (`lagos_today()`).
- Stock is tracked per batch, with a conservation check:
  `qty_available + qty_reserved + qty_sold + qty_damaged + qty_expired = qty_received + qty_adjusted`.
- `content_versions` and `audit_logs` are append-only (an update trigger raises).

## Access model

- **Roles:** `super_admin`, `operations_manager`, `catalogue_manager`, `inventory_officer`, `finance_officer`, `marketing_officer`, `customer_support`, `delivery_personnel`, and customer (anyone without a staff role).
- **Permission checks:** `role_permissions` maps roles to a permission catalogue (`products.write`, `pricing.write`, `payments.verify`, `refunds.approve`, …). `has_permission(p)` checks it.
- **MFA:** `has_permission` returns false for MFA-requiring roles unless the session is `aal2`. Only couriers are exempt.
- **RLS:** policies use `has_permission`. Customers see only their own rows (`user_id = auth.uid()`). Anonymous users see only published catalogue/CMS data.
- **Guard triggers** enforce:
  - status changes need `products.publish`;
  - price changes need `pricing.write`;
  - privileged columns can't be self-edited.
- **Functions:** `SECURITY DEFINER` functions call `require_permission(...)` themselves. `EXECUTE` is revoked from `public/anon/authenticated` by default and granted function by function.
- **Service-role-only functions** (`place_order`, `price_cart`, `confirm_payment`, …) are callable only from server code.

## Key functions

| Function | Purpose |
|---|---|
| `price_cart(items, coupon, fulfilment, email, user)` | Authoritative quote: prices, promotions, delivery fee, tax, line errors |
| `place_order(p)` | Idempotent order creation + FEFO reservation (`INSUFFICIENT_STOCK`, `CART_INVALID`, `COUPON_INVALID`) |
| `create_payment` / `confirm_payment` / `fail_payment` | Payment lifecycle; `confirm_payment` is idempotent (`already_confirmed`) and checks amount/currency |
| `mark_payment_pending` / `verify_bank_transfer` | Bank transfer: a receipt only marks *pending*; finance verifies the amount against the bank statement |
| `request_refund` / `approve_refund` / `complete_refund` | Refunds, with optional dual control, never exceeding the amount paid |
| `cancel_order` / `cancel_my_order` | Releases reservations; refunds are a separate step |
| `araf_apply_status` | Applies an ARAF session transition under `araf_transition_allowed` |
| `my_deliveries` / `courier_update_delivery` | Courier-scoped delivery list and actions (assignment-checked) |
| `publish_content_page` | Snapshots draft blocks into an immutable version and publishes it |
| `report_sales` / `report_inventory` / `admin_dashboard` | Reporting (`reports.view`) |
