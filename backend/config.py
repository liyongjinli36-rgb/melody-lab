from __future__ import annotations

import os
from pathlib import Path
from typing import Dict

BASE_DIR = Path(__file__).resolve().parent
STORAGE_DIR = BASE_DIR / "storage"
TRACKS_DIR = STORAGE_DIR / "tracks"
CACHE_DIR = STORAGE_DIR / "cache"
REMIX_DIR = STORAGE_DIR / "remix"
ENV_LOCAL_PATH = BASE_DIR / ".env.local"

ANALYSIS_VERSION = "5.0.0"

for d in (STORAGE_DIR, TRACKS_DIR, CACHE_DIR, REMIX_DIR):
    d.mkdir(parents=True, exist_ok=True)


def _load_env_file(path: Path) -> Dict[str, str]:
    values: Dict[str, str] = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def get_runtime_settings() -> Dict[str, str]:
    file_env = _load_env_file(BASE_DIR / ".env")
    local_env = _load_env_file(ENV_LOCAL_PATH)
    merged = {**file_env, **local_env}

    return {
        "DEEPSEEK_API_KEY": os.environ.get("DEEPSEEK_API_KEY") or merged.get("DEEPSEEK_API_KEY", ""),
        "DEEPSEEK_BASE_URL": os.environ.get("DEEPSEEK_BASE_URL") or merged.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com"),
        "DEEPSEEK_MODEL": os.environ.get("DEEPSEEK_MODEL") or merged.get("DEEPSEEK_MODEL", "deepseek-chat"),
        "EXTERNAL_ASR_URL": os.environ.get("EXTERNAL_ASR_URL") or merged.get("EXTERNAL_ASR_URL", ""),
        "EXTERNAL_ASR_API_KEY": os.environ.get("EXTERNAL_ASR_API_KEY") or merged.get("EXTERNAL_ASR_API_KEY", ""),
        "EXTERNAL_ASR_MODEL": os.environ.get("EXTERNAL_ASR_MODEL") or merged.get("EXTERNAL_ASR_MODEL", "whisper-1"),
        "WEB_SEARCH_PROVIDER": os.environ.get("WEB_SEARCH_PROVIDER") or merged.get("WEB_SEARCH_PROVIDER", ""),
        "WEB_SEARCH_API_KEY": os.environ.get("WEB_SEARCH_API_KEY") or merged.get("WEB_SEARCH_API_KEY", ""),
    }


def save_local_settings(updates: Dict[str, str]) -> None:
    existing = _load_env_file(ENV_LOCAL_PATH)
    for k, v in updates.items():
        if v is not None:
            existing[k] = v.strip()
    lines = [f"{k}={v}" for k, v in existing.items() if k and v != ""]
    ENV_LOCAL_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def save_local_deepseek_settings(api_key: str, base_url: str | None = None, model: str | None = None) -> None:
    updates: Dict[str, str] = {"DEEPSEEK_API_KEY": api_key}
    if base_url:
        updates["DEEPSEEK_BASE_URL"] = base_url
    if model:
        updates["DEEPSEEK_MODEL"] = model
    save_local_settings(updates)
