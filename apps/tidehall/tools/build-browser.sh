#!/usr/bin/env bash
# Run against a clean Manabrew checkout with its pinned Forge submodule.
# See ENGINE.md for the build tools and release procedure.
set -euo pipefail
APP=$(cd "$(dirname "$0")/.." && pwd)
BREW=$(cd "${1:?Pass the Manabrew checkout}" && pwd)
cd "$BREW"
export JAVA_HOME="${WEBIMAGE_GRAALVM_HOME:?Set WEBIMAGE_GRAALVM_HOME to the GraalVM JDK}"
export PATH="$JAVA_HOME/bin:$PATH"
if [[ ${2:-} != --built-jar ]]; then
  node scripts/harness.mjs build
fi
python3 "$APP/tools/runtime-assets.py" "$BREW"
mkdir -p target
: >target/tidehall-empty.txt
export BINARYEN_CORES=2
FORGE_ASSETS="$BREW/target/tidehall-empty.txt" bash forge-harness/build-wasm.sh -J-Xmx5100m --parallelism=6
cd forge-harness/native/wasm
cp forgeharness.js "$APP/engine/forge.js"
node "$APP/tools/package-wasm.mjs" forgeharness.js.wasm
