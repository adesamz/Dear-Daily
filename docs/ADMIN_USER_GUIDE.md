# Admin user guide

Sign in at `/login`. Staff accounts must set up two-step verification (an authenticator app) on first sign-in. You'll see only the sections your role allows.

| Role | Typical sections |
|---|---|
| Super admin | Everything, including users and roles |
| Operations manager | Orders, customers, subscriptions, delivery, cancellations, refund requests |
| Catalogue manager | Products, prices, categories, collections, media |
| Inventory officer | Inventory batches and locations |
| Finance officer | Payments, bank-transfer verification, reconciliation, refunds approval, reports, exports |
| Marketing officer | Coupons, website/CMS, media |
| Customer support | Orders (read), customers, support requests, subscriptions |
| Delivery personnel | The delivery portal at `/delivery` only |

## Daily routine

1. **Dashboard:** today's orders, revenue (paid only), low-stock and near-expiry warnings, and pending bank transfers.
2. **Payments → pending bank transfers:**
   - Open each one and compare it with the bank statement.
   - Enter the amount actually received and the bank reference. Only an exact match confirms the order.
   - Never confirm from a customer's screenshot.
3. **Orders:**
   - Move paid orders through processing → ready → out for delivery / ready for pickup → completed.
   - Add internal notes as needed.
   - Cancelling releases the stock. Refunds are a separate step: request, then approve, then complete.
4. **Delivery:** for each date, assign couriers to deliveries. Couriers update the status and upload proof from their phones.
5. **Inventory:**
   - Receive each production batch with its batch number, made and expiry dates, and quantity.
   - Quarantine or reject batches that fail quality checks. They become unsellable immediately.
   - Expired batches are excluded from sale automatically.

## Catalogue

- **New product:** Products → New. Enter the name, category, first variant (size, SKU, price in ₦) and save as a draft.
- **Product editor:**
  - Description, ingredients, allergens, storage and nutrition. Enter nutrition values only from verified lab or label data, and leave them blank otherwise.
  - Variants and prices. Price changes need the pricing permission and are recorded in price history. Future price changes can be scheduled.
  - Images. Upload real photographs and add alt text. Tick **"genuine photographs"** only for real photos of the actual product. Placeholder art is labelled as such.
  - Bundles (fixed contents or "pick N").
  - Review moderation.
- **Publish** needs a category and at least one active variant. The storefront updates immediately. Unpublish or archive to hide a product.
- **Categories and collections:** create them and order products for storefront sections.

## Website (CMS)

- **Website** holds brand colours (contrast-checked), the announcement bar, SEO defaults and social links.
- **Pages** (home, policies, custom pages, blog):
  - Edit blocks in draft, preview at `/preview/<id>`, then **Publish**.
  - Each publish creates a version you can restore.
- **Testimonials** show only after you confirm they are genuine customer feedback you have permission to publish.

## Marketing

- **Coupons:** percentage, fixed or free delivery, with optional dates, usage limits, a minimum spend and first-order-only.
- **Email marketing** reaches only customers who opted in. The opt-in counts are shown.

## Settings and integrations

- **Settings:**
  - Commerce: stock hold time, minimum shelf life, features.
  - Contact, tax, notifications and templates.
  - Bank transfer account.
- **Integrations** shows which providers have keys configured, in test or live mode (never the keys themselves), plus the webhook URLs to register. A provider can't be enabled while its configuration is incomplete.
- **Users:** grant roles to people who have already registered. No accounts or passwords are created for anyone.
- **Audit log:** every sensitive change, with redacted before and after values.

## Reports and exports

Reports cover sales by day, week, month, product, variant, category, payment method and zone, plus inventory. CSV export needs the export permission. Test and live data are reported separately.
