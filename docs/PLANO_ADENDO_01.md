# PLANO — ADENDO 01 (pedidos do Rodrigo, áudio de 20/07/2026)

Requisitos novos por cima do plano mestre. Mapeados por fase. Nada disso substitui
o plano; complementa.

## A1. Máquinas com status operacional 🔧 (ENTRA JÁ — nesta rodada da Fase 1)
- Admin cadastra máquinas e os MODELOS de fabricação de cada uma (`tipos_produto`).
- Status operacional: `OPERANDO | PARADA | MANUTENCAO | QUEBRADA`, com motivo e
  desde quando (histórico via EVENTO_STATUS).
- Máquina QUEBRADA/MANUTENCAO não recebe OP nova (aviso na atribuição).
- Rastreio: qual máquina produziu o quê e quanto (OP já tem `maquina_id`;
  relatório por máquina no dashboard).
- Migration: `002_maquinas_status.sql`.

## A2. Bobinas com peso → capacidade de produção 📦 (antecipar da F4 → logo após F1)
- Cadastrar bobinas físicas com peso; estoque em kg vira **m² equivalente por
  produto** ("com as bobinas no chão dá pra produzir X m² de Trapézio 40").
- É a dor 0.2#3 do plano ("estoque de bobina não vira metragem") + pedido explícito.

## A3. Caminhões com capacidade por produto 🚚 (F3, detalha o VEICULO)
- Além de peso/comprimento: **capacidade por modelo termoacústico**
  (ex.: quantas EPS 50, quantas EPS 30 cabem). Tabela de capacidades por
  produto/veículo, usada pelo validador de romaneio.

## A4. IA de carga e rota proativa 🤖 (F3, sobe o nível do acumulador)
- Quando a OP finaliza: o sistema SUGERE em qual caminhão jogar a carga,
  considerando rota já programada do caminhão (corredor), espaço restante
  (peso + m² + capacidade por produto A3) e prazo do pedido.
- Meta: cargas o mais perto de 100% de ocupação sem fugir da rota.
- Notificação ao PCP/logística (in-app; WhatsApp depois).

## A5. "Luís IA" — assistente do sistema 🤵 (módulo novo; v1 junto da F3)
- Chat interno ("bonequinho Luís") disponível pra PCP, logística e comercial.
- Responde com os DADOS do sistema: "qual caminhão consegue entregar a carga
  nº X?" → resposta com raciocínio (rota, espaço, capacidade por produto, prazo).
- Implementação: endpoint server-side chamando a API da Anthropic com
  ferramentas de consulta read-only ao banco (pedidos, OPs, remessas, veículos,
  corredores, estoque). Sem ação destrutiva via chat na v1 (só leitura +
  sugestões). Log de conversas p/ auditoria.
- Requisito de env: `ANTHROPIC_API_KEY` no Vercel.

## Ordem de entrega proposta
1. F1 core (rodada atual) **+ A1**
2. A2 (bobinas → m²) como F1.5
3. F2 CRM (plano)
4. F3 logística **+ A3 + A4 + Luís IA v1 (A5)**
