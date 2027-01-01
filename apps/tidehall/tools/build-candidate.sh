#!/usr/bin/env bash
# The workflow checks out the Manabrew sources and card pack at immutable revisions.
set -euo pipefail
root=${GITHUB_WORKSPACE:?}
test "$(git -C "$root/bridge" rev-parse HEAD:forge)" = "$(git -C "$root/bridge/forge" rev-parse HEAD)"
(
  cd "${RUNNER_TEMP:?}"
  mkdir jdk binaryen
  tag=jdk-25i3-25.0.4.1-ea.03
  curl --retry 3 -fsSL -o jdk.tgz "https://github.com/graalvm/oracle-graalvm-ea-builds/releases/download/$tag/graalvm-jdk-${tag#jdk-}_linux-x64_bin.tar.gz"
  curl --retry 3 -fsSL -o binaryen.tgz "https://github.com/WebAssembly/binaryen/releases/download/version_123/binaryen-version_123-x86_64-linux.tar.gz"
  echo 'd361eed2fd883c623c58e62acb2fd7ff2268a804efb3d4f8e7af571b17dcfdf0  jdk.tgz' | sha256sum -c -
  echo 'e959f2170af4c20c552e9de3a0253704d6a9d2766e8fdb88e4d6ac4bae9388fe  binaryen.tgz' | sha256sum -c -
  tar -xzf jdk.tgz -C jdk --strip-components=1
  tar -xzf binaryen.tgz -C binaryen --strip-components=1
)
export WEBIMAGE_GRAALVM_HOME="$RUNNER_TEMP/jdk"
export PATH="$RUNNER_TEMP/binaryen/bin:$PATH"
bash tools/build-browser.sh "$root/bridge"
node tools/pack-engine.mjs "$root/bridge/forge" "$root/cards"
