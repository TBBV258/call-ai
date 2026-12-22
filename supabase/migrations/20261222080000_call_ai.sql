-- Tudo fica no esquema call_ai. Não toca noutras tabelas e apaga-se com: drop schema call_ai cascade;
create schema if not exists call_ai;
revoke all on schema call_ai from public;

create table call_ai.chamadas (
  id uuid primary key default gen_random_uuid(),
  inicio timestamptz not null default now(),
  ultima timestamptz not null default now(),
  fim timestamptz,
  tel text not null,
  origem text not null,              -- IP cifrado, só para limitar abusos
  turnos int not null default 0,
  estado jsonb not null,             -- memória da conversa
  linhas jsonb not null default '[]',
  resumo jsonb not null default '{}'
);
create index on call_ai.chamadas (inicio desc);
create index on call_ai.chamadas (origem, inicio);

-- pedidos, visitas e pedidos de retorno criados nas chamadas
create table call_ai.registos (
  id bigint generated always as identity primary key,
  chamada uuid not null references call_ai.chamadas on delete cascade,
  tipo text not null check (tipo in ('pedido', 'visita', 'retorno')),
  numero text,
  dados jsonb not null,
  criado timestamptz not null default now()
);
create index on call_ai.registos (chamada);
create sequence call_ai.num_pedido start 1043;
create sequence call_ai.num_visita start 219;

create table call_ai.acesso (
  unico boolean primary key default true check (unico),
  codigo_sha256 text not null,
  sal text not null default encode(sha256(gen_random_uuid()::text::bytea), 'hex')
);
create table call_ai.tentativas (origem text not null, quando timestamptz not null default now());
create index on call_ai.tentativas (origem, quando);

-- sem políticas: as chaves públicas não leem nada; só a função do servidor
alter table call_ai.chamadas enable row level security;
alter table call_ai.registos enable row level security;
alter table call_ai.acesso enable row level security;
alter table call_ai.tentativas enable row level security;
