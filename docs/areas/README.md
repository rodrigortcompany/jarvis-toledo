# Áreas da Toledo — mapa do sistema

Um documento por área. Cada um responde: **o que a área faz, onde isso vive no
sistema, quais regras não podem ser quebradas, e o que ainda está aberto.**

Existe para que nada se perca entre uma conversa e outra.

| Área | Documento | Estado |
|---|---|---|
| Comercial | [comercial.md](./comercial.md) | ✅ no ar |
| Produção / PCP | [producao.md](./producao.md) | ✅ no ar |
| Estoque | [estoque.md](./estoque.md) | ✅ no ar |
| Logística | [logistica.md](./logistica.md) | ✅ no ar |
| Financeiro | [financeiro.md](./financeiro.md) | ✅ no ar |
| Fiscal | [fiscal.md](./fiscal.md) | 🚧 Fase 0 |
| Equipe e permissões | [equipe.md](./equipe.md) | ✅ no ar |
| Luizinho (IA) | [luizinho.md](./luizinho.md) | ✅ no ar |
| Cadastros e preços | [cadastros.md](./cadastros.md) | ✅ no ar |
| Pendências gerais | [pendencias.md](./pendencias.md) | 🔴 aberto |

## As regras que valem no sistema inteiro

1. **Telha se vende por METRO LINEAR.** A largura não entra em nenhuma conta de
   dinheiro — é a mesma matéria-prima para qualquer perfil.
2. **Folha de produção e romaneio NUNCA mostram preço.** Chão de fábrica e
   motorista não veem valor.
3. **Orçamento vira PEDIDO só quando o financeiro libera.** Antes disso não é
   receita, não é a receber, não entra na fila do PCP e não sobe no caminhão.
4. **Regra de negócio mora em `src/domain/`, pura e testada.** Tela não calcula.
5. **Fórmula de dinheiro existe em um lugar só.** Duplicar é como o preview
   passou a mentir o preço.
6. **Nada é apagado.** Log de auditoria registra quem fez o quê.
