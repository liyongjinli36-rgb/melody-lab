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


def detect_lyrics_language(text: str) -> Dict[str, Any]:
    """
    Detects unambiguous writing systems in lyric text without over-claiming.
    Han characters alone NEVER infer Cantonese vs Mandarin.
    """
    clean = (text or "").strip()
    if not clean:
        return {"detectedCode": "unknown", "confidence": "none", "note": "No lyric text provided."}

    has_kana = any("\u3040" <= c <= "\u30ff" for c in clean)
    has_hangul = any("\uac00" <= c <= "\ud7af" for c in clean)
    has_thai = any("\u0e00" <= c <= "\u0e7f" for c in clean)
    has_han = any("\u4e00" <= c <= "\u9fff" for c in clean)
    has_latin = any("a" <= c.lower() <= "z" for c in clean)
    has_vi_marks = any(c in "ăâđêôơưĂÂĐÊÔƠƯáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ" for c in clean)

    if has_kana and has_latin:
        return {"detectedCode": "multilingual", "confidence": "script", "note": "Contains Japanese Kana + Latin script."}
    if has_kana:
        return {"detectedCode": "ja", "confidence": "script", "note": "Contains Japanese Hiragana/Katakana."}
    if has_hangul and has_latin:
        return {"detectedCode": "multilingual", "confidence": "script", "note": "Contains Korean Hangul + Latin script."}
    if has_hangul:
        return {"detectedCode": "ko", "confidence": "script", "note": "Contains Korean Hangul."}
    if has_thai:
        return {"detectedCode": "th", "confidence": "script", "note": "Contains Thai script."}
    if has_vi_marks:
        return {"detectedCode": "vi", "confidence": "script", "note": "Contains Vietnamese diacritics."}
    if has_han and has_latin:
        return {"detectedCode": "multilingual", "confidence": "ambiguous", "note": "Contains CJK Han characters and Latin text; select Mandarin or Cantonese explicitly."}
    if has_han:
        return {
            "detectedCode": "unknown",
            "confidence": "ambiguous",
            "note": "Contains Han characters (shared by Mandarin, Cantonese, and Japanese). Please confirm exact vocal language manually.",
        }
    return {"detectedCode": "unknown", "confidence": "ambiguous", "note": "Latin/alphabetic script detected (shared across English, Spanish, French, etc.). Please confirm exact language."}


def compare_lyrics_semantics(
    lyrics_a: Optional[Dict[str, Any]],
    lyrics_b: Optional[Dict[str, Any]],
    lang_a: str = "unknown",
    lang_b: str = "unknown",
) -> Dict[str, Any]:
    """
    Optional multilingual embedding comparison + phrase alignment scaffold.
    Never treats cosine similarity as '% identical meaning', and never computes character Jaccard overlap.
    """
    txt_a = (lyrics_a or {}).get("text", "").strip()
    txt_b = (lyrics_b or {}).get("text", "").strip()
    if not txt_a or not txt_b:
        return {
            "status": "missing_lyrics",
            "semanticSimilarity": None,
            "modelUsed": None,
            "phrasePairs": [],
            "note": "Provide or proofread lyrics for both tracks to evaluate cross-lingual themes and phrase pairs.",
            "disclaimer": "Acoustic alignment and lyric comparison remain independent.",
        }

    lines_a = [l for l in ((lyrics_a or {}).get("lines") or []) if l.get("text")]
    lines_b = [l for l in ((lyrics_b or {}).get("lines") or []) if l.get("text")]
    if not lines_a:
        lines_a = [{"timeSec": None, "text": r.strip()} for r in txt_a.splitlines() if r.strip()]
    if not lines_b:
        lines_b = [{"timeSec": None, "text": r.strip()} for r in txt_b.splitlines() if r.strip()]

    max_pairs = min(len(lines_a), len(lines_b), 24)
    phrase_pairs: List[Dict[str, Any]] = []
    for idx in range(max_pairs):
        phrase_pairs.append(
            {
                "index": idx + 1,
                "timeA": lines_a[idx].get("timeSec"),
                "textA": lines_a[idx]["text"],
                "timeB": lines_b[idx].get("timeSec"),
                "textB": lines_b[idx]["text"],
                "semanticCosine": None,
            }
        )

    if importlib.util.find_spec("sentence_transformers") is None:
        return {
            "status": "embedding_model_not_installed",
            "semanticSimilarity": None,
            "modelUsed": None,
            "languagesCompared": [lang_a, lang_b],
            "phrasePairs": phrase_pairs,
            "note": (
                "No local multilingual embedding model (e.g., BGE-M3 / multilingual-e5) is installed. "
                "Side-by-side lyric review and DeepSeek thematic interpretation remain available without fabricating a similarity score."
            ),
            "disclaimer": "Embedding cosine is intentionally withheld rather than falling back to invalid character/word overlap.",
        }

    # Optional sentence_transformers inference if user installed it locally
    import numpy as np
    from sentence_transformers import SentenceTransformer

    model_name = "intfloat/multilingual-e5-small"
    model = SentenceTransformer(model_name)
    vecs = model.encode([f"query: {txt_a[:1800]}", f"query: {txt_b[:1800]}"], normalize_embeddings=True)
    doc_cos = round(float(np.clip(np.dot(vecs[0], vecs[1]), -1.0, 1.0)), 3)

    if phrase_pairs:
        va = model.encode([f"query: {p['textA']}" for p in phrase_pairs], normalize_embeddings=True)
        vb = model.encode([f"query: {p['textB']}" for p in phrase_pairs], normalize_embeddings=True)
        for idx, p in enumerate(phrase_pairs):
            p["semanticCosine"] = round(float(np.clip(np.dot(va[idx], vb[idx]), -1.0, 1.0)), 3)

    return {
        "status": "computed",
        "semanticSimilarity": doc_cos,
        "modelUsed": model_name,
        "languagesCompared": [lang_a, lang_b],
        "phrasePairs": phrase_pairs,
        "note": f"Computed via {model_name} multilingual embedding cosine ({doc_cos:.3f}). Represents thematic proximity in vector space, NOT % identical translation.",
        "disclaimer": "Embedding cosine measures broad semantic neighborhood overlap, not literal word-for-word adaptation or historicity.",
    }
