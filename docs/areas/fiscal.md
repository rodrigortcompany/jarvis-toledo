# Fiscal

> 🚧 **Fase 0.** Nada implementado. O planejamento completo está em
> [`docs/fiscal/`](../fiscal/README.md) — 16 documentos.

## O que vai ser
Da entrada do XML do fornecedor à emissão da NF-e do produto vendido, com
motor tributário parametrizável, industrialização com material de terceiros,
apuração e SPED.

## Por que ainda não começou a codar
A §32 do prompt mestre manda analisar o repositório e apresentar o diagnóstico
**antes** de alterar arquivo. Feito. E há 5 pendências bloqueantes que nenhum
código resolve:

| # | O que falta | Sem isso |
|---|---|---|
| PEND-001 | CNPJ, IE, UF, endereço, estabelecimentos | não existe emissão nem regra de ICMS |
| PEND-002 | Confirmação do regime (Lucro Real?) | PIS/COFINS e CST errados |
| PEND-003 | Certificado digital A1 | sem assinatura, sem autorização |
| PEND-004 | Série e numeração de NF-e | duplicidade de número |
| PEND-010 | NCM de cada produto e material | não se emite nota sem classificação |
| PEND-020 | CFOP e natureza por operação | o motor bloqueia em vez de inventar |

## Os quatro achados que mudam decisão

1. **Dinheiro em `number` (float64).** Serve para o sistema atual, não para
   tributário: base × redução × alíquota encadeados viram divergência entre soma
   dos itens e total do documento — rejeição na SEFAZ. O motor vai usar decimal.
2. **Imutabilidade só em código.** RLS ligada sem policy, acesso por service role:
   um `delete` chega no banco sem resistência. Documento fiscal precisa de
   proteção no próprio banco.
3. **Não existe empresa nem estabelecimento.** Série, certificado, apuração e SPED
   são por estabelecimento. Tem que nascer com `estabelecimento_id` em tudo.
4. **Zero dado fiscal.** Produto e material sem NCM; cliente sem IE nem indicador
   de contribuinte; fornecedor com tabela vazia.

## Regra de ouro
**Nada de regra fiscal inventada.** CFOP, CST, alíquota, NCM, benefício — ou vêm
de tabela oficial, ou de parametrização de quem responde fiscalmente. O motor
**bloqueia** quando não acha regra; não escolhe um default.
