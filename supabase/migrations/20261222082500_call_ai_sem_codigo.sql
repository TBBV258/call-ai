-- Só depois de instalar a função que já não usa o código
alter table call_ai.acesso drop column codigo_sha256;
drop table call_ai.tentativas;
