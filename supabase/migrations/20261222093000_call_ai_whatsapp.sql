-- Chamadas recebidas pelo WhatsApp. Só a função call-ai-whatsapp lê e escreve aqui.
create table call_ai.wa_linha (
  unica boolean primary key default true check (unica),
  numero_id text not null,           -- "Phone number ID" da Meta
  conta_id text not null             -- "WhatsApp Business Account ID" da Meta
);
create table call_ai.wa_chamadas (
  id text primary key,               -- identificador da chamada na Meta
  de text not null default '',
  nome text not null default '',
  sdp text not null default '',
  estado text not null default 'toca' check (estado in ('toca', 'apanhada', 'atendida', 'terminada')),
  criada timestamptz not null default now()
);
create index on call_ai.wa_chamadas (criada);
alter table call_ai.wa_linha enable row level security;
alter table call_ai.wa_chamadas enable row level security;
