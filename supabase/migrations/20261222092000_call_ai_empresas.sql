-- Empresas clientes, com plano, limite de minutos e estado
create table call_ai.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text not null default '',
  responsavel text not null default '',
  plano text not null default 'Starter' check (plano in ('Starter', 'Pro', 'Enterprise')),
  minutos int not null check (minutos between 1 and 1000000),
  preco int not null default 0 check (preco between 0 and 100000000),   -- MZN por mês
  estado text not null default 'teste' check (estado in ('ativa', 'teste', 'suspensa')),
  oque text not null default '',
  factos text not null default '',                                        -- o que o agente sabe
  setor text unique,                                                      -- só nas empresas de demonstração
  criada timestamptz not null default now()
);
alter table call_ai.empresas enable row level security;
alter table call_ai.chamadas add column empresa_id uuid references call_ai.empresas on delete set null;
create index on call_ai.chamadas (empresa_id, inicio);
insert into call_ai.empresas (nome, minutos, plano, setor, oque) values
  ('Restaurante Mafurra', 1000, 'Pro', 'restaurante', 'Demonstração'), ('Clínica Baobá', 1000, 'Pro', 'clinica', 'Demonstração'),
  ('Auto Zambeze', 1000, 'Pro', 'oficina', 'Demonstração'), ('Embondeiro', 1000, 'Pro', 'distribuidora', 'Demonstração'), ('Hotel Maré Alta', 1000, 'Pro', 'hotel', 'Demonstração');
update call_ai.chamadas c set empresa_id = e.id from call_ai.empresas e where e.setor = c.setor;
