from __future__ import annotations

import importlib.util
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

from backend.config import get_runtime_settings


def parse_lrc_or_txt(raw: str, mode: str) -> Dict[str, Any]:
    lines: List[Dict[str, Any]] = []
    plain_lines: List[str] = []

    if mode == "lrc":
        pattern = re.compile(r"\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\](.*)")
        for row in raw.splitlines():
            m = pattern.match(row.strip())
            if m:
                mins = int(m.group(1))
                secs = float(m.group(2))
                txt = m.group(3).strip()
                if txt:
                    lines.append({"timeSec": round(mins * 60 + secs, 2), "text": txt})
                    plain_lines.append(txt)
            elif row.strip() and not row.strip().startswith("["):
                lines.append({"timeSec": None, "text": row.strip()})
                plain_lines.append(row.strip())
    else:
        for row in raw.splitlines():
            t = row.strip()
            if t:
                lines.append({"timeSec": None, "text": t})
                plain_lines.append(t)

    return {
        "sourceMode": mode,
        "needsReview": False,
        "text": "\n".join(plain_lines),
        "lines": lines,
        "status": "ready" if plain_lines else "empty",
        "note": f"Loaded {len(plain_lines)} lyric lines via {mode.upper()} input.",
    }


def transcribe_local_whisper(audio_path: Path, language_hint: Optional[str] = None) -> Dict[str, Any]:
    if importlib.util.find_spec("whisper") is None:
        return {
            "sourceMode": "auto_local_whisper",
            "needsReview": True,
            "text": "",
            "lines": [],
            "status": "unavailable",
            "note": (
                "Local 'openai-whisper' package is not installed. "
                "Install it via optional requirements or paste/upload TXT/LRC lyrics manually."
            ),
        }

    import whisper

    model = whisper.load_model("base")
    kwargs: Dict[str, Any] = {}
    if language_hint and language_hint.lower() not in ("auto", "unknown", ""):
        kwargs["language"] = language_hint
    result = model.transcribe(str(audio_path), **kwargs)
    segments = result.get("segments", []) or []
    lines = [
        {"timeSec": round(float(s["start"]), 2), "text": str(s["text"]).strip()}
        for s in segments
        if str(s.get("text", "")).strip()
    ]
    text = "\n".join(l["text"] for l in lines) if lines else str(result.get("text", "")).strip()
    return {
        "sourceMode": "auto_local_whisper",
        "needsReview": True,
        "text": text,
        "lines": lines,
        "status": "needs_review",
        "note": "Automatic Whisper transcription (marked NEEDS PROOFREADING — singing voice ASR often mishears tonal lyrics).",
    }


def transcribe_external_asr(audio_path: Path, consent: bool, language_hint: Optional[str] = None) -> Dict[str, Any]:
    if not consent:
        return {
            "sourceMode": "auto_external_asr",
            "needsReview": True,
            "text": "",
            "lines": [],
            "status": "consent_required",
            "note": "External ASR requires explicit user consent before sending audio outside the local machine.",
        }

    cfg = get_runtime_settings()
    url = cfg.get("EXTERNAL_ASR_URL", "")
    api_key = cfg.get("EXTERNAL_ASR_API_KEY", "") or cfg.get("DEEPSEEK_API_KEY", "")
    model = cfg.get("EXTERNAL_ASR_MODEL", "whisper-1")

    if not url or not api_key:
        return {
            "sourceMode": "auto_external_asr",
            "needsReview": True,
            "text": "",
            "lines": [],
            "status": "unavailable",
            "note": (
                "No EXTERNAL_ASR_URL / API key configured (DeepSeek's standard chat endpoint does not provide audio ASR). "
                "Use local Whisper or paste/upload TXT/LRC lyrics manually."
            ),
        }

    file_size_mb = audio_path.stat().st_size / (1024 * 1024)
    if file_size_mb > 24.5:
        return {
            "sourceMode": "auto_external_asr",
            "needsReview": True,
            "text": "",
            "lines": [],
            "status": "failed",
            "note": f"Audio file ({file_size_mb:.1f} MB) exceeds standard 25 MB external ASR upload limit.",
        }

    try:
        with audio_path.open("rb") as f:
            files = {"file": (audio_path.name, f, "audio/wav")}
            data = {"model": model}
            if language_hint and language_hint.lower() not in ("auto", "unknown"):
                data["language"] = language_hint
            resp = httpx.post(
                url,
                headers={"Authorization": f"Bearer {api_key}"},
                files=files,
                data=data,
                timeout=90.0,
            )
            resp.raise_for_status()
            payload = resp.json()
            text = payload.get("text", "").strip()
            lines = [{"timeSec": None, "text": row.strip()} for row in text.splitlines() if row.strip()]
            return {
                "sourceMode": "auto_external_asr",
                "needsReview": True,
                "text": text,
                "lines": lines,
                "status": "needs_review",
                "note": "External ASR transcription complete (marked NEEDS PROOFREADING).",
            }
    except Exception as exc:
        return {
            "sourceMode": "auto_external_asr",
            "needsReview": True,
            "text": "",
            "lines": [],
            "status": "failed",
            "note": f"External ASR request failed: {exc}. Please paste or upload lyrics manually.",
        }
