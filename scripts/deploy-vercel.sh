#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -z "${VERCEL_TOKEN:-}" ]] && ! npx vercel whoami >/dev/null 2>&1; then
  echo "请先登录：npx vercel login"
  echo "或导出：export VERCEL_TOKEN=你的token"
  exit 1
fi

# Load .env.local into deploy env (names only echoed)
set -a
# shellcheck disable=SC1091
source .env.local
set +a

ARGS=(deploy --prod --yes --name zoushen)
if [[ -n "${VERCEL_TOKEN:-}" ]]; then
  ARGS+=(--token "$VERCEL_TOKEN")
fi

echo "Deploying zoushen to Vercel…"
npx vercel "${ARGS[@]}"
