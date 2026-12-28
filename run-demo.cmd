@echo off
setlocal
pushd "%~dp0"
node cli.mjs demo
set "rc=%errorlevel%"
popd
pause
exit /b %rc%
