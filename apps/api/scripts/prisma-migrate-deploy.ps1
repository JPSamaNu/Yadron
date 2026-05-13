$ErrorActionPreference = 'Stop'
$env:DATABASE_URL = 'postgresql://yadron:yadron@127.0.0.1:5432/yadron?schema=public'
$apiDir = Join-Path $PSScriptRoot '..'
Set-Location $apiDir
corepack pnpm exec prisma migrate deploy
