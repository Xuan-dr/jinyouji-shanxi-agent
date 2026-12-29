#!/usr/bin/env bash
# 准备本地中文语音识别（Vosk 小模型）。
# 这个脚本不会开启公网端口，只安装后端转写所需的运行时和模型。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v python3 >/dev/null 2>&1; then
  echo "缺少 python3，请先安装 Python 3。"
  exit 1
fi

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "缺少 ffmpeg，请先安装，例如：apt-get update && apt-get install -y ffmpeg libatomic1"
  exit 1
fi

if ! python3 -c "import vosk" >/dev/null 2>&1; then
  echo "安装 vosk（Python 包）…"
  python3 -m pip install --disable-pip-version-check vosk
fi

DEFAULT_MODEL_DIR="$ROOT/models/vosk-model-small-cn-0.22"
MODEL_DIR="${VOSK_MODEL_DIR:-$DEFAULT_MODEL_DIR}"
if [ ! -d "$MODEL_DIR" ]; then
  if [ -n "${VOSK_MODEL_DIR:-}" ] && [ "$MODEL_DIR" != "$DEFAULT_MODEL_DIR" ]; then
    echo "自定义 VOSK_MODEL_DIR 不存在：$MODEL_DIR"
    echo "请手动放入模型，或取消该环境变量以使用默认目录。"
    exit 1
  fi
  echo "下载 Vosk 中文小模型（约 42MB）…"
  mkdir -p "$ROOT/models"
  python3 - <<'PY'
import os
import urllib.request
import zipfile

root = os.getcwd()
url = "https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip"
zip_path = os.path.join(root, "models", "vosk-small-cn.zip")
if not os.path.exists(zip_path):
    urllib.request.urlretrieve(url, zip_path)
with zipfile.ZipFile(zip_path) as archive:
    archive.extractall(os.path.join(root, "models"))
print("模型已解压到 models/")
PY
fi

echo "模型目录: $MODEL_DIR"
echo "本地语音识别已就绪。重启 node server.js 后生效。"
