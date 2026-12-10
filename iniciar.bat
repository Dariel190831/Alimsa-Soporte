@echo off
title Alimsa Soporte - version local (respaldo)
cd /d "%~dp0"
echo.
echo   El programa ahora funciona en la nube: https://alimsa.darielmencia.lat
echo   No hace falta abrir esta ventana ni dejar ninguna PC encendida.
echo.
echo   Esta version local es solo un respaldo SIN conexion con la nube:
echo   lo que registres aqui NO aparecera en la version de la nube.
echo.
choice /c SN /m "  Abrir de todos modos la version local"
if errorlevel 2 exit /b 0
where node >nul 2>nul || (echo No se encontro Node.js. Instalalo desde https://nodejs.org ^(version 22 o superior^). & pause & exit /b 1)
node server.js
pause
