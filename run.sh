#!/usr/bin/env bash
cd "$(dirname "$0")"
# no node or its broken so grab one
if ! node -v >/dev/null 2>&1; then
  if [ ! -x node/bin/node ]; then
    echo "Node.js was not found, downloading it..."
    curl -fL https://nodejs.org/dist/v24.18.1/node-v24.18.1-linux-x64.tar.xz | tar -xJ
    mv node-v24.18.1-linux-x64 node
  fi
  export PATH="$PWD/node/bin:$PATH"
fi
[ -d node_modules ] || npm install
node minecraft-verision-installer.js
