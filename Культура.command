#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"

if ! docker info >/dev/null 2>&1; then
  print 'Запускается Docker Desktop…'
  open -ga Docker
  for attempt in {1..90}; do
    if docker info >/dev/null 2>&1; then break; fi
    sleep 2
  done
  docker info >/dev/null
fi

if [[ ! -f .env ]]; then
  if command -v node >/dev/null; then
    node scripts/configure.mjs
  else
    docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:24-bookworm-slim node scripts/configure.mjs
  fi
fi

docker compose up -d --wait --wait-timeout 120
address=$(docker compose exec -T api node dist-api/server/cli.js open)
open "$address"
