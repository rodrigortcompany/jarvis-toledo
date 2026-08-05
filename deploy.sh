#!/usr/bin/env bash
#
# DEPLOY DO TOLEDO OS — o jeito que funciona, num comando.
#
#   ./deploy.sh            publica
#   ./deploy.sh --check    roda testes e build antes de publicar
#
# ─── POR QUE ISSO EXISTE ─────────────────────────────────────────────────────
#
# `vercel deploy` de dentro do repo BLOQUEIA. A Vercel lê o autor do último
# commit e exige que ele tenha conta no time:
#
#   "blocked due to insufficient permissions. The github user Rodrigo Felipe
#    Soares Goncalves who initiated the deployment does not have an account
#    on Vercel."
#
# O git assina como rtcompanybr@gmail.com; a conta Vercel é boifelipe@hotmail.com.
# Enquanto os dois não se encontrarem, todo deploy direto do repo trava.
#
# ⚠️ O SINTOMA MENTE: a CLI fica em UNKNOWN para sempre, sem erro, sem timeout.
# Parece rede ruim, projeto corrompido, limite de plano. Em 04/08/2026 custou
# 2 horas. O motivo só existe em UM lugar — o evento `deployment-creation-blocked`
# da API (ver `motivo_do_bloqueio` no fim deste arquivo).
#
# A CURA: deployar de uma cópia SEM `.git`. Sem autor para checar, sem bloqueio.
# É o que este script faz. Ready em ~60s.

set -euo pipefail

cd "$(dirname "$0")"
APP_DIR="$(pwd)"
TMP_DIR="${TMPDIR:-/tmp}/toledo-deploy-$$"
SCOPE="rt-companys-projects"

# Domínios que precisam apontar para o deploy novo.
# ⚠️ TODOS, sempre: `--prod` NÃO move alias de domínio próprio sozinho. Deixar
# um de fora significa um endereço servindo a versão velha sem ninguém notar.
DOMINIOS=(toledo.rtcompany.com.br toledometais.rtcompany.com.br toledo-rho.vercel.app)

# Token: do ambiente ou do arquivo de credenciais. NUNCA no repo.
TOKEN="${VERCEL_TOKEN:-}"
if [[ -z "$TOKEN" && -f "$HOME/.vercel-token" ]]; then TOKEN="$(cat "$HOME/.vercel-token")"; fi
if [[ -z "$TOKEN" ]]; then
  echo "✗ Falta o token. Rode:  export VERCEL_TOKEN=<token>   (ou salve em ~/.vercel-token)"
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
URL="$(cd "$TMP_DIR" && npx vercel deploy --prod --yes --token="$TOKEN" --scope "$SCOPE" 2>/dev/null | grep -oE 'https://[a-z0-9.-]+\.vercel\.app' | tail -1)"
[[ -n "$URL" ]] || { echo "✗ Deploy não devolveu URL — rode 'motivo_do_bloqueio' abaixo"; exit 1; }
echo "  $URL"

# ─── 4. Alias em cada domínio ────────────────────────────────────────────────
for D in "${DOMINIOS[@]}"; do
  npx vercel alias set "$URL" "$D" --token="$TOKEN" --scope "$SCOPE" >/dev/null 2>&1 \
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
#     curl -s "https://api.vercel.com/v3/events?teamId=team_a3PcS1ibvVc1HkIhwNLuZtST&limit=20" \
#       -H "Authorization: Bearer $VERCEL_TOKEN" \
#       | python3 -c "import json,sys;[print(e['text']) for e in json.load(sys.stdin) if e.get('type')=='deployment-creation-blocked']"
#   }
#
# Antes de culpar a rede: se OUTRO projeto do time publica normal, o problema
# não é conta, plano nem infra — é este projeto.
