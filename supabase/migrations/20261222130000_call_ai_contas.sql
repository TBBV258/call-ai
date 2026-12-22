-- Contas das empresas clientes. Não são contas do Supabase Auth: essas dariam entrada também no recolixo. Só acrescenta.
create table call_ai.contas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references call_ai.empresas on delete cascade,
  email text not null unique check (email = lower(email)),
  senha text,                        -- PBKDF2; vazia até a pessoa escolher a palavra-passe
  convite_sha256 text unique,        -- link de uso único para escolher a palavra-passe
  convite_expira timestamptz,
  ultima_entrada timestamptz,
  criada timestamptz not null default now()
);
create index on call_ai.contas (empresa_id);

create table call_ai.sessoes (
  token_sha256 text primary key,
  conta_id uuid not null references call_ai.contas on delete cascade,
  expira timestamptz not null
);
create index on call_ai.sessoes (conta_id);

-- Entradas falhadas, para travar quem tenta adivinhar palavras-passe
create table call_ai.entradas_falhadas (
  id bigint generated always as identity primary key,
  email_sha256 text not null, origem text not null, quando timestamptz not null default now()
);
create index on call_ai.entradas_falhadas (quando);

-- sem políticas: as chaves públicas não leem nada; só a função do servidor
alter table call_ai.contas enable row level security;
alter table call_ai.sessoes enable row level security;
alter table call_ai.entradas_falhadas enable row level security;
