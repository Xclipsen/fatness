#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f .env ]; then
  cp .env.example .env
fi

docker_args=()
if [ -e "${HOME}/.docker" ] && [ ! -d "${HOME}/.docker" ]; then
  export DOCKER_CONFIG="${DOCKER_CONFIG:-/tmp/fatness-testing-docker-config}"
  mkdir -p "$DOCKER_CONFIG"
fi

docker compose "${docker_args[@]}" up -d --build

web_port="$(awk -F= '/^WEB_PORT=/{print $2}' .env | tail -1)"
web_port="${web_port:-8081}"

tailscale_ip=""
if command -v tailscale >/dev/null 2>&1; then
  tailscale_ip="$(tailscale ip -4 2>/dev/null | head -1 || true)"
fi

fallback_ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"

echo
echo "Fatness Testing is running."
echo "Local URL: http://localhost:${web_port}"

if [ -n "$tailscale_ip" ]; then
  echo "Phone URL via Tailscale: http://${tailscale_ip}:${web_port}"
else
  echo "Tailscale CLI was not found here."
  if [ -n "$fallback_ip" ]; then
    echo "LAN fallback URL: http://${fallback_ip}:${web_port}"
  fi
  echo "Run 'tailscale ip -4' on this machine and open: http://TAILSCALE-IP:${web_port}"
fi

echo
docker compose ps
