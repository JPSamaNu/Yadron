#
# Applies every Prisma migration SQL file in order against the local
# Docker-compose Postgres container. Used as a workaround for the Prisma
# 5.22 P1000 credential-parsing bug we hit on Windows — same SQL, applied
# directly by psql inside the container. Also records every migration in
# Prisma's `_prisma_migrations` bookkeeping table so `prisma migrate
# status` reports clean.
#
# Usage (from repo root or any cwd):
#   powershell -ExecutionPolicy Bypass -File apps/api/scripts/apply-migrations-via-psql.ps1
#
[CmdletBinding()]
param(
    [string]$Container = 'yadron-postgres',
    [string]$User = 'yadron',
    [string]$Database = 'yadron',
    [string]$Password = 'yadron_dev_pwd',
    [string]$MigrationsDir = 'c:\Proyectos\Personales\Yadron\apps\api\prisma\migrations'
)

$ErrorActionPreference = 'Stop'

function Invoke-Psql {
    param([string]$Sql)
    $escaped = $Sql -replace "'", "''"
    docker exec -e "PGPASSWORD=$Password" $Container `
        psql -U $User -d $Database -v ON_ERROR_STOP=1 -c $Sql
    if ($LASTEXITCODE -ne 0) { throw "psql exited $LASTEXITCODE" }
}

function Invoke-PsqlFile {
    param([string]$HostPath)
    # Copy file into container then execute — avoids heredoc / piping
    # headaches with special characters in migration SQL.
    $name = [System.IO.Path]::GetFileName($HostPath) + '-' + [guid]::NewGuid().ToString('N').Substring(0,8) + '.sql'
    $inContainer = "/tmp/$name"
    docker cp $HostPath "${Container}:${inContainer}"
    if ($LASTEXITCODE -ne 0) { throw "docker cp failed" }
    docker exec -e "PGPASSWORD=$Password" $Container `
        psql -U $User -d $Database -v ON_ERROR_STOP=1 -f $inContainer
    $code = $LASTEXITCODE
    docker exec $Container rm -f $inContainer | Out-Null
    if ($code -ne 0) { throw "psql -f exited $code on $HostPath" }
}

Write-Host "==> Ensuring _prisma_migrations exists"
$createMigTable = @"
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id" VARCHAR(36) PRIMARY KEY,
    "checksum" VARCHAR(64) NOT NULL,
    "finished_at" TIMESTAMPTZ,
    "migration_name" VARCHAR(255) NOT NULL,
    "logs" TEXT,
    "rolled_back_at" TIMESTAMPTZ,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "applied_steps_count" INTEGER NOT NULL DEFAULT 0
);
"@
Invoke-Psql -Sql $createMigTable

$migrations = Get-ChildItem -Path $MigrationsDir -Directory | Sort-Object Name
foreach ($dir in $migrations) {
    $sqlFile = Join-Path $dir.FullName 'migration.sql'
    if (-not (Test-Path $sqlFile)) {
        Write-Host "SKIP $($dir.Name) (no migration.sql)"
        continue
    }

    # Has this migration already been applied? (idempotent re-runs)
    $already = docker exec -e "PGPASSWORD=$Password" $Container `
        psql -U $User -d $Database -tA -c "SELECT 1 FROM _prisma_migrations WHERE migration_name = '$($dir.Name)' AND finished_at IS NOT NULL LIMIT 1;"
    if ($already -match '1') {
        Write-Host "== $($dir.Name) already applied, skipping"
        continue
    }

    Write-Host "==> Applying $($dir.Name)"
    $checksum = (Get-FileHash $sqlFile -Algorithm SHA256).Hash.ToLower()
    $migId = [guid]::NewGuid().ToString()

    Invoke-Psql -Sql "INSERT INTO _prisma_migrations (id, checksum, migration_name, applied_steps_count) VALUES ('$migId', '$checksum', '$($dir.Name)', 0) ON CONFLICT (id) DO NOTHING;"

    Invoke-PsqlFile -HostPath $sqlFile

    Invoke-Psql -Sql "UPDATE _prisma_migrations SET finished_at = now(), applied_steps_count = 1 WHERE migration_name = '$($dir.Name)';"
    Write-Host "   OK $($dir.Name)"
}

Write-Host ""
Write-Host "==> Current _prisma_migrations state:"
docker exec -e "PGPASSWORD=$Password" $Container psql -U $User -d $Database -c "SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY started_at;"
