-- Consulta de documentos com confirmação de identidade. Só acrescenta; nada fora do esquema call_ai.
alter table call_ai.empresas add column documentos text check (documentos in ('teste'));  -- de onde vêm os documentos; vazio = sem consulta

-- Documentos fictícios, com os mesmos números e estados da Walaka
create table call_ai.teste_clientes (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references call_ai.empresas on delete cascade,
  nome text not null, nuit text not null, telefone text not null default '',
  unique (empresa_id, nuit), unique (empresa_id, id)
);
create table call_ai.teste_documentos (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references call_ai.empresas on delete cascade,
  cliente_id bigint not null,
  tipo text not null check (tipo in ('FATURA', 'VD', 'RECIBO')),
  numero text not null,
  emissao date not null, vencimento date,
  total numeric(14, 2) not null, pago numeric(14, 2) not null default 0, moeda text not null default 'MZN',
  estado text not null,              -- o da Walaka: pending, partially_paid, paid, overdue, cancelled, draft, issued
  unique (empresa_id, numero),
  foreign key (empresa_id, cliente_id) references call_ai.teste_clientes (empresa_id, id) on delete cascade
);

-- Um código por linha. O SMS só fica escrito aqui enquanto é simulado.
create table call_ai.codigos (
  id bigint generated always as identity primary key,
  chamada uuid not null references call_ai.chamadas on delete cascade,
  empresa_id uuid not null references call_ai.empresas on delete cascade,
  nuit text not null, pedido jsonb not null, codigo_sha256 text not null, sms text,
  tentativas int not null default 0, confirmado boolean not null default false,
  criado timestamptz not null default now(), expira timestamptz not null
);
create index on call_ai.codigos (chamada, id);
create index on call_ai.codigos (empresa_id, nuit, criado);

-- Rasto de cada consulta, sem o NUIT
create table call_ai.consultas (
  id bigint generated always as identity primary key,
  chamada uuid not null references call_ai.chamadas on delete cascade,
  empresa_id uuid not null references call_ai.empresas on delete cascade,
  tipo text not null default '', numero text not null default '', resultado text not null,
  quando timestamptz not null default now()
);
create index on call_ai.consultas (chamada);

alter table call_ai.teste_clientes enable row level security;
alter table call_ai.teste_documentos enable row level security;
alter table call_ai.codigos enable row level security;
alter table call_ai.consultas enable row level security;
