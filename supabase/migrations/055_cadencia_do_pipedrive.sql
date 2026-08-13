-- A CADÊNCIA DO PIPEDRIVE, COPIADA PARA O TOLEDO OS.
--
-- Rodrigo, 13/08/2026: "Copia a cadencia do pipe para o sistema Toledo. Sem
-- puxar dados do antigo, apenas a sequencia de tarefas."
--
-- Os passos e os SCRIPTS foram lidos do Pipedrive da Toledo no mesmo dia, do
-- histórico de negócios que percorreram a régua inteira (Fábio Oliveira, Leri
-- Santos Jr, Danilo, Wellington Soares, Leticia Maria). O levantamento completo,
-- com os intervalos observados, está em `docs/CADENCIA-PIPEDRIVE.md`.
--
-- ⚠️ NENHUM DADO do Pipedrive vem junto: nem lead, nem negócio, nem cliente,
-- nem histórico. Só a sequência de tarefas, como pedido.
--
-- ⚠️ DIFERENÇA DE PROPÓSITO em relação ao Pipedrive: lá as tarefas da etapa
-- nascem TODAS de uma vez. Aqui nasce UMA, e a próxima só existe quando a
-- anterior é concluída (migration 046, decisão do Thiago em 07/08: "se o
-- vendedor vê seis atividades atrasadas, ele vai pro próximo dia"). Os textos
-- são os mesmos; o que muda é não empilhar.

-- ⚠️ SEM COLUNA NOVA. O intervalo da régua em looping é o próprio
-- `offset_dias` do passo: a carteira tem 7, e a próxima nasce 7 dias depois da
-- CONCLUSÃO. Uma coluna `recorrente_dias` separada seria um segundo lugar
-- dizendo a mesma coisa — e o dia em que os dois discordassem, ninguém saberia
-- qual vale.

do $$
declare
  v_cad uuid;
begin
  -- Idempotente: rodar de novo não duplica a régua.
  select id into v_cad from toledo_cadencias where nome = 'Cadência Toledo (do Pipedrive)';
  if v_cad is null then
    insert into toledo_cadencias (nome, descricao, tipo_funil, ativo, padrao)
    values (
      'Cadência Toledo (do Pipedrive)',
      'A régua que as vendedoras já usam: 3 toques em Prospectando, 2 em Conversando, 1 em looping no Orçamento, 4 em Negociação e a carteira de 7 em 7 dias. Levantada do Pipedrive em 13/08/2026.',
      'AMBOS', true, false
    )
    returning id into v_cad;
  end if;

  delete from toledo_cadencia_passos where cadencia_id = v_cad and etapa is not null;

  -- ── PROSPECTANDO — 3 toques ────────────────────────────────────────────────
  -- A escada do Pipedrive: o 1º se apresenta, o 2º só cutuca, o 3º manda
  -- figurinha. Cada tentativa é mais curta e mais leve que a anterior.
  insert into toledo_cadencia_passos (cadencia_id, etapa, ordem, offset_dias, canal, titulo, mensagem, looping) values
  (v_cad, 'PROSPECTANDO', 1, 0, 'LIGACAO', '1º toque — Ligação + WhatsApp',
   '3 tentativas pelo telefone usando a discadora, caso não consiga mande WhatsApp abaixo:

Boa tarde, [Nome]. Tudo bem?

Aqui é a [seu nome], executivo da Toledo Metais.

Qual seu nome e qual a cidade você está falando?', false),
  (v_cad, 'PROSPECTANDO', 2, 3, 'LIGACAO', '2º toque — Ligação + WhatsApp',
   '3 tentativas pelo telefone usando a discadora, caso não consiga mande WhatsApp abaixo:

[Nome]?

OU

Opa.. está por ai?', false),
  (v_cad, 'PROSPECTANDO', 3, 3, 'LIGACAO', '3º toque — Ligação + WhatsApp',
   '3 tentativas pelo telefone usando a discadora, caso não consiga mande WhatsApp abaixo:

[FIGURINHA]', false);

  -- ── CONVERSANDO / BRIEFING — 2 toques ──────────────────────────────────────
  insert into toledo_cadencia_passos (cadencia_id, etapa, ordem, offset_dias, canal, titulo, mensagem, looping) values
  (v_cad, 'BRIEFING', 1, 0, 'LIGACAO', '1º toque — Ligação + WhatsApp',
   '3 tentativas pelo telefone usando a discadora. Caso não consiga, mande uma mensagem retomando o assunto de onde você parou.', false),
  (v_cad, 'BRIEFING', 2, 2, 'LIGACAO', '2º toque — Ligação + WhatsApp',
   '3 tentativas pelo telefone usando a discadora. Caso não consiga, mande uma mensagem retomando o assunto de onde você parou.', false);

  -- ── EM ORÇAMENTO — 1 passo, em looping ─────────────────────────────────────
  -- 🔴 A regra mais forte da cadência inteira, e a única em maiúsculas junto com
  -- a do 1º de Negociação. O orçamento não sai sem retorno marcado — é o que
  -- impede a proposta de virar silêncio. Em looping porque a etapa acumula: a
  -- tarefa se renova até o lead sair dela.
  insert into toledo_cadencia_passos (cadencia_id, etapa, ordem, offset_dias, canal, titulo, mensagem, looping) values
  (v_cad, 'ORCAMENTO', 1, 1, 'ORCAMENTO', 'Montar o orçamento e COMBINAR A DATA DE RETORNO',
   'Finalizar montagem do orçamento, COMBINAR A DATA DE RETORNO ANTES DE enviar a proposta.

Agendar ligação com o cliente para o próximo dia ou final da tarde.

NÃO ENVIAR PROPOSTA SEM ANTES AGENDAR DATA DE RETORNO.

Boa tarde, [nome]. Só pra finalizar o meu processo corretamente, qual melhor horário para eu te ligar, tirar dúvidas e explicar detalhes da proposta?', true);

  -- ── NEGOCIAÇÃO — 4 toques ──────────────────────────────────────────────────
  -- O 1º não tem data fixa: é reagendado para o dia que o cliente combinou lá no
  -- orçamento. No histórico do Pipedrive ele às vezes aparece DEPOIS do 2º e do
  -- 3º — não é bagunça, é a régua funcionando.
  insert into toledo_cadencia_passos (cadencia_id, etapa, ordem, offset_dias, canal, titulo, mensagem, looping) values
  (v_cad, 'NEGOCIACAO', 1, 0, 'LIGACAO', '1º toque — na DATA COMBINADA com o cliente',
   'ALTERE A DATA DESTA TAREFA PARA A DATA COMBINADA COM O CLIENTE!

3 tentativas pelo telefone usando a discadora, caso não consiga mande uma mensagem:

Bom dia, [nome]. Tudo certo?

[Cobrar o que foi combinado com o cliente]', false),
  (v_cad, 'NEGOCIACAO', 2, 1, 'LIGACAO', '2º toque — Ligação + WhatsApp',
   '3 tentativas pelo telefone usando a discadora, caso não consiga mande uma mensagem:

[Nome do cliente]?', false),
  (v_cad, 'NEGOCIACAO', 3, 2, 'LIGACAO', '3º toque — Ligação + WhatsApp',
   '3 tentativas pelo telefone usando a discadora, caso não consiga mande uma mensagem:

Boa tarde, [nome]. Me ajuda aqui...

Em algum momento eu errei com você?', false),
  (v_cad, 'NEGOCIACAO', 4, 3, 'LIGACAO', '4º toque — pedir a data de retorno',
   '3 tentativas pelo telefone usando a discadora, caso não consiga mande uma mensagem:

Bom dia, [nome]. Tudo certo?

Até para eu não ser inconveniente nos meus acompanhamentos, você poderia me informar uma data em que possa me dar um retorno sobre nossa negociação?', false);

  -- ── CARTEIRA — 7 em 7 dias, para sempre ────────────────────────────────────
  -- A atividade MAIS usada do Pipedrive: 372 ocorrências contra 62 do 1º toque
  -- de Prospectando. O cliente Leticia foi tocado em 09/07, 21/07, 29/07, 05/08
  -- e 13/08 sem falhar. É o que mantém o cliente sendo trabalhado DEPOIS da
  -- venda, e por isso dispara em VENDIDO.
  insert into toledo_cadencia_passos (cadencia_id, etapa, ordem, offset_dias, canal, titulo, mensagem, looping) values
  (v_cad, 'VENDIDO', 1, 7, 'LIGACAO', 'Clientes carteira — 7 em 7 dias',
   'Analisar a conversa com o cliente e verificar qual atitude tomar. Intercalar entre envio de imagens de marketing no WhatsApp e ligações.

O que enviar no WhatsApp:

1 - Conteúdo de marketing:
- Cards de promoções
- Vídeos de promoções

2 - Ligação (script):

Fala [nome].. Tudo certo?
Aqui é [seu nome], da Toledo Metais.

Só pra lembrar que estou por aqui em.. como estamos com o estoque?

Tem uma previsão pra mim?', true);
end $$;
