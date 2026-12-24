@echo off
rem UtubetoMD 배포본 실행 파일. 더블클릭하면 앱을 켜고 브라우저를 엽니다.
rem   UtubetoMD.bat           앱을 켠다. 처음이거나 만들어 둔 앱이 없으면 먼저 만든다.
rem   UtubetoMD.bat rebuild   코드가 바뀐 뒤 앱을 새로 만들어서 켠다.
rem   NO_BROWSER=1 이면 브라우저를 열지 않는다(시험용).
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title UtubetoMD
set "PORT=3000"

where bun >nul 2>&1
if errorlevel 1 (
  echo [오류] Bun이 설치되어 있지 않습니다.
  echo https://bun.sh 에서 설치한 뒤 이 파일을 다시 실행해 주세요.
  goto :fail
)

if not exist ".env" (
  echo [오류] .env 파일이 없습니다.
  echo .env.example 을 복사해 .env 로 만들고, GEMINI_API_KEY= 뒤에 Gemini 키를 붙여 넣은 뒤 다시 실행해 주세요.
  goto :fail
)
findstr /R /C:"^GEMINI_API_KEY=..*" ".env" >nul 2>&1
if errorlevel 1 (
  echo [오류] .env 에 GEMINI_API_KEY 값이 없습니다.
  echo GEMINI_API_KEY= 뒤에 Gemini 키를 붙여 넣은 뒤 다시 실행해 주세요.
  goto :fail
)

netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo 이미 %PORT%번 주소에서 실행 중입니다. 브라우저만 엽니다.
  if not defined NO_BROWSER start "" "http://localhost:%PORT%"
  goto :done
)

if not exist "node_modules" (
  echo 처음 한 번 부품을 설치합니다. 몇 분 걸릴 수 있습니다...
  call bun install
  if errorlevel 1 goto :fail
)

if /i "%~1"=="rebuild" set "NEED_BUILD=1"
if not exist ".next\BUILD_ID" set "NEED_BUILD=1"
if defined NEED_BUILD (
  echo 앱을 새로 만듭니다...
  call bun run build
  if errorlevel 1 goto :fail
)

if not defined NO_BROWSER (
  start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 90;$i++){try{Invoke-WebRequest -Uri 'http://127.0.0.1:%PORT%' -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process 'http://localhost:%PORT%'; break}catch{Start-Sleep -Seconds 1}}"
)

echo.
echo 앱을 켭니다. 준비되면 브라우저가 자동으로 열립니다.
echo 주소: http://localhost:%PORT%
echo 이 창을 닫으면 앱이 꺼집니다.
echo.
call bun run start
echo.
echo 앱이 종료되었습니다.
pause
goto :done

:fail
echo.
pause
exit /b 1

:done
endlocal
