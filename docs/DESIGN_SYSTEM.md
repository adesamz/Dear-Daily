# Design system

## Brand tokens

Defined in `src/app/globals.css` as CSS variables. Admins can override the brand colours in Admin → Website → Brand. Changes are checked against WCAG contrast first (`lib/brand.ts → validatePalette`).

| Token | Hex | Use |
|---|---|---|
| cream | `#FFF9F1` | Page background |
| plum | `#43283D` | Primary text, headings, primary buttons |
| blush | `#FBE5E7` | Soft surfaces, image backdrops |
| pistachio | `#DCE8BE` | Highlights, info panels |
| berry | `#C65678` | Accent. Use the darker `berry-700` mix for text on light backgrounds |
| sage | `#547A59` | Success, freshness, discounts |
| charcoal | `#292524` | Body text |

Semantic colours: success `#2F6B3A`, warning `#8A5A00`, danger `#B42318`, muted text `#6B6259`. All meet 4.5:1 on cream and white.

## Type

- **Display:** Fraunces (`font-display`), for headings and prices in hero areas.
- **Body and UI:** DM Sans (`font-sans`).
- Both load through `next/font` (self-hosted, `display: swap`).

## Components

- `src/components/ui`: `Button` (sizes sm/md/lg; variants primary/outline/ghost), `Badge`, `Card`, `Field`/`Input`/`Select`/`Textarea` (label, hint and error are wired with `aria-describedby`/`aria-invalid`), `Price`, `Skeleton`.
- `src/components/store`: product card, gallery, purchase panel (size radiogroup, quantity stepper), cart drawer (Radix Dialog), checkout form, CMS `blocks.tsx`.
- `src/components/admin`: panel, data table, forms (`AdminForm`, `Submit` with pending state), status badges.

## CMS blocks

The CMS supports these block types: hero, image_text, product_collection, category_grid, promo_banner, video, faq, newsletter, testimonials, rich_text, brand_story, cta, flavour_discovery, bundle_builder, subscription, freshness and social.

Testimonials render **only** when an editor confirms they are genuine, attributable feedback (`verified_genuine`). The seed contains no testimonials or reviews.

## Accessibility rules (WCAG 2.2 AA)

- Every interactive control has a visible focus ring and a minimum 40×40px target (44px on mobile primary actions).
- Forms:
  - use real `<label>`s;
  - announce errors with `role="alert"`;
  - move focus to the first invalid field on submit.
- Live regions (`aria-live="polite"`) announce cart and quote updates.
- Motion respects `prefers-reduced-motion`; reveal animations are disabled.
- Images:
  - Product images need alt text; admin requires it on upload.
  - Decorative images use `alt=""`.
- Generated placeholder art is labelled in admin and not presented as product photography.
- Automated axe checks run in the Playwright suite (see TEST_REPORT).
