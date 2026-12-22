-- Chamadas telefónicas pela Twilio. A chave vai no endereço que a Twilio chama; aqui fica só o resumo dela.
create table call_ai.tel_linha (
  unica boolean primary key default true check (unica),
  chave_sha256 text not null
);
alter table call_ai.tel_linha enable row level security;
