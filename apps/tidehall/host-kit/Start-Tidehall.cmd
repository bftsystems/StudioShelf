@echo off
setlocal DisableDelayedExpansion
title Tidehall Host
set "KIT=%~dp0shell"
if not exist "%KIT%\web\tidehall.html" goto incomplete
set "ROOT=%~1"
if not defined ROOT if exist "%~dp0forge-gui-web-*-jar-with-dependencies.jar" set "ROOT=%~dp0."
if not defined ROOT if exist "%~dp0..\forge-gui-web-*-jar-with-dependencies.jar" set "ROOT=%~dp0.."
if not defined ROOT echo Enter the Forge installation folder that contains forge-web.cmd.
if not defined ROOT set /p "ROOT=Folder: "
if not defined ROOT goto missing
set "ROOT=%ROOT:"=%"
if not exist "%ROOT%\." goto missing
pushd "%ROOT%" || goto missing
set "WEB="
for %%F in (forge-gui-web-*-jar-with-dependencies.jar) do (
  if defined WEB goto multiple
  set "WEB=%%~fF"
)
if not defined WEB goto missing
if not exist "%WEB%" goto missing
set "JAVACMD=java.exe"
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\java.exe" set "JAVACMD=%JAVA_HOME%\bin\java.exe"
"%JAVACMD%" -version || goto nojava
echo.
echo Starting Forge Web with the Tidehall page. Leave the server window open.
echo Copy its private network link into Tidehall when ready.
echo To play across households use a shared private network.
echo.
start "" "https://bftsystems.github.io/StudioShelf/apps/tidehall/#forge"
"%JAVACMD%" -Xmx4096m -Dio.netty.tryReflectionSetAccessible=true -Dfile.encoding=UTF-8 -Dforge.web.noBrowser=true --add-opens=java.base/java.util=ALL-UNNAMED --add-opens=java.base/java.lang=ALL-UNNAMED --add-opens=java.base/java.lang.reflect=ALL-UNNAMED --add-opens=java.base/java.text=ALL-UNNAMED --add-opens=java.base/java.math=ALL-UNNAMED --add-opens=java.base/java.util.concurrent=ALL-UNNAMED --add-opens=java.base/java.net=ALL-UNNAMED --add-opens=java.base/java.nio=ALL-UNNAMED --add-opens=java.base/jdk.internal.misc=ALL-UNNAMED --add-opens=java.base/sun.nio.ch=ALL-UNNAMED -cp "%WEB%;%KIT%" forge.web.WebMain
if errorlevel 1 goto failed
popd
exit /b 0
:nojava
echo Install Java 17 or newer and restart this launcher.
goto fail
:incomplete
echo Extract the entire Tidehall Host zip and keep the shell folder beside this file.
goto fail
:multiple
echo Multiple Forge Web versions detected. Select a clean Forge installation with one version.
goto fail
:missing
echo Forge Web was not found. Use Forge Launcher with the Web component installed.
echo Drag the folder containing forge-web.cmd onto Start-Tidehall.cmd.
goto fail
:failed
echo Check the error above, Java 17 or newer, and that another Forge server is not running.
:fail
pause
exit /b 1
