@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [AVAKids Bot] Dang khoi dong Bot va Tunnel...

:: Doc cau hinh tu .env
set "BOT_PORT=3000"
set "NGROK_DOMAIN="
set "NGROK_AUTHTOKEN="
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if "%%A"=="PORT" set "BOT_PORT=%%B"
    if "%%A"=="NGROK_DOMAIN" set "NGROK_DOMAIN=%%B"
    if "%%A"=="NGROK_AUTHTOKEN" set "NGROK_AUTHTOKEN=%%B"
)

:: 1. Khoi dong Bot server (chay thu nho)
start /min "AVAKids-Bot-Server" cmd /c "node --use-system-ca src/index.js"
timeout /t 3 /nobreak >nul

:: 2. Khoi dong Tunnel (uu tien ngrok domain co dinh neu da dien NGROK_DOMAIN)
if not "%NGROK_DOMAIN%"=="" (
    if not "%NGROK_AUTHTOKEN%"=="" ngrok config add-authtoken %NGROK_AUTHTOKEN% >nul 2>nul
    start /min "AVAKids-Ngrok-Tunnel" cmd /c "ngrok http %BOT_PORT% --url https://%NGROK_DOMAIN%"
    echo [AVAKids Bot] Da bat Ngrok co dinh: https://%NGROK_DOMAIN%
    goto :done
)

where cloudflared >nul 2>nul
if %errorlevel%==0 (
    start "AVAKids-Cloudflare-Tunnel" cmd /k "cloudflared tunnel --url http://localhost:%BOT_PORT%"
    goto :done
)

if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" (
    start "AVAKids-Cloudflare-Tunnel" cmd /k ""C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:%BOT_PORT%"
    goto :done
)

echo [Canh bao] Chua tim thay ngrok hoac cloudflared. Bot chi chay cuc bo tai localhost:%BOT_PORT%.

:done
exit /b 0
