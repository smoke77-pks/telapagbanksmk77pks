# ============================================================
#  Executor do QR-Bridge - PagBank - VERSAO 2
#  1) Abre o Chrome em modo debug ja no login do PagBank
#  2) Pede o SID (criado no /admin) - cola o SID ou o link
#  3) Espera voce logar e so entao sobe o bridge
#
#  Uso:  .\iniciar-bridge.ps1
#  Ou:   .\iniciar-bridge.ps1 -SID abc1234567 -AdminKey sua-chave
# ============================================================
param(
    [string]$SID = '',
    [string]$AdminKey = '',
    [string]$BaseUrl = 'https://acesso.pagbankbr.com.br',
    [string]$PagBankUrl = 'https://acesso.pagbank.com.br',
    [string]$Chrome = '',
    [int]$Porta = 9222,
    [switch]$SomenteTeste
)

$ErrorActionPreference = 'Stop'
$PerfilChrome = Join-Path $env:TEMP 'pagbank-oficial'
$BaseUrl = $BaseUrl.TrimEnd('/')

Write-Host '===============================================' -ForegroundColor Cyan
Write-Host ' EXECUTOR QR-BRIDGE v2 - carregou a versao nova' -ForegroundColor Cyan
Write-Host '===============================================' -ForegroundColor Cyan

function Dizer($txt) {
    Write-Host ''
    Write-Host ('==> ' + $txt) -ForegroundColor Cyan
}

# ---------- 1) Encontra o Chrome ----------
if (-not $Chrome) {
    foreach ($c in @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    )) {
        if (Test-Path $c) { $Chrome = $c; break }
    }
}
if (-not $Chrome -or -not (Test-Path $Chrome)) {
    Write-Host 'Chrome nao encontrado. Instale o Google Chrome e rode de novo.' -ForegroundColor Red
    exit 1
}

# ---------- 2) Checa node / npm ----------
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host 'Node.js nao encontrado no PATH. Instale o Node 18+ (nodejs.org) e rode de novo.' -ForegroundColor Red
    exit 1
}

function Testa-CDP {
    try {
        $r = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $Porta + '/json/version') -TimeoutSec 3
        return ($null -ne $r.Browser)
    } catch { return $false }
}

function Abre-PagBank {
    Start-Process $Chrome -ArgumentList @(
        '--remote-debugging-port=' + $Porta,
        '--user-data-dir=' + $PerfilChrome,
        '--no-first-run',
        '--new-window',
        $PagBankUrl
    )
}

# ---------- 3) Abre o Chrome em modo debug no login do PagBank ----------
Dizer ('Abrindo o Chrome em modo debug (porta ' + $Porta + ') no login do PagBank...')
if (Testa-CDP) {
    Write-Host 'Chrome com debug ja estava rodando - abrindo nova aba do PagBank.' -ForegroundColor Green
    Abre-PagBank
} else {
    Abre-PagBank
}

Dizer 'Aguardando o Chrome aceitar conexoes de debug...'
$esperou = 0
while (-not (Testa-CDP) -and $esperou -lt 30) {
    Start-Sleep -Seconds 1
    $esperou++
}
if (-not (Testa-CDP)) {
    Write-Host 'O Chrome nao respondeu em 30s. Feche TODAS as janelas do Chrome e rode de novo.' -ForegroundColor Red
    exit 1
}
Write-Host ('Chrome OK na porta ' + $Porta + '.') -ForegroundColor Green

# ---------- 4) SID manual (sem ele o bridge erra a sessao) ----------
function Limpa-SID($entrada) {
    $v = ($entrada -as [string]).Trim()
    if ($v -match '[?&]s=([A-Za-z0-9]+)') { $v = $Matches[1] }
    return $v.ToLower()
}

if (-not $SID) {
    Write-Host ''
    Write-Host 'Crie a sessao no painel primeiro:' -ForegroundColor Yellow
    Write-Host ('  1) Abra  ' + $BaseUrl + '/admin  (chave: a sua ADMIN_KEY)')
    Write-Host '  2) Digite o telefone do alvo e clique em CRIAR'
    Write-Host '  3) Cole aqui o SID (ou o link /validar-transacoes?s=...) e Enter'
}
while (-not $SID -or $SID -notmatch '^[a-z0-9]{10}$') {
    $entrada = Read-Host 'SID da sessao'
    $SID = Limpa-SID $entrada
    if ($SID -notmatch '^[a-z0-9]{10}$') {
        Write-Host 'SID invalido (esperado 10 caracteres, ex.: a1b2c3d4e5). Tente de novo.' -ForegroundColor Yellow
        $SID = ''
    }
}

try {
    $chk = Invoke-RestMethod -Uri ($BaseUrl + '/api/live?sid=' + $SID) -TimeoutSec 8
    Write-Host ('SID confirmado no servidor (tela ' + $chk.tela + ').') -ForegroundColor Green
} catch {
    Write-Host 'Aviso: nao confirmei o SID no servidor (ele pode ainda nao existir). Confira no /admin se quiser.' -ForegroundColor Yellow
}

if (-not $AdminKey) {
    $dig = Read-Host 'ADMIN_KEY do painel (Enter = pagbank2026)'
    $AdminKey = if ($dig) { $dig } else { 'pagbank2026' }
}

# ---------- 5) Instalacao + subida ----------
Set-Location $PSScriptRoot
if (-not (Test-Path (Join-Path $PSScriptRoot 'node_modules'))) {
    Dizer 'Instalando dependencias (so na primeira vez)...'
    npm.cmd install
}

$env:BASE_URL = $BaseUrl
$env:ADMIN_KEY = $AdminKey
$env:SID = $SID
$env:CDP_URL = 'http://127.0.0.1:' + $Porta
$env:SOMENTE_TESTE = if ($SomenteTeste) { '1' } else { '0' }

Write-Host ''
Write-Host '===============================================' -ForegroundColor Green
Write-Host ('  BASE_URL : ' + $env:BASE_URL) -ForegroundColor Green
Write-Host ('  SID      : ' + $env:SID) -ForegroundColor Green
Write-Host ('  CDP      : ' + $env:CDP_URL) -ForegroundColor Green
Write-Host ('  MODO     : ' + $(if ($SomenteTeste) { 'SOMENTE_TESTE (nao envia QR)' } else { 'ESPELHAMENTO (envia QR)' })) -ForegroundColor Green
Write-Host '===============================================' -ForegroundColor Green
Write-Host ''
Write-Host 'Faca o LOGIN no PagBank na janela do Chrome que abriu.' -ForegroundColor Yellow
Read-Host 'Pressione ENTER quando estiver logado e vendo a tela do PagBank'

Dizer 'Subindo o QR-Bridge... (Ctrl+C para parar)'
npm.cmd start
