@echo off
rem Duplo clique: abre o Chrome em modo debug no login do PagBank,
rem pede o SID e sobe o qr-bridge. Argumentos sao repassados
rem (ex.: executar-bridge.bat -SID abc1234567 -AdminKey sua-chave)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar-bridge.ps1" %*
echo.
echo Bridge encerrado. Pressione qualquer tecla para fechar.
pause >nul
