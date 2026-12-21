# Toledo OS: instalador do computador de desenvolvimento (Windows 10/11)
#
# Como rodar (PowerShell normal, NAO precisa ser administrador):
#   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned -Force
#   cd <pasta do kit>      (a pasta onde estao este arquivo e o env.local)
#   .\instalar-windows.ps1
#
# Pode rodar de novo quantas vezes quiser: o que ja esta instalado e pulado.
# Leva de 20 a 40 minutos, quase tudo esperando download.

$ErrorActionPreference = 'Continue'
$Kit   = $PSScriptRoot
$Pasta = 'C:\dev\toledo'
$Repo  = 'https://github.com/rodrigortcompany/jarvis-toledo.git'
$RefFria = 'lngvvbhzzsjoxxmsskvd'   # projeto Supabase da base FRIA (teste)

function Passo($n, $t) { Write-Host ""; Write-Host "[$n/12] $t" -ForegroundColor Green }
function Aviso($t)     { Write-Host "  ! $t" -ForegroundColor Yellow }
function Ok($t)        { Write-Host "  ok $t" -ForegroundColor DarkGreen }
function Recarregar-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' +
              [Environment]::GetEnvironmentVariable('Path','User') + ';' +
              "$env:USERPROFILE\.local\bin"
}
function Tem($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

# 1. winget -------------------------------------------------------------------
Passo 1 'Conferindo o instalador do Windows (winget)'
if (-not (Tem 'winget')) {
  Aviso 'winget nao encontrado. Abra a Microsoft Store, instale "Instalador de Aplicativo" e rode de novo.'
  exit 1
}
Ok 'winget presente'

# 2. Programas ----------------------------------------------------------------
Passo 2 'Instalando programas (Git, Node, VS Code, uv, Chrome, GitHub CLI)'
$programas = 'Git.Git','OpenJS.NodeJS.LTS','Microsoft.VisualStudioCode','astral-sh.uv','Google.Chrome','GitHub.cli'
foreach ($id in $programas) {
  $lista = winget list -e --id $id --accept-source-agreements 2>$null | Out-String
  if ($lista -match [regex]::Escape($id)) { Ok "$id ja instalado"; continue }
  Write-Host "  instalando $id ..."
  winget install -e --id $id --silent --accept-package-agreements --accept-source-agreements | Out-Null
  Ok $id
}
Recarregar-Path

# 3. Claude Code --------------------------------------------------------------
Passo 3 'Instalando o Claude Code'
if (Tem 'claude') { Ok 'Claude Code ja instalado' }
else { Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression; Recarregar-Path; Ok 'Claude Code instalado' }

# 4. Nome no git --------------------------------------------------------------
Passo 4 'Configurando nome e e-mail (aparecem no historico das mudancas)'
if (-not (git config --global user.name)) {
  $nome  = Read-Host '  Nome completo'
  $email = Read-Host '  E-mail'
  git config --global user.name  $nome
  git config --global user.email $email
}
git config --global init.defaultBranch main
git config --global core.autocrlf true
Ok ("git como " + (git config --global user.name))

# 5. Login no GitHub (para baixar o codigo) -----------------------------------
Passo 5 'Login para baixar o codigo (abre o navegador)'
gh auth status 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host '  Vai aparecer um codigo de 8 letras. Copie, aperte Enter e cole no navegador.'
  gh auth login --hostname github.com --git-protocol https --web
}
gh auth setup-git
Ok 'login feito'

# 6. Codigo -------------------------------------------------------------------
Passo 6 "Baixando o codigo em $Pasta"
if (-not (Test-Path "$Pasta\.git")) {
  New-Item -ItemType Directory -Force -Path (Split-Path $Pasta) | Out-Null
  git clone $Repo $Pasta
}
Set-Location $Pasta
git fetch origin
git switch fria 2>$null; if ($LASTEXITCODE -ne 0) { git switch -c fria --track origin/fria }
git pull --ff-only
Ok 'codigo na versao FRIA'

# Trava: nunca enviar para a main (sistema no ar) a partir deste computador
$hook = @'
#!/bin/sh
while read local_ref local_sha remote_ref remote_sha; do
  case "$remote_ref" in
    refs/heads/main) echo "BLOQUEADO: a main e o sistema no ar. Envie para a fria." >&2; exit 1;;
  esac
done
exit 0
'@
Set-Content -Path "$Pasta\.git\hooks\pre-push" -Value $hook -NoNewline -Encoding ascii
Ok 'trava da main instalada'

# 7. Chaves da base FRIA ------------------------------------------------------
Passo 7 'Chaves da base FRIA (.env.local)'
if (Test-Path "$Kit\env.local") { Copy-Item "$Kit\env.local" "$Pasta\.env.local" -Force }
if (-not (Test-Path "$Pasta\.env.local")) {
  Aviso 'env.local nao veio no kit. Peca para a RT e coloque em C:\dev\toledo\.env.local'
} elseif ((Get-Content "$Pasta\.env.local" -Raw) -notmatch $RefFria) {
  Aviso 'ATENCAO: o .env.local NAO aponta para a base FRIA. Nao use assim, chame a RT.'
} else { Ok '.env.local aponta para a base FRIA' }

# 8. Dependencias -------------------------------------------------------------
Passo 8 'Instalando as dependencias do sistema (npm ci)'
npm ci --no-audit --no-fund
Ok 'dependencias instaladas'

# 9. Extensoes do VS Code -----------------------------------------------------
Passo 9 'Extensoes do VS Code'
$ext = (Get-Content "$Pasta\.vscode\extensions.json" -Raw | ConvertFrom-Json).recommendations
foreach ($e in $ext) { code --install-extension $e --force | Out-Null; Ok $e }

# 10. Mapa do codigo (graphify) -----------------------------------------------
Passo 10 'Mapa do codigo (graphify)'
if (-not (Tem 'graphify')) { uv tool install graphifyy; uv tool update-shell; Recarregar-Path; $env:Path += ";$env:USERPROFILE\.local\bin" }
graphify install --platform windows
graphify update .
Ok 'mapa gerado em graphify-out\'

# 11. Ferramentas do Claude ---------------------------------------------------
Passo 11 'Ferramentas do Claude (navegador, documentacao, banco FRIA, design)'
$mcps = (claude mcp list 2>$null | Out-String)
if ($mcps -notmatch 'chrome-devtools') { claude mcp add chrome-devtools -s user -- cmd /c npx -y chrome-devtools-mcp@latest }
if ($mcps -notmatch 'context7')        { claude mcp add --transport http context7 -s user https://mcp.context7.com/mcp }
if ($mcps -notmatch 'supabase')        { claude mcp add --transport http supabase -s user "https://mcp.supabase.com/mcp?project_ref=$RefFria" }
npx -y impeccable install --providers=claude --scope=project
Ok 'ferramentas configuradas'

# 12. Teste final -------------------------------------------------------------
Passo 12 'Teste final'
npm test
if ($LASTEXITCODE -eq 0) { Ok 'testes passaram' } else { Aviso 'algum teste falhou: mostre esta tela para a RT' }

Write-Host ""
Write-Host "PRONTO." -ForegroundColor Green
Write-Host "Falta so: abrir o VS Code em C:\dev\toledo, abrir o Claude (icone laranja) e fazer o login."
Write-Host "Link de teste: https://toledo-fria.vercel.app"
