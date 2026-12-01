#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR" || exit 1

# Ensure Finder-launched Terminal inherits Homebrew / local / nvm binaries
export PATH="/opt/homebrew/bin:/usr/local/bin:/Library/Frameworks/Python.framework/Versions/Current/bin:$PATH"
if ! command -v node >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  # shellcheck source=/dev/null
  . "$HOME/.nvm/nvm.sh"
fi

pause_on_error() {
  echo ""
  echo "按任意键关闭此窗口 (Press any key to close)..."
  read -r -n 1 -s
  echo ""
}

echo "=========================================================="
echo "  Melody Lab V5 — macOS 一键启动"
echo "  Working Directory: $SCRIPT_DIR"
echo "=========================================================="

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js / npm，请先安装 Node.js (https://nodejs.org/)。"
  pause_on_error
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "[错误] 未检测到 python3，请先安装 Python 3。"
  pause_on_error
  exit 1
fi

if [ ! -d "$SCRIPT_DIR/node_modules" ]; then
  echo "[初始化] 未检测到 node_modules，正在安装前端依赖..."
  if ! npm install; then
    echo "[错误] npm install 失败，请检查网络或 Node 环境。"
    pause_on_error
    exit 1
  fi
fi

if [ ! -x "$SCRIPT_DIR/.venv/bin/uvicorn" ]; then
  echo "[初始化] 未检测到完整的 Python .venv 环境，正在初始化后端依赖..."
  if [ ! -d "$SCRIPT_DIR/.venv" ]; then
    python3 -m venv "$SCRIPT_DIR/.venv" || {
      echo "[错误] 创建 .venv 失败。"
      pause_on_error
      exit 1
    }
  fi
  if ! "$SCRIPT_DIR/.venv/bin/python" -m pip install -r "$SCRIPT_DIR/backend/requirements.txt"; then
    echo "[错误] 安装 backend/requirements.txt 失败。"
    pause_on_error
    exit 1
  fi
fi

node "$SCRIPT_DIR/scripts/start.mjs"
EXIT_CODE=$?

if [ "$EXIT_CODE" -ne 0 ]; then
  echo ""
  echo "[错误] Melody Lab 启动或运行异常退出（退出码: $EXIT_CODE）。"
  pause_on_error
  exit "$EXIT_CODE"
fi
