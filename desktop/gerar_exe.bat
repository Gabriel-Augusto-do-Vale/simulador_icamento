@echo off
rem Gera o desktop\dist\SimuladorIcamento.exe (precisa de Python 3.12+ e Node.js instalados)
setlocal
cd /d "%~dp0"

echo [1/3] Compilando o frontend...
pushd ..\frontend
call npm ci || goto erro
call npm run build || goto erro
popd

echo [2/3] Preparando o ambiente Python...
if not exist .venv-exe python -m venv .venv-exe || goto erro
call .venv-exe\Scripts\activate.bat
python -m pip install --upgrade pip >nul
pip install -r requirements-desktop.txt || goto erro

echo [3/3] Gerando o .exe...
pyinstaller --noconfirm --clean simulador.spec || goto erro
echo.
echo Pronto: %~dp0dist\SimuladorIcamento.exe
pause
exit /b 0

:erro
echo.
echo Ocorreu um erro. Veja as mensagens acima.
pause
exit /b 1
