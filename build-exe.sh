#!/bin/sh
cd "$(dirname "$0")"

# 1.4.2 is pinned because it made the smallest exe of every version tried
# linux has no icon inside the file, the .desktop file from install.sh gives it one
npx -y bun@1.4.2 build --compile --minify --target=bun-linux-x64 \
  minecraft-verision-installer.js --outfile dist/simple-launcher-linux
