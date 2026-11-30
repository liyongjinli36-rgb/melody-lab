from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

import librosa
import numpy as np


def _cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    na = float(np.linalg.norm(a))
    nb = float(np.linalg.norm(b))
    if na < 1e-8 or nb < 1e-8:
        return 0.0
    return float(max(0.0, min(1.0, np.dot(a, b) / (na * nb))))


def _levenshtein_similarity(seq_a: List[str], seq_b: List[str]) -> float:
    if not seq_a or not seq_b:
        return 0.0
    n, m = len(seq_a), len(seq_b)
    dp = list(range(m + 1))
    for i in range(1, n + 1):
        prev = dp[0]
        dp[0] = i
        for j in range(1, m + 1):
            cur = dp[j]
            cost = 0 if seq_a[i - 1] == seq_b[j - 1] else 1
            dp[j] = min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
            prev = cur
    dist = dp[m]
    return float(max(0.0, 1.0 - dist / max(n, m)))


def _dtw_melody_similarity(mel_a: Dict[str, Any], mel_b: Dict[str, Any]) -> Dict[str, Any]:
    """
    Computes transposition-invariant, time-warping-tolerant melodic similarity
    using key-normalized F0 contour DTW (and octave-centered pitch classes).
    """
    seq_a = [pt["normMidi"] for pt in mel_a.get("f0Series", []) if pt.get("normMidi") is not None]
    seq_b = [pt["normMidi"] for pt in mel_b.get("f0Series", []) if pt.get("normMidi") is not None]

    if len(seq_a) < 4 or len(seq_b) < 4:
        return {
            "score": None,
            "status": "insufficient_signal",
            "detail": "Not enough voiced melody frames in one or both tracks for reliable DTW alignment.",
        }

    arr_a = np.array(seq_a, dtype=float)
    arr_b = np.array(seq_b, dtype=float)

    # Center octaves around tonic median so male/female octave transpositions align fairly
    arr_a = arr_a - np.round(np.median(arr_a) / 12.0) * 12.0
    arr_b = arr_b - np.round(np.median(arr_b) / 12.0) * 12.0

    # Downsample if very long
    if len(arr_a) > 180:
        arr_a = arr_a[np.linspace(0, len(arr_a) - 1, 180, dtype=int)]
    if len(arr_b) > 180:
        arr_b = arr_b[np.linspace(0, len(arr_b) - 1, 180, dtype=int)]

    D, wp = librosa.sequence.dtw(
        X=arr_a[None, :],
        Y=arr_b[None, :],
        metric="euclidean",
        band_rad=0.25,
    )
    path_cost = float(D[-1, -1]) / max(1, len(wp))
    # Map average semitone deviation to (0, 1] similarity
    sim = float(np.exp(-0.28 * path_cost))

    return {
        "score": round(sim, 3),
        "meanSemitoneDeviation": round(path_cost, 3),
        "status": "computed",
        "detail": f"Mean aligned contour deviation: {path_cost:.2f} semitones over {len(wp)} DTW steps.",
    }


def _lexical_lyric_similarity(text_a: Optional[str], text_b: Optional[str]) -> Dict[str, Any]:
    if not text_a or not text_b or not text_a.strip() or not text_b.strip():
        return {
            "score": None,
            "status": "not_provided",
            "detail": "Provide or transcribe lyrics for both tracks to compute textual overlap.",
        }

    def tokens(txt: str) -> set[str]:
        # Support CJK characters & Latin words
        cjk = set(re.findall(r"[\u4e00-\u9fff\u3040-\u30ff]", txt))
        words = set(re.findall(r"[a-zA-Z]{2,}", txt.lower()))
        return cjk | words

    ta = tokens(text_a)
    tb = tokens(text_b)
    if not ta or not tb:
        return {"score": 0.0, "status": "computed", "detail": "No comparable tokens found."}

    jaccard = len(ta & tb) / len(ta | tb)
    return {
        "score": round(float(jaccard), 3),
        "status": "computed",
        "detail": f"Token-level Jaccard overlap across {len(ta | tb)} unique CJK/lexical tokens (semantic translation requires AI comparison).",
    }


def compute_pairwise_similarity(
    track_a: Dict[str, Any],
    track_b: Dict[str, Any],
    lyrics_a: Optional[str] = None,
    lyrics_b: Optional[str] = None,
) -> Dict[str, Any]:
    feat_a = track_a["features"]
    feat_b = track_b["features"]
    mel_a = track_a["melody"]
    mel_b = track_b["melody"]
    harm_a = track_a["harmony"]
    harm_b = track_b["harmony"]

    mel_res = _dtw_melody_similarity(mel_a, mel_b)

    chroma_a = np.array(harm_a["normalizedChroma"], dtype=float)
    chroma_b = np.array(harm_b["normalizedChroma"], dtype=float)
    harmonic_sim = round(_cosine_sim(chroma_a, chroma_b), 3)

    romans_a = [c["roman"] for c in harm_a.get("chords", [])]
    romans_b = [c["roman"] for c in harm_b.get("chords", [])]
    chord_seq_sim = round(_levenshtein_similarity(romans_a, romans_b), 3)

    # Rhythmic similarity: tempo ratio + tempogram cosine
    bpm_a = max(1.0, float(feat_a["bpm"]))
    bpm_b = max(1.0, float(feat_b["bpm"]))
    ratio = min(bpm_a, bpm_b) / max(bpm_a, bpm_b)
    # Check half/double-time tolerance subtly without hiding true difference
    tempo_sim = _cosine_sim(
        np.array(feat_a.get("tempogramVector", [1.0]), dtype=float),
        np.array(feat_b.get("tempogramVector", [1.0]), dtype=float),
    )
    rhythmic_sim = round(0.55 * tempo_sim + 0.45 * ratio, 3)

    # Timbral similarity: MFCC cosine
    mfcc_a = np.array(feat_a["mfccMean"], dtype=float)
    mfcc_b = np.array(feat_b["mfccMean"], dtype=float)
    timbre_sim = round(_cosine_sim(mfcc_a, mfcc_b), 3)

    # Structural similarity: normalized section count & duration balance
    sec_a = feat_a.get("sections", [])
    sec_b = feat_b.get("sections", [])
    count_sim = min(len(sec_a), len(sec_b)) / max(1, max(len(sec_a), len(sec_b)))
    dur_a = max(0.1, float(feat_a["durationSec"]))
    dur_b = max(0.1, float(feat_b["durationSec"]))
    dur_sim = min(dur_a, dur_b) / max(dur_a, dur_b)
    structural_sim = round(0.6 * count_sim + 0.4 * dur_sim, 3)

    lyric_res = _lexical_lyric_similarity(lyrics_a, lyrics_b)

    mel_score = mel_res["score"]
    unrelated_warning = False
    if mel_score is not None and (mel_score < 0.55 or (mel_score < 0.72 and chord_seq_sim < 0.45)):
        unrelated_warning = True
    elif mel_score is None and harmonic_sim < 0.65:
        unrelated_warning = True

    dimensions = [
        {
            "id": "melodic",
            "nameEn": "Melodic Contour Similarity",
            "nameZh": "旋律轮廓相似度",
            "score": mel_score,
            "status": mel_res["status"],
            "definition": "Key-normalized F0 pitch contour alignment tolerant to transposition and moderate tempo scaling.",
            "method": "pYIN F0 extraction -> tonic normalization & octave centering -> Euclidean Dynamic Time Warping (DTW).",
            "scope": mel_res["detail"],
            "limitations": "Polyphonic mixes without Demucs vocal isolation can introduce accompaniment pitch noise into F0 tracking.",
        },
        {
            "id": "harmonic",
            "nameEn": "Harmonic Chroma Similarity",
            "nameZh": "和声色度相似度",
            "score": harmonic_sim,
            "status": "computed",
            "definition": "Cosine similarity between tonic-normalized 12-pitch-class energy distributions.",
            "method": "12-bin CQT Chroma rolled to detected tonic -> L2 cosine similarity.",
            "scope": "Global harmonic pitch-class profile across full track.",
            "limitations": "Measures aggregate pitch-class distribution rather than temporal chord order.",
        },
        {
            "id": "chord_sequence",
            "nameEn": "Chord Sequence Match",
            "nameZh": "和弦序列匹配度",
            "score": chord_seq_sim,
            "status": "computed",
            "definition": "Sequential agreement of Roman-numeral chord progressions normalized by key.",
            "method": "Beat-synchronous triad/7th template matching -> normalized Levenshtein similarity on Roman numeral symbols.",
            "scope": f"{len(romans_a)} vs {len(romans_b)} chord segments.",
            "limitations": "Sensitive to key estimation accuracy and differing song durations or repeated choruses.",
        },
        {
            "id": "rhythmic",
            "nameEn": "Rhythmic & Tempo Similarity",
            "nameZh": "节奏与律动相似度",
            "score": rhythmic_sim,
            "status": "computed",
            "definition": "Combined proximity of onset tempogram periodicity and BPM ratio.",
            "method": "Onset-strength tempogram cosine similarity blended with min/max BPM ratio.",
            "scope": f"{bpm_a:.1f} BPM vs {bpm_b:.1f} BPM.",
            "limitations": "Does not separately model drum timbre or syncopated swing micro-timing.",
        },
        {
            "id": "timbral",
            "nameEn": "Timbral Feature Proximity",
            "nameZh": "音色特征接近度",
            "score": timbre_sim,
            "status": "computed",
            "definition": "Spectral envelope and instrumentation texture similarity.",
            "method": "20-coefficient MFCC mean vector cosine similarity.",
            "scope": "Full working mix spectral envelope.",
            "limitations": "Influenced by mastering EQ, loudness compression, and recording era.",
        },
        {
            "id": "structural",
            "nameEn": "Macro Structural Similarity",
            "nameZh": "曲式结构相似度",
            "score": structural_sim,
            "status": "computed",
            "definition": "Alignment in candidate section count and overall duration proportion.",
            "method": "Novelty-based segment boundary count ratio and duration ratio.",
            "scope": f"{len(sec_a)} vs {len(sec_b)} detected structural segments.",
            "limitations": "Unsupervised novelty detection approximates structural boundaries without semantic chorus labels.",
        },
        {
            "id": "lyrical",
            "nameEn": "Lyrical Token Overlap",
            "nameZh": "歌词字词重合度",
            "score": lyric_res["score"],
            "status": lyric_res["status"],
            "definition": "Surface lexical overlap across provided or transcribed lyrics.",
            "method": "CJK character & word-token Jaccard similarity.",
            "scope": lyric_res["detail"],
            "limitations": "Cross-language adaptations (e.g., Japanese to Cantonese) intentionally rewrite lyrics; use DeepSeek thematic analysis for semantic comparison.",
        },
    ]

    return {
        "policyNote": "Each acoustic and textual metric is reported independently. No unweighted 'overall song similarity' composite score is fabricated.",
        "unrelatedWarning": unrelated_warning,
        "unrelatedMessage": (
            "Low melodic and harmonic sequence alignment detected. These tracks appear musically unrelated; do not infer adaptation or derivation from these scores."
            if unrelated_warning
            else None
        ),
        "dimensions": dimensions,
    }
