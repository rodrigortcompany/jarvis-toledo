# CLAUDE.md · Toledo OS

Este arquivo diz ao Claude Code como trabalhar neste repositório. Vale para qualquer
pessoa que desenvolva o Toledo OS (equipe RT e equipe Toledo Metais).

Responda sempre em português do Brasil, com palavras simples. Quem pede pode não ser
programador: explique o que vai fazer antes de fazer e o que mudou depois.

## O que é o sistema

Toledo OS é o sistema da Toledo Metais: `COMERCIAL (CRM) → PCP (PRODUÇÃO) → LOGÍSTICA (ENTREGAS)`,
com orçamento, pedido, ordem de produção, estoque de bobinas, romaneio, RH/ponto, Painel de TV,
roleta do WhatsApp e o assistente Luís.

| O quê | Onde |
|---|---|
| Plano mestre (fonte da verdade do negócio) | `docs/PLANO.md` e `docs/PLANO_ADENDO_01.md` |
| Regras de código (obrigatório) | `docs/CONVENTIONS.md` |
| Decisões já tomadas | `DECISOES.md` |
| Ideias fora do plano | `IDEIAS_FUTURAS.md` |
| Visual (cores, fonte, componentes) | `DESIGN.md` |
| Preço com e sem nota | `docs/PRECO_COM_E_SEM_NOTA.md` |
| Regra de negócio pura e testada | `src/domain/*.ts` (+ `*.test.ts` ao lado) |
| Acesso ao banco | `src/lib/data.ts` (`db()`, `exigirPapel()`, `auditar()`) |
| Banco (SQL versionado) | `supabase/migrations/NNN_nome.sql` |

Stack: Next.js 15 (App Router) + React 19 + Tailwind v4 + Supabase + Vercel. Testes com vitest.

## Mapa do código (graphify)

O repositório tem um mapa do código gerado pelo graphify em `graphify-out/` (não vai para o git;
cada computador gera o seu).

- Antes de procurar arquivo na mão, pergunte ao mapa:
  `graphify query "como o pedido vira ordem de produção"`,
  `graphify explain "precificacao"`, `graphify path "orcamento" "romaneio"`.
- Se `graphify-out/graph.json` não existir, gere: `graphify update .`
- Depois de mudar código, atualize: `graphify update .` (não custa nada, não usa IA).
- Para ver o mapa desenhado: abrir `graphify-out/graph.html` no navegador.

## Comandos

```bash
npm install          # uma vez, ou quando o package-lock mudar
npm run dev          # sistema em http://localhost:3000
npm test             # testes de regra de negócio e de tela (rodar antes de todo commit)
npx tsc --noEmit     # confere os tipos
npm run build        # confere se o sistema monta como na Vercel
```

⚠️ `npm run qa` cria e apaga pedidos REAIS no banco configurado no `.env.local`. Só rode com o
banco de TESTE. Nunca com o de produção.

## Regras que não se quebram

1. **Siga `docs/CONVENTIONS.md`.** Toda server action começa com `await exigirPapel(...)`, toda
   mudança de dado chama `auditar()`, toda troca de status passa por `src/domain/status.ts`.
   (A regra 7 de lá, "não rodar build/dev", era para vários agentes em paralelo. Trabalhando
   sozinho, pode e deve rodar `npm run dev` para testar.)
2. **Tudo acontece na base FRIA. A QUENTE ninguém toca daqui.** Trabalhe sempre no ramo
   `fria`. Nunca faça commit nem push na `main` (é o sistema no ar, a QUENTE). Detalhes na
   skill `fria-e-quente`.
3. **Terminou algo com tela? Abra no navegador e use antes de dizer que acabou.** Clicar,
   digitar, salvar. Build passando não prova que a tela funciona. Console sem erro.
4. **Filtro tem que mudar o número.** Em tela com filtro (data, vendedora, cliente), troque o
   filtro para um valor bem diferente e confira que cada card, gráfico e tabela mudou.
5. **Número sem fonte não entra.** Nunca inventar preço, margem, receita de produto ou dado da
   Toledo. Se não sabe, a tela mostra "a confirmar" e você pergunta.
6. **Banco:** nunca editar migration já aplicada; criar a próxima com o número seguinte.
   Tabela nova nasce com RLS ligada. Função (RPC) ou view nova termina com
   `revoke execute on function ... from public, anon;` (só `revoke from anon` NÃO fecha, porque
   o Postgres dá permissão a `public` por padrão). Migration em produção só depois de revisada.
7. **A chave `SUPABASE_SERVICE_ROLE_KEY` só existe no servidor.** Nunca em arquivo com
   `'use client'`, nunca com prefixo `NEXT_PUBLIC_`, nunca colada no chat, nunca no git.
   O `.env.local` está no `.gitignore` e tem de continuar lá.
8. **Não adicionar biblioteca nova** (`package.json`) sem combinar com a equipe RT.
9. **Datas sempre em `America/Sao_Paulo` via `fmtData`.** Nunca `setDate(0)` nem conta manual de dia.
10. **Bug: causa antes de conserto.** Leia o código e os dados, ache UMA causa com evidência,
    só então corrija. Duas tentativas falharam? Pare e pergunte (skill `depuracao-sistematica`).
11. **Pronto só com prova.** Antes de dizer "funcionou", rode o teste, o build ou abra a tela e
    mostre o resultado (skill `verificacao-antes-de-concluir`).

## Fluxo do dia a dia

Quem pede (o Kaique) só fala o que quer. O Claude cuida do resto, sem pedir comando:

1. Ao começar: `git switch fria && git pull` (pegar a versão mais nova da FRIA).
2. Fazer a mudança, testar (`npm test`, abrir a tela em `npm run dev`).
3. Mostrar o resultado e perguntar: "posso mandar para o link de teste?"
4. Com o sim: `git add <arquivos>` (nunca `git add -A` às cegas), `git commit -m "fix: ..."`
   e `git push origin fria`. Em 2 a 3 minutos a mudança aparece sozinha em
   **https://toledo-fria.vercel.app** (base FRIA, dados de teste).
5. Mudou o banco? A migration vai SÓ para o banco FRIA (projeto Supabase `toledo-fria`).
6. Quando ele disser "aprovei", seguir a skill `fria-e-quente` (registrar a aprovação e avisar
   a RT). Quem sobe para a QUENTE é a equipe RT.

Commits no padrão: `feat:` novidade, `fix:` correção, `docs:` documentação, `chore:` manutenção.
Não fale de git, ramo ou commit com quem pede, a não ser que ele pergunte.

## Skills disponíveis neste repositório (`.claude/skills/`)

- `fria-e-quente`: onde testar, como pedir aprovação e como a mudança sobe para o sistema no ar
- `brainstorming`: entender o pedido antes de construir algo novo
- `writing-plans` e `executing-plans`: planejar e executar mudança grande em etapas
- `test-driven-development`: escrever o teste primeiro
- `systematic-debugging` e `depuracao-sistematica`: achar a causa de um bug
- `verification-before-completion` e `verificacao-antes-de-concluir`: provar antes de concluir
- `requesting-code-review`, `receiving-code-review`, `finishing-a-development-branch`
- `using-git-worktrees`, `subagent-driven-development`, `dispatching-parallel-agents`

Mexeu em tela? Use também o **impeccable** (instalado por máquina com
`npx impeccable install --providers=claude --scope=project`): `/impeccable polish <tela>` antes de
dizer que acabou. O visual do Toledo está em `DESIGN.md` (verde `#23803e`, grafite, dourado,
fonte Archivo) e não muda sem combinar.

As skills do pacote Superpowers são de obra/superpowers (licença MIT, ver `.claude/skills/SUPERPOWERS-LICENSE`).
