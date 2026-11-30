from __future__ import annotations

import json
from typing import Any, Dict, Optional

import httpx

from backend.config import get_runtime_settings


def interpret_with_deepseek(
    task: str,
    target_language: str,
    track_a_summary: Dict[str, Any],
    track_b_summary: Optional[Dict[str, Any]],
    similarity_summary: Optional[Dict[str, Any]],
    lyrics_a: Optional[str],
    lyrics_b: Optional[str],
    custom_prompt: Optional[str] = None,
) -> Dict[str, Any]:
    cfg = get_runtime_settings()
    api_key = cfg.get("DEEPSEEK_API_KEY", "").strip()
    base_url = cfg.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/")
    model = cfg.get("DEEPSEEK_MODEL", "deepseek-chat")

    if not api_key:
        return {
            "status": "not_configured",
            "provider": "deepseek",
            "model": model,
            "content": "",
            "message": (
                "DeepSeek API key is not configured in backend environment. "
                "All quantitative MIR analysis works offline; open Settings to configure DEEPSEEK_API_KEY if you want AI-assisted interpretation."
            ),
        }

    evidence_payload = {
        "task": task,
        "trackA": track_a_summary,
        "trackB": track_b_summary,
        "similarity": similarity_summary,
        "lyricsA": lyrics_a[:2500] if lyrics_a else None,
        "lyricsB": lyrics_b[:2500] if lyrics_b else None,
    }

    lang_instruction = (
        "Respond in Simplified Chinese (简体中文)."
        if target_language.startswith("zh")
        else "Respond in clear academic English."
    )

    system_prompt = (
        "You are an East Asian Popular Music research assistant working inside Melody Lab. "
        "You MUST strictly ground your answer in the structured Python MIR JSON evidence provided. "
        "NEVER fabricate BPMs, keys, notes, chords, similarity scores, or historical citations that are not in the input. "
        "Structure your response clearly into three sections: "
        "1) Observed Evidence (only facts directly present in the MIR/lyric data), "
        "2) Musicological & Cultural Interpretation (clearly labeled as analytical hypothesis), and "
        "3) Uncertainties & Methodological Limits. "
        f"{lang_instruction}"
    )

    user_prompt = (
        f"Task: {task}\n"
        + (f"User question: {custom_prompt}\n" if custom_prompt else "")
        + "Structured Evidence JSON:\n"
        + json.dumps(evidence_payload, ensure_ascii=False, indent=2)
    )

    try:
        resp = httpx.post(
            f"{base_url}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.3,
            },
            timeout=60.0,
        )
        resp.raise_for_status()
        data = resp.json()
        text = data["choices"][0]["message"]["content"]
        return {
            "status": "ok",
            "provider": "deepseek",
            "model": model,
            "content": text,
            "message": "Generated evidence-grounded interpretation via DeepSeek API.",
        }
    except Exception as exc:
        return {
            "status": "error",
            "provider": "deepseek",
            "model": model,
            "content": "",
            "message": f"DeepSeek API request failed: {exc}",
        }
