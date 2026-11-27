#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="${HOME}/.gemini/config/plugins/context-monitor"

echo "Installing Antigravity Context Monitor to: ${TARGET_DIR}"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 18) is required. Please install Node.js first." >&2
  exit 1
fi

NODE_VERSION_RAW="$(node -v)"
NODE_MAJOR="$(echo "${NODE_VERSION_RAW#v}" | cut -d. -f1)"
if [ "${NODE_MAJOR}" -lt 18 ]; then
  echo "Error: Node.js >= 18 is required, but detected ${NODE_VERSION_RAW}. Please upgrade Node.js." >&2
  exit 1
fi

mkdir -p "${TARGET_DIR}/src" "${TARGET_DIR}/assets" "${TARGET_DIR}/dist"

for f in plugin.json mcp_config.json package.json package-lock.json server.mjs build.mjs README.md README.zh-CN.md LICENSE; do
  if [ -f "${SOURCE_DIR}/${f}" ]; then
    cp "${SOURCE_DIR}/${f}" "${TARGET_DIR}/${f}"
  fi
done

cp -r "${SOURCE_DIR}/src/." "${TARGET_DIR}/src/"
cp -r "${SOURCE_DIR}/assets/." "${TARGET_DIR}/assets/"
if [ -d "${SOURCE_DIR}/dist" ] && [ -n "$(ls -A "${SOURCE_DIR}/dist" 2>/dev/null || true)" ]; then
  cp -r "${SOURCE_DIR}/dist/." "${TARGET_DIR}/dist/"
fi

cd "${TARGET_DIR}"
echo "Installing npm dependencies..."
if [ -f "${TARGET_DIR}/package-lock.json" ]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi
echo "Building dist/app.html..."
npm run build

echo ""
echo "Done! Open Antigravity and click '+' in the right side pane -> 'Context Monitor'."
