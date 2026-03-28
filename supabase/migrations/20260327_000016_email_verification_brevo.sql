alter table users
  add column if not exists email_verified_at timestamptz;

update users
set email_verified_at = coalesce(email_verified_at, created_at, now())
where email_verified_at is null;

create table if not exists email_verification_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists users_email_verified_at_idx
  on users(email_verified_at);

create index if not exists email_verification_codes_user_created_idx
  on email_verification_codes(user_id, created_at desc);

create index if not exists email_verification_codes_email_created_idx
  on email_verification_codes(lower(email), created_at desc);

create index if not exists email_verification_codes_active_idx
  on email_verification_codes(user_id, consumed_at, expires_at desc);
