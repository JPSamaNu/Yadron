@echo off
setlocal
set "DATABASE_URL=postgresql://yadron:yadron_dev_pwd@127.0.0.1:5432/yadron?schema=public"
pushd "%~dp0.."
call corepack pnpm exec prisma migrate deploy
set EXITCODE=%ERRORLEVEL%
popd
exit /b %EXITCODE%
