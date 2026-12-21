---
name: fria-e-quente
description: Use em TODA mudança no Toledo OS. Explica as duas bases (FRIA = teste, QUENTE = sistema no ar), onde a mudança é testada, como mandar para o link de teste e o que fazer quando o Kaique disser "aprovei" para a mudança subir.
---

# Base FRIA e base QUENTE

O Toledo OS tem duas versões, cada uma com o seu banco de dados:

| | FRIA (teste) | QUENTE (no ar) |
|---|---|---|
| Para quê | testar tudo antes | o sistema que a fábrica usa |
| Link | https://toledo-fria.vercel.app | https://toledo.rtcompany.com.br |
| Banco | Supabase `toledo-fria` (dados de teste) | Supabase `toledo-quente`, banco próprio do Toledo (só a equipe RT mexe) |
| Ramo do código | `fria` | `main` |
| Quem publica | sobe sozinho a cada envio para `fria` | equipe RT, depois da aprovação |

## A lei

```
TODA MUDANÇA NASCE NA FRIA. NADA VAI PARA A QUENTE SEM "APROVEI" DO KAIQUE.
```

## Fazendo uma mudança

1. `git switch fria && git pull`.
2. Fazer a mudança. Testar com `npm test` e abrindo a tela em `npm run dev`.
3. Deixar `npm run dev` rodando e mostrar em http://localhost:3000 (usa a base FRIA). É ali
   que ele olha e aprova. Explicar o resultado em palavras simples.
4. Gostou: `git add <arquivos>`, `git commit -m "..."`, `git push origin fria` (guarda a
   mudança). O link https://toledo-fria.vercel.app NÃO atualiza sozinho: quem atualiza é a RT.
6. Mudança no banco: criar a migration nova em `supabase/migrations/NNN_nome.sql` e aplicar
   com `node scripts/fria-migration.mjs supabase/migrations/NNN_nome.sql`. O script só aceita
   a base FRIA e recusa qualquer outra. Não existe outro caminho para o banco a partir daqui.

Nunca: commit ou push na `main`, apontar o `.env.local` para outro banco, apagar dados da FRIA
sem perguntar.

## Quando ele disser "aprovei"

1. Confirmar O QUE foi aprovado (repita em uma frase e espere o sim).
2. Acrescentar uma linha em `docs/APROVACOES.md`:
   `- AAAA-MM-DD HH:MM · <o que foi aprovado> · commits <hash curto> · migrations <lista ou "nenhuma">`
3. `git add docs/APROVACOES.md && git commit -m "docs: aprovado <resumo>" && git push origin fria`
4. Responder: "Registrado. Avise a RT que tem mudança aprovada para subir. Antes de subir, a RT
   faz uma checagem de segurança na mudança; se aparecer algo, ela volta com o que ajustar."
   (O Kaique não precisa fazer mais nada.)

## Para a equipe RT (subir para a QUENTE)

0. Antes de tudo, o portão de segurança do JarvisOS (fica fora deste repositório de propósito).
   Nada da `fria` é instalado, testado ou publicado antes dele dar PASSA.
1. Ler `docs/APROVACOES.md`, linhas ainda sem "SUBIU".
2. Revisar o diff `main..fria` e as migrations novas.
3. Aplicar as migrations no banco de produção, levar `fria` para `main` e publicar
   (`./deploy.sh`). Conferir no domínio real.
4. Marcar a linha com `· SUBIU AAAA-MM-DD`.
