#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ -e "${HOME}/.docker" ] && [ ! -d "${HOME}/.docker" ]; then
  export DOCKER_CONFIG="${DOCKER_CONFIG:-/tmp/fatness-testing-docker-config}"
fi

docker compose down
