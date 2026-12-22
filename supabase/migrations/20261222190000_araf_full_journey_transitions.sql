-- Pay with ARAF full financing journey (the sandbox demo runs it end to end). Its signed events arrive in this order:
--   application.created → application.eligible → application.submitted → application.under_review →
--   financing.approved → financing.booked → vendor.payment_pending → vendor.payment_confirmed → goods.release_authorized
-- i.e. application_pending → offer_available → submitted → under_review → offer_accepted → settlement_pending → settled.
-- Before this migration three of those steps were refused, so the order could never reach "settled" (paid).
--
-- Added (nothing removed):
--   application_pending     → offer_available        eligible without a manual credit review
--   offer_available         → submitted              the customer accepted the offer; the application went to ARAF
--   under_review            → offer_accepted         ARAF approved the financing
--   submitted / under_review → application_in_progress  ARAF asked the customer for more information
--   application_in_progress → offer_accepted         approved after the customer answered
-- Still refused: any path into "settled" that skips approval (settled needs offer_accepted or settlement_pending),
-- and "settled" itself still requires a verified release for the exact order amount (araf_apply_status).

create or replace function public.araf_transition_allowed(p_from text, p_to text) returns boolean
language sql immutable as $$
  select (p_from, p_to) in (
    ('initiated', 'application_pending'), ('initiated', 'application_in_progress'), ('initiated', 'cancelled'),
    ('initiated', 'expired'), ('initiated', 'failed'),
    ('application_pending', 'application_in_progress'), ('application_pending', 'under_review'), ('application_pending', 'declined'),
    ('application_pending', 'cancelled'), ('application_pending', 'expired'),
    ('application_in_progress', 'under_review'), ('application_in_progress', 'offer_available'), ('application_in_progress', 'declined'),
    ('application_in_progress', 'cancelled'), ('application_in_progress', 'expired'),
    ('under_review', 'offer_available'), ('under_review', 'declined'), ('under_review', 'expired'), ('under_review', 'cancelled'),
    ('offer_available', 'offer_accepted'), ('offer_available', 'declined'), ('offer_available', 'expired'), ('offer_available', 'cancelled'),
    ('offer_accepted', 'settlement_pending'), ('offer_accepted', 'settled'), ('offer_accepted', 'failed'), ('offer_accepted', 'cancelled'),
    ('settlement_pending', 'settled'), ('settlement_pending', 'failed'), ('settlement_pending', 'expired'),
    ('settled', 'reversed'),
    -- submitted
    ('initiated', 'submitted'), ('application_pending', 'submitted'), ('application_in_progress', 'submitted'),
    ('submitted', 'under_review'), ('submitted', 'offer_available'), ('submitted', 'offer_accepted'), ('submitted', 'declined'),
    ('submitted', 'cancelled'), ('submitted', 'expired'), ('submitted', 'failed'),
    -- full financing journey
    ('application_pending', 'offer_available'), ('offer_available', 'submitted'), ('under_review', 'offer_accepted'),
    ('submitted', 'application_in_progress'), ('under_review', 'application_in_progress'), ('application_in_progress', 'offer_accepted'))
$$;
