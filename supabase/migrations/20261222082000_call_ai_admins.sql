-- Entrada na área da equipa com conta do Supabase Auth, em vez de um código partilhado
create table call_ai.admins (
  user_id uuid primary key references auth.users on delete cascade,
  papel text not null default 'superadmin' check (papel in ('superadmin')),
  criado timestamptz not null default now()
);
alter table call_ai.admins enable row level security;
