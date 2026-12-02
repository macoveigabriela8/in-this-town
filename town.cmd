@echo off
rem Starts the skill with this computer's Node (18+) or the private copy the installer brought.
set "NODE=node"
where node >nul 2>nul || set "NODE=%USERPROFILE%\.in-this-town\node\node.exe"
if not "%NODE%"=="node" set "PATH=%USERPROFILE%\.in-this-town\node;%PATH%"
"%NODE%" "%~dp0town.mjs" %*
