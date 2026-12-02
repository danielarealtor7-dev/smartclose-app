-- Safe, non-destructive migration: allow DRAFT ("Borrador") status in transactions.status check constraint.
-- Zero existing rows are modified or deleted.
alter table public.transactions
  drop constraint if exists transactions_status_check;

alter table public.transactions
  add constraint transactions_status_check
  check (status in ('DRAFT', 'ACTIVE', 'PENDING', 'CLOSED', 'CANCELLED'));
