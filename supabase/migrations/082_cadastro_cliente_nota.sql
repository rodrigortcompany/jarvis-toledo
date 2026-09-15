-- 082 — Cadastro do cliente para a nota, cobrado no Ganho com papel.
--
-- Rodrigo, 15/09/2026: "Cadastro do CLIENTE (NOME, endereço, CPF ou CNPJ,
-- Inscrição Estadual (se CNPJ e se tiver), e-mail não é obrigado) se tiver COM
-- PAPEL (NF) aí é obrigatório esses dados."
--
-- `toledo_clientes` já tem nome, tipo (PF/PJ), cpf_cnpj e email. Faltava:
--
--   inscricao_estadual      o número, só dígitos (produtor rural de SP com "P")
--   sem_inscricao_estadual  a empresa declarou que NÃO TEM. Vazio sozinho não
--                           diz se não tem ou se ninguém perguntou.
--   endereco_cadastro_id    qual dos endereços do cliente é o da nota (a
--                           entrega pode ser numa obra em outra cidade).
--
-- ✅ SEGURO: só acrescenta colunas anuláveis/com default. Nenhuma linha muda.
--
-- ROLLBACK:
--   alter table public.toledo_clientes
--     drop constraint if exists toledo_clientes_ie_ou_sem_ie,
--     drop column if exists endereco_cadastro_id,
--     drop column if exists sem_inscricao_estadual,
--     drop column if exists inscricao_estadual;

begin;

alter table public.toledo_clientes
  add column if not exists inscricao_estadual text,
  add column if not exists sem_inscricao_estadual boolean not null default false,
  add column if not exists endereco_cadastro_id uuid references public.toledo_enderecos (id) on delete set null;

-- As duas respostas não convivem: ou tem o número, ou declarou que não tem.
alter table public.toledo_clientes drop constraint if exists toledo_clientes_ie_ou_sem_ie;
alter table public.toledo_clientes
  add constraint toledo_clientes_ie_ou_sem_ie check (not (sem_inscricao_estadual and inscricao_estadual is not null));

commit;
