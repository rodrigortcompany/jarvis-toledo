-- ============================================================
-- TOLEDO OS — Migration 003: SEEDS DO CATÁLOGO
-- ⚠️  RASCUNHO A VALIDAR COM O CLIENTE (Kaique/Jefferson — Toledo Metais).
--     Todo valor [ESTIMADO] da spec entra aqui como rascunho; a implantação
--     corrige em tela. Fonte: docs/specs/spec-catalogo.md (prints 136–142,
--     088, 129/133 do sistema original — custos = Prisma 17/07/2026, entram
--     como custo_referencia; custo_medio fica nulo até entradas reais).
-- Idempotente: UUIDs fixos + ON CONFLICT DO NOTHING.
-- NÃO aplicada automaticamente — aplicar só após revisão.
-- ============================================================

-- ── MATERIAIS (spec §3) ──────────────────────────────────────
-- Bobinas: unidade kg, peso_kg_por_unidade = 1 (kg pesa 1 kg).
insert into public.toledo_materiais
  (id, nome, categoria, unidade, peso_kg_por_unidade, custo_referencia, min_bobinas, min_kg) values
  ('7b000000-0000-4000-8000-000000000001', 'Bobina aço galvalume',             'BOBINA', 'kg', 1.0,  7.06, 4, 20000),
  ('7b000000-0000-4000-8000-000000000002', 'Bobina aço pintado branco',        'BOBINA', 'kg', 1.0,  7.90, 2, 10000),
  ('7b000000-0000-4000-8000-000000000003', 'Bobina aço pintado preto',         'BOBINA', 'kg', 1.0,  7.90, 1,  5000),
  ('7b000000-0000-4000-8000-000000000004', 'Bobina Cerâmica',                  'BOBINA', 'kg', 1.0,  8.04, 1,  4000),
  ('7b000000-0000-4000-8000-000000000005', 'Bobina aço amadeirado claro',      'BOBINA', 'kg', 1.0,  9.50, 3, 12000),
  ('7b000000-0000-4000-8000-000000000006', 'Bobina aço amadeirado escuro 3D',  'BOBINA', 'kg', 1.0, 10.50, 1,  4000), -- mínimos [ESTIMADO]
  ('7b000000-0000-4000-8000-000000000007', 'Bobina aço amadeirado rústico',    'BOBINA', 'kg', 1.0, 10.50, 1,  4000)  -- mínimos [ESTIMADO]
on conflict (id) do nothing;

-- Isolantes: unidade un (1 chapa = 1 m², como no original).
-- Pesos por unidade são ESTIMATIVA POR DENSIDADE (EPS ~13 kg/m³, PIR ~38 kg/m³)
-- — impactam só o peso de carga (Fase 3); validar com pesagem real na implantação.
insert into public.toledo_materiais
  (id, nome, categoria, unidade, peso_kg_por_unidade, custo_referencia) values
  ('7b000000-0000-4000-8000-000000000008', 'EPS (isopor) Trapézio de 30', 'ISOLANTE', 'un', 0.40,  8.50),
  ('7b000000-0000-4000-8000-000000000009', 'EPS (isopor) Trapézio de 50', 'ISOLANTE', 'un', 0.65, 14.46),
  ('7b000000-0000-4000-8000-000000000010', 'EPS (isopor) Bandeja de 30',  'ISOLANTE', 'un', 0.40, 16.55),
  ('7b000000-0000-4000-8000-000000000011', 'EPS (isopor) Bandeja de 50',  'ISOLANTE', 'un', 0.65, 21.68),
  ('7b000000-0000-4000-8000-000000000012', 'PIR Trapézio de 30',          'ISOLANTE', 'un', 1.20, 28.00), -- custo [ESTIMADO]
  ('7b000000-0000-4000-8000-000000000013', 'Cola PU',                     'COLA',     'kg', 1.0,  23.55),
  ('7b000000-0000-4000-8000-000000000014', 'Filme plástico',              'FILME',    'm2', 0.03,  1.00)  -- custo/peso [ESTIMADO]
on conflict (id) do nothing;

-- ── PRODUTOS (spec §2 — larguras/comprimentos [ESTIMADO] exceto forro 1,00) ──
insert into public.toledo_produtos
  (id, nome, tipo, largura_util_m, comprimento_max_m, atributos) values
  ('7a000000-0000-4000-8000-000000000001', 'Telha Trapézio 25 Galvalume',  'TRAPEZIO_25',  0.98, 12.00,
   '{"cores":["GALVALUME","BRANCO","PRETO","CERAMICA","AMADEIRADO CLARO","AMADEIRADO ESCURO","AMADEIRADO RUSTICO"],"isolantes":[],"semi":false}'::jsonb),
  ('7a000000-0000-4000-8000-000000000002', 'Telha Trapézio 40 Galvalume',  'TRAPEZIO_40',  0.98, 12.00,
   '{"cores":["GALVALUME","BRANCO","PRETO","CERAMICA","AMADEIRADO CLARO","AMADEIRADO ESCURO","AMADEIRADO RUSTICO"],"isolantes":[],"semi":false}'::jsonb),
  ('7a000000-0000-4000-8000-000000000003', 'Telha Trapézio 100 Galvalume', 'TRAPEZIO_100', 0.92, 12.00,
   '{"cores":["GALVALUME","BRANCO","PRETO","CERAMICA","AMADEIRADO CLARO","AMADEIRADO ESCURO","AMADEIRADO RUSTICO"],"isolantes":[],"semi":false}'::jsonb),
  ('7a000000-0000-4000-8000-000000000004', 'Telha Sanduíche Trapézio',     'SANDUICHE',    1.00, 12.00,
   '{"cores":["GALVALUME","BRANCO","PRETO","CERAMICA","AMADEIRADO CLARO","AMADEIRADO ESCURO","AMADEIRADO RUSTICO"],"isolantes":[{"tipo":"EPS TRAPEZIO","espessuras_mm":[30,50]},{"tipo":"PIR","espessuras_mm":[30]}],"semi":false}'::jsonb),
  ('7a000000-0000-4000-8000-000000000005', 'Telha Semi Sanduíche',         'SANDUICHE',    1.00, 12.00,
   '{"cores":["GALVALUME","BRANCO","PRETO","CERAMICA","AMADEIRADO CLARO","AMADEIRADO ESCURO","AMADEIRADO RUSTICO"],"isolantes":[{"tipo":"EPS TRAPEZIO","espessuras_mm":[30,50]},{"tipo":"EPS BANDEJA","espessuras_mm":[30,50]}],"semi":true}'::jsonb),
  ('7a000000-0000-4000-8000-000000000006', 'Telha Forro Aço',              'FORRO',        1.00,  8.00,
   '{"cores":["BRANCO","PRETO","AMADEIRADO CLARO","AMADEIRADO ESCURO","AMADEIRADO RUSTICO"],"isolantes":[{"tipo":"EPS BANDEJA","espessuras_mm":[30,50]}],"semi":false}'::jsonb)
on conflict (id) do nothing;

-- ── RECEITAS (spec §4 — 1 por produto) ───────────────────────
insert into public.toledo_receitas (id, produto_id) values
  ('7c000000-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-000000000001'),
  ('7c000000-0000-4000-8000-000000000002', '7a000000-0000-4000-8000-000000000002'),
  ('7c000000-0000-4000-8000-000000000003', '7a000000-0000-4000-8000-000000000003'),
  ('7c000000-0000-4000-8000-000000000004', '7a000000-0000-4000-8000-000000000004'),
  ('7c000000-0000-4000-8000-000000000005', '7a000000-0000-4000-8000-000000000005'),
  ('7c000000-0000-4000-8000-000000000006', '7a000000-0000-4000-8000-000000000006')
on conflict (produto_id) do nothing;

-- BASE — quantidades por m². Face marcada mesmo em telha simples (permite
-- PINTURA SUPERIOR em trapézio pintado). 4,4/5,2 kg/m² dos trapézios = [ESTIMADO]
-- p/ chapa 0,50 mm; 3,7 kg/m² = paridade Prisma (prints 137–141).
insert into public.toledo_receita_base_itens (id, receita_id, material_id, qtd_por_m2, papel) values
  -- R-P1 Trapézio 25 (simples)
  ('7d000000-0000-4000-8000-000000000001', '7c000000-0000-4000-8000-000000000001', '7b000000-0000-4000-8000-000000000001', 4.4,  'FACE_SUPERIOR'),
  -- R-P2 Trapézio 40 (simples)
  ('7d000000-0000-4000-8000-000000000002', '7c000000-0000-4000-8000-000000000002', '7b000000-0000-4000-8000-000000000001', 4.4,  'FACE_SUPERIOR'),
  -- R-P3 Trapézio 100 (simples, perfil alto = mais aço)
  ('7d000000-0000-4000-8000-000000000003', '7c000000-0000-4000-8000-000000000003', '7b000000-0000-4000-8000-000000000001', 5.2,  'FACE_SUPERIOR'),
  -- R-P4 Sanduíche (prints 137–138): 3,7 + 3,7 kg aço + 0,15 kg cola
  ('7d000000-0000-4000-8000-000000000004', '7c000000-0000-4000-8000-000000000004', '7b000000-0000-4000-8000-000000000001', 3.7,  'FACE_SUPERIOR'),
  ('7d000000-0000-4000-8000-000000000005', '7c000000-0000-4000-8000-000000000004', '7b000000-0000-4000-8000-000000000013', 0.15, null),
  ('7d000000-0000-4000-8000-000000000006', '7c000000-0000-4000-8000-000000000004', '7b000000-0000-4000-8000-000000000001', 3.7,  'FACE_INFERIOR'),
  -- R-P5 Semi Sanduíche (prints 139–140): 1 face, menos cola
  ('7d000000-0000-4000-8000-000000000007', '7c000000-0000-4000-8000-000000000005', '7b000000-0000-4000-8000-000000000001', 3.7,  'FACE_SUPERIOR'),
  ('7d000000-0000-4000-8000-000000000008', '7c000000-0000-4000-8000-000000000005', '7b000000-0000-4000-8000-000000000013', 0.10, null),
  -- R-P6 Forro (print 141): base galvalume; a COR do item troca a FACE_INFERIOR
  -- via mapa de pintura (proposta §2 — produto único de forro)
  ('7d000000-0000-4000-8000-000000000009', '7c000000-0000-4000-8000-000000000006', '7b000000-0000-4000-8000-000000000001', 3.7,  'FACE_SUPERIOR'),
  ('7d000000-0000-4000-8000-000000000010', '7c000000-0000-4000-8000-000000000006', '7b000000-0000-4000-8000-000000000001', 3.7,  'FACE_INFERIOR'),
  ('7d000000-0000-4000-8000-000000000011', '7c000000-0000-4000-8000-000000000006', '7b000000-0000-4000-8000-000000000013', 0.15, null)
on conflict (id) do nothing;

-- VARIANTES de isolante (uma por tipo + espessura; "- LISO" = EPS BANDEJA)
insert into public.toledo_receita_variantes (id, receita_id, nome, tipo_isolante, espessura_mm) values
  -- R-P4 Sanduíche
  ('7e000000-0000-4000-8000-000000000001', '7c000000-0000-4000-8000-000000000004', 'EPS 30 MM',        'EPS TRAPEZIO', 30),
  ('7e000000-0000-4000-8000-000000000002', '7c000000-0000-4000-8000-000000000004', 'EPS 50 MM',        'EPS TRAPEZIO', 50),
  ('7e000000-0000-4000-8000-000000000003', '7c000000-0000-4000-8000-000000000004', 'PIR 30 MM',        'PIR',          30),
  -- R-P5 Semi Sanduíche
  ('7e000000-0000-4000-8000-000000000004', '7c000000-0000-4000-8000-000000000005', 'EPS 30 MM',        'EPS TRAPEZIO', 30),
  ('7e000000-0000-4000-8000-000000000005', '7c000000-0000-4000-8000-000000000005', 'EPS 50 MM',        'EPS TRAPEZIO', 50),
  ('7e000000-0000-4000-8000-000000000006', '7c000000-0000-4000-8000-000000000005', 'EPS 30 MM - LISO', 'EPS BANDEJA',  30),
  ('7e000000-0000-4000-8000-000000000007', '7c000000-0000-4000-8000-000000000005', 'EPS 50 MM - LISO', 'EPS BANDEJA',  50),
  -- R-P6 Forro
  ('7e000000-0000-4000-8000-000000000008', '7c000000-0000-4000-8000-000000000006', 'EPS 30 MM',        'EPS BANDEJA',  30),
  ('7e000000-0000-4000-8000-000000000009', '7c000000-0000-4000-8000-000000000006', 'EPS 50 MM',        'EPS BANDEJA',  50)
on conflict (id) do nothing;

-- Itens das variantes (isolante: 1 chapa/m², como no original)
insert into public.toledo_receita_variante_itens (id, variante_id, material_id, qtd_por_m2) values
  ('7f000000-0000-4000-8000-000000000001', '7e000000-0000-4000-8000-000000000001', '7b000000-0000-4000-8000-000000000008', 1),
  ('7f000000-0000-4000-8000-000000000002', '7e000000-0000-4000-8000-000000000002', '7b000000-0000-4000-8000-000000000009', 1),
  ('7f000000-0000-4000-8000-000000000003', '7e000000-0000-4000-8000-000000000003', '7b000000-0000-4000-8000-000000000012', 1),
  ('7f000000-0000-4000-8000-000000000004', '7e000000-0000-4000-8000-000000000004', '7b000000-0000-4000-8000-000000000008', 1),
  ('7f000000-0000-4000-8000-000000000005', '7e000000-0000-4000-8000-000000000005', '7b000000-0000-4000-8000-000000000009', 1),
  ('7f000000-0000-4000-8000-000000000006', '7e000000-0000-4000-8000-000000000006', '7b000000-0000-4000-8000-000000000010', 1),
  ('7f000000-0000-4000-8000-000000000007', '7e000000-0000-4000-8000-000000000007', '7b000000-0000-4000-8000-000000000011', 1),
  ('7f000000-0000-4000-8000-000000000008', '7e000000-0000-4000-8000-000000000008', '7b000000-0000-4000-8000-000000000010', 1),
  ('7f000000-0000-4000-8000-000000000009', '7e000000-0000-4000-8000-000000000009', '7b000000-0000-4000-8000-000000000011', 1)
on conflict (id) do nothing;

-- ── MAPA COR → BOBINA (spec §5 — as DUAS faces de toda cor) ──
-- Cor = chave de match MAIÚSCULA sem acento ("3D" é acabamento, fica só no nome
-- do material). [A VALIDAR] quais cores a Toledo realmente estoca.
insert into public.toledo_materiais_pintura (id, cor, face, material_id) values
  ('71000000-0000-4000-8000-000000000001', 'BRANCO',             'FACE_SUPERIOR', '7b000000-0000-4000-8000-000000000002'),
  ('71000000-0000-4000-8000-000000000002', 'BRANCO',             'FACE_INFERIOR', '7b000000-0000-4000-8000-000000000002'),
  ('71000000-0000-4000-8000-000000000003', 'PRETO',              'FACE_SUPERIOR', '7b000000-0000-4000-8000-000000000003'),
  ('71000000-0000-4000-8000-000000000004', 'PRETO',              'FACE_INFERIOR', '7b000000-0000-4000-8000-000000000003'),
  ('71000000-0000-4000-8000-000000000005', 'CERAMICA',           'FACE_SUPERIOR', '7b000000-0000-4000-8000-000000000004'),
  ('71000000-0000-4000-8000-000000000006', 'CERAMICA',           'FACE_INFERIOR', '7b000000-0000-4000-8000-000000000004'),
  ('71000000-0000-4000-8000-000000000007', 'AMADEIRADO CLARO',   'FACE_SUPERIOR', '7b000000-0000-4000-8000-000000000005'),
  ('71000000-0000-4000-8000-000000000008', 'AMADEIRADO CLARO',   'FACE_INFERIOR', '7b000000-0000-4000-8000-000000000005'),
  ('71000000-0000-4000-8000-000000000009', 'AMADEIRADO ESCURO',  'FACE_SUPERIOR', '7b000000-0000-4000-8000-000000000006'),
  ('71000000-0000-4000-8000-000000000010', 'AMADEIRADO ESCURO',  'FACE_INFERIOR', '7b000000-0000-4000-8000-000000000006'),
  ('71000000-0000-4000-8000-000000000011', 'AMADEIRADO RUSTICO', 'FACE_SUPERIOR', '7b000000-0000-4000-8000-000000000007'),
  ('71000000-0000-4000-8000-000000000012', 'AMADEIRADO RUSTICO', 'FACE_INFERIOR', '7b000000-0000-4000-8000-000000000007')
on conflict (cor, face) do nothing;

-- ── MÁQUINAS genéricas (spec §6 — tudo [ESTIMADO], calibrar na implantação) ──
-- status_operacional default = OPERANDO (migration 002).
insert into public.toledo_maquinas (id, nome, tipos_produto, largura_bobina_aceita, capacidade_m2_dia) values
  ('72000000-0000-4000-8000-000000000001', 'Perfiladeira Trapézio 25/40', '{TRAPEZIO_25,TRAPEZIO_40}', 1.20, 800),
  ('72000000-0000-4000-8000-000000000002', 'Perfiladeira Trapézio 100',   '{TRAPEZIO_100}',            1.20, 600),
  ('72000000-0000-4000-8000-000000000003', 'Linha Sanduíche/Forro',       '{SANDUICHE,FORRO}',         1.20, 500)
on conflict (id) do nothing;

-- ── CLIENTES DE EXEMPLO (fictícios — só para andar com o sistema em homolog) ──
insert into public.toledo_clientes (id, tipo, nome, cpf_cnpj, telefones, email) values
  ('73000000-0000-4000-8000-000000000001', 'PJ', 'Construtora Horizonte Ltda',  '12.345.678/0001-90', '{"34 99911-0001"}',                  'obras@horizonte.com.br'),
  ('73000000-0000-4000-8000-000000000002', 'PF', 'José Aparecido da Silva',     '123.456.789-00',     '{"34 99922-0002"}',                  null),
  ('73000000-0000-4000-8000-000000000003', 'PJ', 'Agropecuária Boa Vista',      '98.765.432/0001-10', '{"34 99933-0003","34 3662-0000"}',   'compras@boavista.agr.br')
on conflict (id) do nothing;

insert into public.toledo_enderecos
  (id, cliente_id, rotulo, logradouro, numero, bairro, cidade, uf, cep, janela_descarga, condicoes_descarga) values
  ('74000000-0000-4000-8000-000000000001', '73000000-0000-4000-8000-000000000001', 'Obra do galpão',
   'Av. dos Contornos', '1500', 'Distrito Industrial', 'Uberlândia', 'MG', '38402-000',
   'obra fecha às 17h', null),
  ('74000000-0000-4000-8000-000000000002', '73000000-0000-4000-8000-000000000002', 'Casa',
   'Rua das Palmeiras', '210', 'Centro', 'Uberaba', 'MG', '38010-000',
   null, null),
  ('74000000-0000-4000-8000-000000000003', '73000000-0000-4000-8000-000000000003', 'Fazenda Boa Vista',
   'Rod. MG-428, km 12', 's/n', 'Zona Rural', 'Sacramento', 'MG', '38190-000',
   null, 'precisa munck; estrada de terra')
on conflict (id) do nothing;
