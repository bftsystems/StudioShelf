#!/bin/sh
set -eu
kit=$(CDPATH='' cd -- "$(dirname -- "$0")/shell" && pwd)
test -f "$kit/web/tidehall.html" || { echo "Extract the whole kit first."; exit 1; }
cd "${1:?Pass your Forge installation directory as the first argument}"
set -- ./forge-gui-web-*-jar-with-dependencies.jar
if [ "$#" -ne 1 ] || [ ! -f "$1" ]; then echo "Expected exactly one installed Forge Web jar."; exit 1; fi
echo "Open https://bftsystems.github.io/StudioShelf/apps/tidehall/#forge and paste the console link."
exec java -Xmx4096m -Dio.netty.tryReflectionSetAccessible=true -Dfile.encoding=UTF-8 -Dforge.web.noBrowser=true --add-opens=java.base/java.util=ALL-UNNAMED --add-opens=java.base/java.lang=ALL-UNNAMED --add-opens=java.base/java.lang.reflect=ALL-UNNAMED --add-opens=java.base/java.text=ALL-UNNAMED --add-opens=java.base/java.math=ALL-UNNAMED --add-opens=java.base/java.util.concurrent=ALL-UNNAMED --add-opens=java.base/java.net=ALL-UNNAMED --add-opens=java.base/java.nio=ALL-UNNAMED --add-opens=java.base/jdk.internal.misc=ALL-UNNAMED --add-opens=java.base/sun.nio.ch=ALL-UNNAMED -cp "$1:$kit" forge.web.WebMain
