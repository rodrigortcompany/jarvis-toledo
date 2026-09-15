-- A ROLETA PROCESSA UMA MENSAGEM POR VEZ POR TELEFONE
--
-- O n8n antigo lia a fila do RabbitMQ com `parallelMessages: 1` e esperava 20s
-- antes de decidir. A rota do Toledo OS roda em paralelo: "Oi" e "quero
-- orçamento" do mesmo lead novo, no mesmo segundo, eram dois webhooks que viam o
-- contato "sem negócio" ao mesmo tempo — e cada um girava a roleta. Um cliente,
-- dois leads, duas vendedoras (achado comparando com o n8n, 14/09/2026).
--
-- Trava no banco: só pode existir UMA reserva em PROCESSANDO por telefone. A
-- segunda mensagem espera a primeira terminar (lib/roleta-whatsapp) e, quando
-- decide, já encontra o negócio aberto.
--
-- ✅ SEGURO: índice parcial novo; a tabela tinha 0 linhas em PROCESSANDO.
-- ROLLBACK: drop index if exists public.toledo_roleta_eventos_um_processando_por_telefone;

create unique index if not exists toledo_roleta_eventos_um_processando_por_telefone
  on public.toledo_roleta_eventos (telefone)
  where decisao = 'PROCESSANDO';
