-- Chamadas com voz em tempo real, por setor, com agenda e dados captados
alter table call_ai.chamadas alter column tel set default '';
alter table call_ai.chamadas add column setor text not null default 'guiao', add column empresa text, add column dados jsonb not null default '[]';
alter table call_ai.registos drop constraint registos_tipo_check;
alter table call_ai.registos add constraint registos_tipo_check check (tipo in ('pedido', 'visita', 'retorno', 'marcacao', 'avaria', 'recado'));
alter table call_ai.registos add column agenda text, add column quando timestamp;
create index on call_ai.registos (agenda, quando) where quando is not null;
