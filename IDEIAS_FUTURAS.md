# IDEIAS_FUTURAS.md — Toledo OS

Nada fora do plano sem registrar aqui (PLANO Parte 7 item 6).

- QR code no PDF de produção → finalizar da fábrica (F4, opcional no plano)
- Otimizador de rota OSRM/ORS via API externa (F4, só se a operação pedir)
- NFe: hook arquitetado, não implementado
- Integração AtendeBot (webhook de lead) — investigar API na F2
- Exportação Excel/PDF nas tabelas de Relatórios e Estoque (padrão do original — PLANO 3.7/Parte 5; F1 não exige)
- Movimentação de estoque transacional (RPC no Postgres: inserir movimentação + atualizar saldo num commit único; hoje são 2 writes app-level em estoque/actions.ts)
- Drag-and-drop no Kanban PCP (spec-kanban §7.2): F1 entrega botões de ação + ação em massa; drop cairia na mesma server action `moverStatusOP`
- **Luís IA v2** (evolui `src/lib/luis/`): (a) ferramentas de LOGÍSTICA quando a F3 existir — carga por caminhão, rota/corredor, capacidade por produto (ADENDO A3/A4), respondendo "qual caminhão leva a carga X"; (b) streaming da resposta (SSE) p/ UX mais viva; (c) AÇÕES com duplo-check pelo chat (hoje é só leitura) — ex.: "cria a OP do pedido 10023" → confirma → executa a server action; (d) proatividade: Luís sugere carga ao finalizar OP (A4) e avisa PCP no in-app.
