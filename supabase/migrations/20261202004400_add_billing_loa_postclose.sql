-- Safe additive migration for Priority 3:
-- 1. TC Fee Billing & Paid tracking (separating Closed vs Invoiced vs Paid)
-- 2. Weekly LOA Lender Check-in tracking
-- 3. Post-Close Retention milestones (3-day review, 30-day referral, 365-day anniversary)
-- Zero existing rows are deleted or overwritten.

alter table public.transactions
  add column if not exists tc_fee_status text default 'PENDING_INVOICE',
  add column if not exists tc_fee_payer text default 'TITLE',
  add column if not exists tc_fee_invoiced_at timestamp with time zone,
  add column if not exists tc_fee_paid_at timestamp with time zone,
  add column if not exists lender_last_checkin_at timestamp with time zone,
  add column if not exists lender_checkin_status text,
  add column if not exists lender_checkin_notes text,
  add column if not exists post_close_review_sent_at timestamp with time zone,
  add column if not exists post_close_referral_sent_at timestamp with time zone,
  add column if not exists post_close_anniversary_sent_at timestamp with time zone;
