-- Safe additive migration: store each transaction's Google Drive folder link
alter table public.transactions
  add column if not exists drive_folder_url text;
