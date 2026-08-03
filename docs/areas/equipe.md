# Equipe e Permissões

## No sistema
`/painel/equipe` · `/painel/equipe/cargos` · `/painel/log`
**Domínio:** `permissoes.ts` · `auditoria.ts` · `luis-permissoes.ts`

## Como a autorização funciona
Duas camadas, com precedência:

```
admin  >  telas do USUÁRIO  >  telas do CARGO  >  padrão do PAPEL
```

**Papéis:** admin · pcp · financeiro · vendedor · producao · logistica · motorista

**Cargos** são templates de telas. `null` ≠ `[]`: `null` significa "não
configurado" (cai no próximo nível); `[]` significa "configurado para não ver
nada".

`exigirTelaDaRota` resolve a tela pela rota — **só em GET**. Server action é POST
e pode ser disparada de qualquer rota; autorizar pela rota de origem seria deixar
o atacante escolher o próprio portão.

**Orçamentos e Pedidos autorizam um ao outro** — são a mesma tabela vista de dois
lados. Sem isso, o cargo montado só com "Orçamentos" dava lista funcionando e
/sem-acesso ao clicar em qualquer linha.

## Log
`/painel/log` registra tudo, com filtro por área, pessoa, período e busca.
A área é derivada da ação **e da entidade** — metade das ações é verbo solto
(`criar`, `baixar`) e sozinha não diz de que assunto é.

## Aberto
- Nenhuma vendedora tem alçada de desconto cadastrada
- Contas de teste (`@toledo.test`) ainda ativas em produção
