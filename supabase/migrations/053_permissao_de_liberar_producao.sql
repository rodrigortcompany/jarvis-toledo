-- LIBERAR PRODUÇÃO É UMA PERMISSÃO PRÓPRIA.
--
-- 🔴 Correção de um acoplamento que eu mesmo criei horas antes, ao fazer
-- `liberarPedido` aceitar quem tem `aprova_desconto`.
--
-- São duas decisões diferentes, tomadas por gente diferente, com base em coisas
-- diferentes:
--   · aprovar desconto  = decisão COMERCIAL sobre margem ("esse preço fecha?")
--   · liberar produção  = decisão FINANCEIRA sobre caixa ("o dinheiro entrou?")
--
-- Juntar as duas numa flag significava que marcar alguém para aprovar desconto
-- lhe daria, de carona e sem ninguém decidir isso, o poder de mandar a fábrica
-- produzir antes de o pagamento cair. Hoje ninguém tem a flag marcada, então o
-- estrago era zero — mas o acoplamento ficaria esperando a primeira pessoa.
--
-- Foi assim que o Rodrigo pediu a aprovação ("Kaique ou Jefferson ou o
-- financeiro"): por PESSOA, não por papel. A flag resolve sem escrever nome de
-- gente no código — cadastrar o Jefferson e marcar esta coluna basta.

alter table toledo_profiles
  add column if not exists libera_producao boolean not null default false;

comment on column toledo_profiles.libera_producao is
  'Pode liberar pedido para a produção. SEPARADA de aprova_desconto: aquela é decisão comercial sobre margem, esta é decisão financeira sobre caixa. Admin e papel financeiro passam sempre.';
