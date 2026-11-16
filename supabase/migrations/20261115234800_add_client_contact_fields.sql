-- Additive migration: client email/phone fields on transactions, updated_at on contacts, and expanded task statuses
alter table public.transactions
  add column if not exists buyer_email text,
  add column if not exists buyer_phone text,
  add column if not exists seller_email text,
  add column if not exists seller_phone text;

alter table public.contacts
  add column if not exists updated_at timestamp with time zone default timezone('utc'::text, now());

alter table public.tasks
  drop constraint if exists tasks_status_check;

alter table public.tasks
  add constraint tasks_status_check
  check (status in ('TODO', 'DONE', 'PENDING', 'IN_PROGRESS', 'WAITING', 'COMPLETED', 'WAIVED'));
