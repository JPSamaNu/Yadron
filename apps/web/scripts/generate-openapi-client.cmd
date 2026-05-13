@echo off
REM ----------------------------------------------------------------------------
REM Windows wrapper for the OpenAPI client regenerator (task 10.6).
REM
REM Delegates to the cross-platform Node implementation under the same
REM folder. Developers can invoke this directly from cmd / PowerShell
REM without memorising `corepack pnpm generate:client`.
REM
REM Environment overrides (optional):
REM   set API_BASE_URL=https://api.yadron.dev
REM ----------------------------------------------------------------------------
setlocal
pushd "%~dp0.."
call corepack pnpm exec node scripts/generate-openapi-client.mjs
set EXITCODE=%ERRORLEVEL%
popd
exit /b %EXITCODE%
