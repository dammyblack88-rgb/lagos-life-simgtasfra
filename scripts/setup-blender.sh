#!/usr/bin/env bash
set -euo pipefail

if command -v blender >/dev/null 2>&1; then
  blender --version | head -n 1
  exit 0
fi

if ! command -v apt-get >/dev/null 2>&1; then
  printf '%s\n' "This optional installer supports Debian/Ubuntu Codespaces only." >&2
  exit 1
fi

if [ "$(id -u)" -eq 0 ]; then
  SUDO=()
elif command -v sudo >/dev/null 2>&1; then
  SUDO=(sudo)
else
  printf '%s\n' "Run this script as root or install sudo first." >&2
  exit 1
fi

"${SUDO[@]}" apt-get update
"${SUDO[@]}" apt-get install -y --no-install-recommends blender
blender --version | head -n 1
