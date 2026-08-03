# Índice de Documentação Oficial — Módulo Fiscal

> Toda documentação usada para decidir qualquer coisa neste módulo é registrada
> aqui, com órgão, versão e o que ela impactou.
>
> ⚠️ **Estado atual: nada consultado ainda.** A lista abaixo é o *plano de
> leitura* da Fase 1, não um registro de consulta. Cada linha só sai de
> "📋 a consultar" depois que for lida de fato, e aí ganha versão e data.
>
> **Nenhuma versão ou data foi preenchida por suposição.** Blog e fórum entram no
> máximo como apoio, nunca como fundamento.

## Como registrar

Ao usar um documento, preencha:

```
### <nome>
- Órgão: <quem publica>
- Versão: <versão exata>
- Publicação: <data>   Vigência: <data>
- Origem: <URL ou arquivo>
- Impactou: <funcionalidade>
- Decisão tomada: <o quê>
- Pendências: <o que ficou em aberto>
```

---

## NF-e (modelo 55)

| Documento | Órgão | Status | Impacta |
|---|---|---|---|
| Manual de Orientação do Contribuinte (MOC) | ENCAT / SEFAZ | 📋 a consultar | layout, campos obrigatórios, validações |
| Notas Técnicas da NF-e | ENCAT | 📋 a consultar | mudanças de layout e regras de validação |
| Schemas XSD oficiais | SEFAZ | 📋 a consultar | validação estrutural antes de assinar |
| Webservices da SEFAZ (por UF) | SEFAZ da UF | 📋 a consultar | endpoints, autorização, contingência |
| Portal Nacional da NF-e | Receita Federal | 📋 a consultar | distribuição, manifestação |

## Tabelas oficiais

| Tabela | Órgão | Status | Impacta |
|---|---|---|---|
| CFOP | CONFAZ | 📋 a consultar | natureza de operação |
| CST ICMS / IPI / PIS / COFINS | RFB / CONFAZ | 📋 a consultar | motor tributário |
| CSOSN | CONFAZ | 📋 a consultar | só se houver Simples (ver PEND-002) |
| NCM | RFB / Mercosul | 📋 a consultar | classificação de produto |
| TIPI | RFB | 📋 a consultar | alíquota de IPI |
| CEST | CONFAZ | 📋 a consultar | ICMS-ST |
| Municípios IBGE | IBGE | 📋 a consultar | endereço fiscal |

## Obrigações acessórias

| Documento | Órgão | Status | Impacta |
|---|---|---|---|
| Guia Prático EFD ICMS/IPI | RFB | 📋 a consultar | SPED Fiscal |
| Guia Prático EFD-Contribuições | RFB | 📋 a consultar | PIS/COFINS |
| EFD-Reinf | RFB | 📋 a consultar | retenções |
| DCTFWeb / MIT | RFB | 📋 a consultar | confissão de débito |
| ECD / ECF | RFB | 📋 a consultar | contábil e fiscal |
| CIAP | CONFAZ | 📋 a consultar | crédito de ativo |

## Reforma tributária

| Documento | Órgão | Status | Impacta |
|---|---|---|---|
| Legislação IBS / CBS | RFB / Comitê Gestor | 📋 a consultar | coexistência (PEND-040) |
| Imposto Seletivo | RFB | 📋 a consultar | incidência |
| Notas técnicas de adequação da NF-e | ENCAT | 📋 a consultar | campos novos no layout |

## Legislação estadual

⛔ **Não pode ser listada ainda** — depende da UF da empresa (PEND-001).

## Bibliotecas

| Biblioteca | Uso previsto | Status |
|---|---|---|
| decimal.js ou big.js | aritmética decimal do motor | 📋 avaliar |
| assinatura XML (XMLDSig) | assinar NF-e | 📋 avaliar |
| validador XSD | validação estrutural | 📋 avaliar |
