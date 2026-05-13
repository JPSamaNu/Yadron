$ErrorActionPreference = 'Stop'
$env:DATABASE_URL = 'postgresql://u:p@127.0.0.1:5432/yadron?schema=public'
$name = $args[0]
if (-not $name) {
    Write-Error 'Usage: prisma-diff-create.ps1 <migration-name>'
    exit 1
}
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$root = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$dir = Join-Path $root "apps/api/prisma/migrations/${stamp}_${name}"
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$migrationFile = Join-Path $dir 'migration.sql'

# Pick the most-recent .prisma snapshot as the "from" state. The
# `prisma/.snapshots/<stamp>_<name>.prisma` files are hand-maintained
# frozen copies of the schema as of each migration — diffing against
# them lets us emit incremental migrations without ever touching a
# live database (which we do not have on this machine today).
$snapshotDir = Join-Path $root 'apps/api/prisma/.snapshots'
$fromSchema = $null
if (Test-Path $snapshotDir) {
    $snapshots = Get-ChildItem $snapshotDir -Filter '*.prisma' | Sort-Object Name
    if ($snapshots.Count -gt 0) {
        $fromSchema = $snapshots[-1].FullName
    }
}

Push-Location (Join-Path $root 'apps/api')
try {
    if ($fromSchema) {
        corepack pnpm exec prisma migrate diff `
            --from-schema-datamodel $fromSchema `
            --to-schema-datamodel prisma/schema.prisma `
            --script | Out-File -Encoding utf8 $migrationFile
    }
    else {
        corepack pnpm exec prisma migrate diff `
            --from-empty `
            --to-schema-datamodel prisma/schema.prisma `
            --script | Out-File -Encoding utf8 $migrationFile
    }
}
finally {
    Pop-Location
}

$content = Get-Content $migrationFile -Raw
if ([string]::IsNullOrWhiteSpace($content) -or $content.Trim() -eq '-- This is an empty migration.') {
    Remove-Item $dir -Recurse -Force
    Write-Output 'No schema changes — nothing to migrate.'
    exit 0
}

# Persist a new schema snapshot named after the migration so the next
# diff runs against this one.
$newSnapshot = Join-Path $snapshotDir ("${stamp}_${name}.prisma")
Copy-Item (Join-Path $root 'apps/api/prisma/schema.prisma') $newSnapshot -Force

Write-Output ('Wrote ' + $migrationFile)
Write-Output ('Snapshot: ' + $newSnapshot)
