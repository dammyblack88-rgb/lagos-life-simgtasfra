@echo off
setlocal
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
	echo Node.js and npm are required. Install the free Node.js LTS release, then try again.
	pause
	exit /b 1
)

for /f %%P in ('powershell -NoProfile -Command "$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0); $listener.Start(); $listener.LocalEndpoint.Port; $listener.Stop()"') do set "GAME_PORT=%%P"
if not defined GAME_PORT (
	echo Could not select a local port for the game server.
	pause
	exit /b 1
)

start "ONE WORLD Lagos Dev Server" cmd /k "cd /d ""%~dp0"" && npm run dev -- --port %GAME_PORT%"
set "GAME_URL=http://localhost:%GAME_PORT%/lagos.html"

for /L %%I in (1,1,45) do (
	powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%GAME_URL%' | Out-Null; exit 0 } catch { exit 1 }" >nul 2>nul
	if not errorlevel 1 (
		start "" "%GAME_URL%"
		exit /b 0
	)
	timeout /t 2 /nobreak >nul
)

echo ONE WORLD did not respond at %GAME_URL%.
echo Check the Dev Server window for npm errors.
pause
exit /b 1
