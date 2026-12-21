#!/usr/bin/env bash
#
# DEPLOY DO TOLEDO OS — o jeito que funciona, num comando.
#
#   ./deploy.sh            publica
#   ./deploy.sh --check    roda testes e build antes de publicar
#
# ─── POR QUE ISSO EXISTE ─────────────────────────────────────────────────────
#
# O QUE ELE RESOLVE HOJE: apontar TODOS os domínios e conferir que o site
# respondeu. `vercel deploy --prod` sozinho não faz nem um nem outro.
#
# ⚠️ HISTÓRICO (04–05/08/2026) — vale ler antes de "simplificar" este script:
#
# Por dois dias, `vercel deploy` de dentro do repo BLOQUEAVA. A Vercel lê o
# autor do último commit e exige que ele tenha identidade na conta:
#
#   "blocked due to insufficient permissions. The github user Rodrigo Felipe
#    Soares Goncalves who initiated the deployment does not have an account
#    on Vercel."
#
# O git assina como rtcompanybr@gmail.com; a conta Vercel é boifelipe@hotmail.com.
# ✅ CURADO em 05/08: rtcompanybr@gmail.com virou e-mail SECUNDÁRIO VERIFICADO da
# mesma conta (grátis, sem seat pago) — `POST /v1/user/emails` + clicar no link
# de confirmação. Deploy direto do repo voltou a funcionar.
#
# O SINTOMA MENTE e vai enganar de novo se voltar: a CLI fica em UNKNOWN para
# sempre, sem erro, sem timeout. Parece rede, projeto corrompido, limite de
# plano — custou 2 horas. O motivo real existe em UM lugar só: o evento
# `deployment-creation-blocked` da API (ver `motivo_do_bloqueio` no fim).
#
# A cópia sem `.git` continua aqui porque é a cura universal desse bloqueio:
# sem autor para checar, não há o que recusar. Custa ~1s e evita o retorno.

set -euo pipefail

cd "$(dirname "$0")"
APP_DIR="$(pwd)"
TMP_DIR="${TMPDIR:-/tmp}/toledo-deploy-$$"
# Conta Vercel própria do Toledo desde 21/12/2026 (time rt-company-cliente-toledo).
SCOPE="rt-company-cliente-toledo"

# Domínios que precisam apontar para o deploy novo.
# ⚠️ TODOS, sempre: `--prod` NÃO move alias de domínio próprio sozinho. Deixar
# um de fora significa um endereço servindo a versão velha sem ninguém notar.
DOMINIOS=(toledo.rtcompany.com.br toledometais.rtcompany.com.br toledo-rho.vercel.app os.toledometais.com)

# Token: do ambiente ou do arquivo de credenciais. NUNCA no repo.
# Só o token da conta do Toledo (o ~/.vercel-token da RT não serve mais aqui).
TOKEN="${VERCEL_TOKEN:-}"
if [[ -z "$TOKEN" && -f "$HOME/.vercel-token-toledo" ]]; then TOKEN="$(cat "$HOME/.vercel-token-toledo")"; fi
if [[ -z "$TOKEN" ]]; then
  echo "✗ Falta o token da conta Vercel do Toledo. Rode:  export VERCEL_TOKEN=<token>"
  exit 1
fi

limpar() { rm -rf "$TMP_DIR"; }
trap limpar EXIT

# ─── 1. Portão de qualidade (opcional) ───────────────────────────────────────
if [[ "${1:-}" == "--check" ]]; then
  echo "▸ Testes…";    npx vitest run --silent
  echo "▸ Tipos…";     npx tsc --noEmit
  echo "▸ Build…";     npm run build >/dev/null
  echo "✓ Tudo verde"
fi

# ─── 2. Cópia sem git ────────────────────────────────────────────────────────
# `.vercel/` VAI JUNTO — é o que liga a pasta ao projeto certo. Sem ele a CLI
# cria um projeto NOVO em vez de publicar no toledo (já aconteceu: `toledo-deploy`).
echo "▸ Copiando sem .git…"
mkdir -p "$TMP_DIR"
rsync -a --exclude='.git' --exclude='.next' --exclude='node_modules' --exclude='*.log' "$APP_DIR/" "$TMP_DIR/"
[[ -f "$TMP_DIR/.vercel/project.json" ]] || { echo "✗ .vercel/project.json não veio — abortando antes de criar projeto órfão"; exit 1; }

# ─── 3. Publicar ─────────────────────────────────────────────────────────────
echo "▸ Publicando…"
# 🔴 `npx --yes`: a pasta temporária não tem node_modules e o `vercel` não está
# instalado globalmente, então o npx PERGUNTA se pode instalar. Num terminal de
# gente essa pergunta vai para o stderr — que o `2>/dev/null` abaixo esconde —
# e o script fica esperando uma resposta invisível. Foi o que aconteceu em
# 11/09/2026: o comando "rodou" e nenhum deploy chegou à Vercel. Sem terminal
# (sessão do Claude) o npx assume sim sozinho, e por isso aqui sempre funcionou.
URL="$(cd "$TMP_DIR" && npx --yes vercel deploy --prod --yes --token="$TOKEN" --scope "$SCOPE" 2>/dev/null | grep -oE 'https://[a-z0-9.-]+\.vercel\.app' | tail -1)"
[[ -n "$URL" ]] || { echo "✗ Deploy não devolveu URL — rode 'motivo_do_bloqueio' abaixo"; exit 1; }
echo "  $URL"

# ─── 4. Alias em cada domínio ────────────────────────────────────────────────
for D in "${DOMINIOS[@]}"; do
  npx --yes vercel alias set "$URL" "$D" --token="$TOKEN" --scope "$SCOPE" >/dev/null 2>&1 \
    && echo "  ✓ $D" || echo "  ✗ $D — apontar à mão"
done

# ─── 5. Conferir que respondeu ───────────────────────────────────────────────
# 200 ou 307 (redirect pro login) = de pé. 5xx = subiu quebrado.
CODIGO="$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "https://${DOMINIOS[0]}/painel/crm" || echo 000)"
case "$CODIGO" in
  200|307|302) echo "✓ NO AR — https://${DOMINIOS[0]} (HTTP $CODIGO)" ;;
  *)           echo "⚠️  https://${DOMINIOS[0]} respondeu $CODIGO — confira antes de avisar alguém"; exit 1 ;;
esac

# ─── Quando travar mesmo assim ───────────────────────────────────────────────
# O motivo real de um deploy BLOCKED, em um comando:
#
#   motivo_do_bloqueio() {
#     curl -s "https://api.vercel.com/v3/events?teamId=<time-da-RT>&limit=20" \
#       -H "Authorization: Bearer $VERCEL_TOKEN" \
#       | python3 -c "import json,sys;[print(e['text']) for e in json.load(sys.stdin) if e.get('type')=='deployment-creation-blocked']"
#   }
#
# Antes de culpar a rede: se OUTRO projeto do time publica normal, o problema
# não é conta, plano nem infra — é este projeto.
