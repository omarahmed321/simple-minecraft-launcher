#!/usr/bin/env bash
cd "$(dirname "$0")"
# a node downloaded on an earlier run goes first since the path is forgotten when the terminal closes
[ -x node/bin/node ] && export PATH="$PWD/node/bin:$PATH"
# command -v only asks the shell so it costs nothing unlike starting node every time
if ! command -v node >/dev/null; then
  echo "Node.js was not found, downloading it..."
  curl -fL https://nodejs.org/dist/v24.18.1/node-v24.18.1-linux-x64.tar.xz | tar -xJ
  mv node-v24.18.1-linux-x64 node
  export PATH="$PWD/node/bin:$PATH"
fi
[ -d node_modules ] || npm install
node minecraft-verision-installer.js
