"""
Two-Stage Music Alignment Engine:
  Stage 1: Robust Cover Song Identification (Serrà Qmax / Mutual k-NN CRP across 12 chromatic shifts)
           to locate shared musical sections independently of duration ratios or section ordering.
  Stage 2: High-resolution (10 fps = 0.10s) fair-weight constrained DTW inside each matched
           segment using CQT chroma + onset flux (+ separated vocal envelope when available) to
           produce accurate fine-grained time mappings without skip-frame path collapse.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import librosa
import numpy as np

from backend.services.csi import extract_chroma_frames, run_csi_analysis

PITCH_CLASSES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

# Fair Sakoe-Chiba / Itakura-style weights:
# Cost of crossing 1 unit in A and 1 unit in B via [1,1] (1.0) matches
# the Manhattan-normalized base weight of [2,1] or [1,2] (1.5 -> lightly penalized to 2.1 + 0.06
# so diagonal [1,1] wins on steady tempo and skip moves occur only when genuinely needed).
FAIR_STEP_SIGMA = np.array([[1, 1], [2, 1], [1, 2]])
FAIR_WEIGHTS_MUL = np.array([1.0, 2.1, 2.1], dtype=float)
FAIR_WEIGHTS_ADD = np.array([0.0, 0.06, 0.06], dtype=float)


def _pool_similarity_matrix(
    sim_mat: np.ndarray,
    times_rows: np.ndarray,
    times_cols: np.ndarray,
    max_rows: int = 44,
    max_cols: int = 44,
) -> Dict[str, Any]:
    """Pools a real frame similarity matrix into compact canvas-ready grids without distorting values."""
    r_len, c_len = sim_mat.shape
    if r_len == 0 or c_len == 0:
        return {"timesRow": [], "timesCol": [], "values": []}
    nr = min(max_rows, r_len)
    nc = min(max_cols, c_len)
    r_edges = np.linspace(0, r_len, nr + 1, dtype=int)
    c_edges = np.linspace(0, c_len, nc + 1, dtype=int)

    values: List[List[float]] = []
    row_times: List[float] = []
    col_times: List[float] = []
    for c in range(nc):
        c0, c1 = int(c_edges[c]), int(max(c_edges[c] + 1, c_edges[c + 1]))
        col_times.append(round(float(np.mean(times_cols[c0:c1])), 2))

    for r in range(nr):
        r0, r1 = int(r_edges[r]), int(max(r_edges[r] + 1, r_edges[r + 1]))
        row_times.append(round(float(np.mean(times_rows[r0:r1])), 2))
        row_vals: List[float] = []
        for c in range(nc):
            c0, c1 = int(c_edges[c]), int(max(c_edges[c] + 1, c_edges[c + 1]))
            block = sim_mat[r0:r1, c0:c1]
            row_vals.append(round(float(np.mean(block)), 3))
        values.append(row_vals)
    return {"timesRow": row_times, "timesCol": col_times, "values": values}


def _union_interval_duration(ranges: List[Tuple[float, float]]) -> float:
    if not ranges:
        return 0.0
    merged: List[List[float]] = []
    for s, e in sorted(ranges):
        if e <= s:
            continue
        if merged and s <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return sum(e - s for s, e in merged)


def _compute_unmatched_ranges(duration: float, matched_ranges: List[Tuple[float, float]]) -> List[Dict[str, float]]:
    if duration <= 0.1:
        return []
    merged: List[List[float]] = []
    for s, e in sorted(matched_ranges):
        if merged and s <= merged[-1][1] + 0.5:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    unmatched: List[Dict[str, float]] = []
    cur = 0.0
    for s, e in merged:
        if s - cur >= 3.0:
            unmatched.append({"startSec": round(cur, 2), "endSec": round(s, 2)})
        cur = max(cur, e)
    if duration - cur >= 3.0:
        unmatched.append({"startSec": round(cur, 2), "endSec": round(duration, 2)})
    return unmatched


def _align_segment_fine(
    audio_a_path: Path,
    audio_b_path: Path,
    seg: Dict[str, Any],
    best_shift: int,
    vocal_a_path: Optional[Path] = None,
    vocal_b_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """
    Stage-2 fine alignment inside a single matched segment using 10 fps (0.10s)
    CQT chroma + onset envelope (+ separated vocal onset flux when available)
    and fair-weight constrained DTW.
    """
    sr = 16000
    hop = 1600  # 10 fps = 0.10s frame precision
    start_a, end_a = float(seg["startA"]), float(seg["endA"])
    start_b, end_b = float(seg["startB"]), float(seg["endB"])
    dur_a = max(1.0, end_a - start_a)
    dur_b = max(1.0, end_b - start_b)

    ya, _ = librosa.load(str(audio_a_path), sr=sr, mono=True, offset=start_a, duration=dur_a)
    yb, _ = librosa.load(str(audio_b_path), sr=sr, mono=True, offset=start_b, duration=dur_b)
    if len(ya) < sr or len(yb) < sr:
        return {
            "fineTimeMap": [
                {"tA": round(start_a, 2), "tB": round(start_b, 2)},
                {"tA": round(end_a, 2), "tB": round(end_b, 2)},
            ],
            "fineDiagRatio": 1.0,
            "diag11": 0,
            "step21": 0,
            "step12": 0,
        }

    ca = librosa.feature.chroma_cqt(y=ya, sr=sr, hop_length=hop)
    cb = librosa.feature.chroma_cqt(y=yb, sr=sr, hop_length=hop)
    cb = np.roll(cb, shift=(12 + best_shift) % 12, axis=0)
    ca = ca / (np.linalg.norm(ca, axis=0, keepdims=True) + 1e-8)
    cb = cb / (np.linalg.norm(cb, axis=0, keepdims=True) + 1e-8)

    onset_src_a = ya
    onset_src_b = yb
    if vocal_a_path and vocal_a_path.exists() and vocal_b_path and vocal_b_path.exists():
        try:
            yva, _ = librosa.load(str(vocal_a_path), sr=sr, mono=True, offset=start_a, duration=dur_a)
            yvb, _ = librosa.load(str(vocal_b_path), sr=sr, mono=True, offset=start_b, duration=dur_b)
            if len(yva) > sr and len(yvb) > sr:
                onset_src_a = 0.55 * yva + 0.45 * ya[: len(yva)]
                onset_src_b = 0.55 * yvb + 0.45 * yb[: len(yvb)]
        except Exception:
            pass

    oa = librosa.onset.onset_strength(y=onset_src_a, sr=sr, hop_length=hop)
    ob = librosa.onset.onset_strength(y=onset_src_b, sr=sr, hop_length=hop)
    na = min(ca.shape[1], len(oa))
    nb = min(cb.shape[1], len(ob))
    ca, oa = ca[:, :na], oa[:na]
    cb, ob = cb[:, :nb], ob[:nb]

    if na < 6 or nb < 6:
        return {
            "fineTimeMap": [
                {"tA": round(start_a, 2), "tB": round(start_b, 2)},
                {"tA": round(end_a, 2), "tB": round(end_b, 2)},
            ],
            "fineDiagRatio": 1.0,
            "diag11": 0,
            "step21": 0,
            "step12": 0,
        }

    oa_norm = oa / (np.max(oa) + 1e-6)
    ob_norm = ob / (np.max(ob) + 1e-6)
    chroma_cost = 1.0 - np.clip(ca.T @ cb, 0.0, 1.0)
    onset_cost = np.abs(oa_norm[:, None] - ob_norm[None, :])
    cost_mat = 0.84 * chroma_cost + 0.16 * onset_cost

    _, wp = librosa.sequence.dtw(
        C=cost_mat,
        step_sizes_sigma=FAIR_STEP_SIGMA,
        weights_mul=FAIR_WEIGHTS_MUL,
        weights_add=FAIR_WEIGHTS_ADD,
        subseq=False,
    )
    pairs = [(int(i), int(j)) for i, j in reversed(wp)]

    d11 = d21 = d12 = 0
    for k in range(len(pairs) - 1):
        di = pairs[k + 1][0] - pairs[k][0]
        dj = pairs[k + 1][1] - pairs[k][1]
        if di == 1 and dj == 1:
            d11 += 1
        elif di == 2 and dj == 1:
            d21 += 1
        elif di == 1 and dj == 2:
            d12 += 1

    ta_grid = start_a + (np.arange(na) * (hop / sr))
    tb_grid = start_b + (np.arange(nb) * (hop / sr))

    stride = max(1, len(pairs) // max(20, int(dur_a * 4)))  # ~0.25s stored knots cleanly
    fine_map = [
        {"tA": round(float(ta_grid[i]), 2), "tB": round(float(tb_grid[j]), 2)}
        for i, j in pairs[::stride]
    ]
    last_i, last_j = pairs[-1]
    if not fine_map or fine_map[-1]["tA"] < round(float(ta_grid[last_i]), 2):
        fine_map.append({"tA": round(float(ta_grid[last_i]), 2), "tB": round(float(tb_grid[last_j]), 2)})

    fine_chroma = float(np.mean([1.0 - chroma_cost[i, j] for i, j in pairs]))
    return {
        "fineTimeMap": fine_map,
        "fineChromaScore": round(fine_chroma, 3),
        "fineDiagRatio": round(d11 / max(1, d11 + d21 + d12), 3),
        "diag11": d11,
        "step21": d21,
        "step12": d12,
    }


def align_audio_tracks(
    audio_a_path: Path,
    audio_b_path: Path,
    vocal_a_path: Optional[Path] = None,
    vocal_b_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """
    Two-stage music alignment & cover identification:
      1. Coarse CSI stage (Serrà Qmax / Mutual k-NN CRP / OTI) finds transposition & matched local sections.
      2. Fine alignment stage (0.10s CQT + onset + fair DTW weights) builds independent fineTimeMaps per section.
    """
    ch_a, t_a, _, dur_a = extract_chroma_frames(audio_a_path)
    ch_b, t_b, _, dur_b = extract_chroma_frames(audio_b_path)

    csi = run_csi_analysis(
        audio_a_path,
        audio_b_path,
        ch_a=ch_a,
        t_a=t_a,
        dur_a=dur_a,
        ch_b=ch_b,
        t_b=t_b,
        dur_b=dur_b,
    )

    best_shift = int(csi["bestShiftSemitones"])
    csi_status = csi["csiStatus"]
    coarse_segments = csi["segments"]

    # Stage 2: High-resolution fine alignment per matched segment
    matched_segments: List[Dict[str, Any]] = []
    fine_d11 = fine_d21 = fine_d12 = 0
    for seg in coarse_segments:
        fine = _align_segment_fine(
            audio_a_path,
            audio_b_path,
            seg,
            best_shift,
            vocal_a_path=vocal_a_path,
            vocal_b_path=vocal_b_path,
        )
        fine_d11 += fine["diag11"]
        fine_d21 += fine["step21"]
        fine_d12 += fine["step12"]
        seg_clean = {k: v for k, v in seg.items() if k != "coarsePairs"}
        seg_clean["fineTimeMap"] = fine["fineTimeMap"]
        seg_clean["fineDiagRatio"] = fine["fineDiagRatio"]
        if "fineChromaScore" in fine:
            seg_clean["fineChromaScore"] = fine["fineChromaScore"]
        matched_segments.append(seg_clean)

    # Separate non-overlapping duration coverage A vs B
    matched_dur_a = _union_interval_duration([(s["startA"], s["endA"]) for s in matched_segments])
    matched_dur_b = _union_interval_duration([(s["startB"], s["endB"]) for s in matched_segments])
    coverage_a = round(min(1.0, matched_dur_a / max(1.0, dur_a)), 3)
    coverage_b = round(min(1.0, matched_dur_b / max(1.0, dur_b)), 3)

    mean_matched_chroma = (
        round(
            float(
                sum(s["chromaScore"] * s["durationA"] for s in matched_segments)
                / max(1.0, sum(s["durationA"] for s in matched_segments))
            ),
            3,
        )
        if matched_segments
        else 0.0
    )

    # Global representative timeMap built from concatenated primary sorted fineTimeMaps
    # (Segment-scoped melody & harmony evaluation uses each segment's own `fineTimeMap`)
    global_time_map: List[Dict[str, float]] = []
    last_ta_global = -1.0
    for seg in sorted(matched_segments, key=lambda x: x["startA"]):
        if seg["startA"] <= last_ta_global - 1.0:
            # Skip overlapping repeat occurrences when building A->B global playback cursor
            continue
        for pt in seg.get("fineTimeMap", []):
            if pt["tA"] > last_ta_global:
                global_time_map.append(pt)
                last_ta_global = pt["tA"]

    # Phrase windows (~16s audition slices) preserving repeated one-to-many chorus links
    phrase_windows: List[Dict[str, Any]] = []
    for seg in matched_segments:
        fmap = seg.get("fineTimeMap", [])
        if seg["durationA"] <= 24.0:
            phrase_windows.append(
                {
                    "id": f"phr_{len(phrase_windows) + 1}",
                    "label": seg["label"],
                    "occurrenceIndex": seg.get("occurrenceIndex", 1),
                    "startA": seg["startA"],
                    "endA": seg["endA"],
                    "startB": seg["startB"],
                    "endB": seg["endB"],
                    "durationA": seg["durationA"],
                    "durationB": seg["durationB"],
                    "chromaScore": seg["chromaScore"],
                    "manual": False,
                }
            )
        else:
            cur_a = seg["startA"]
            while cur_a + 8.0 < seg["endA"]:
                end_a = min(seg["endA"], cur_a + 16.0)
                if seg["endA"] - end_a < 6.0:
                    end_a = seg["endA"]
                sb = _interp_b(cur_a, fmap, seg["startB"])
                eb = _interp_b(end_a, fmap, seg["endB"])
                if eb - sb >= 5.0:
                    phrase_windows.append(
                        {
                            "id": f"phr_{len(phrase_windows) + 1}",
                            "label": f"Phrase {len(phrase_windows) + 1}" + (f" (#{seg.get('occurrenceIndex', 1)})" if seg.get("occurrenceIndex", 1) > 1 else ""),
                            "occurrenceIndex": seg.get("occurrenceIndex", 1),
                            "startA": round(cur_a, 2),
                            "endA": round(end_a, 2),
                            "startB": round(sb, 2),
                            "endB": round(eb, 2),
                            "durationA": round(end_a - cur_a, 2),
                            "durationB": round(eb - sb, 2),
                            "chromaScore": seg["chromaScore"],
                            "manual": False,
                        }
                    )
                if end_a >= seg["endA"]:
                    break
                cur_a = end_a

    # Matrices from real 2.5 fps CQT chroma (with optimal shift applied to B for Cross-Similarity)
    ch_b_rolled = csi.get("chBRolled", np.roll(ch_b, shift=(12 + best_shift) % 12, axis=0))
    cross_mat = np.clip(ch_a.T @ ch_b_rolled, 0.0, 1.0)
    ssm_a = np.clip(ch_a.T @ ch_a, 0.0, 1.0)
    ssm_b = np.clip(ch_b.T @ ch_b, 0.0, 1.0)
    cross_matrix_pooled = _pool_similarity_matrix(cross_mat, t_a, t_b, max_rows=46, max_cols=46)
    ssm_a_pooled = _pool_similarity_matrix(ssm_a, t_a, t_a, max_rows=36, max_cols=36)
    ssm_b_pooled = _pool_similarity_matrix(ssm_b, t_b, t_b, max_rows=36, max_cols=36)

    unmatched_a = _compute_unmatched_ranges(dur_a, [(s["startA"], s["endA"]) for s in matched_segments])
    unmatched_b = _compute_unmatched_ranges(dur_b, [(s["startB"], s["endB"]) for s in matched_segments])

    # Local chroma curve sampled every ~3.6s along Track A using best segment correspondence at that moment
    local_curve: List[Dict[str, Any]] = []
    step_sec = 3.6
    cur = 0.0
    while cur < dur_a:
        covering_segs = [s for s in matched_segments if s["startA"] <= cur <= s["endA"]]
        if covering_segs:
            best_seg = max(covering_segs, key=lambda x: x["chromaScore"])
            tb_val = _interp_b(cur, best_seg.get("fineTimeMap", []), best_seg["startB"])
            idx_a = int(np.argmin(np.abs(t_a - cur)))
            idx_b = int(np.argmin(np.abs(t_b - tb_val)))
            c_sim = float(cross_mat[idx_a, idx_b])
            in_seg = True
        else:
            tb_val = round(min(dur_b, cur), 2)
            c_sim = 0.0
            in_seg = False
        local_curve.append(
            {
                "tA": round(cur, 2),
                "tB": round(tb_val, 2),
                "chromaSim": round(c_sim, 3),
                "inMatchedSegment": in_seg,
            }
        )
        cur += step_sec

    if csi_status == "strong_shared_material" and matched_segments:
        quality = "strong"
    elif csi_status == "partial_shared_material" and matched_segments:
        quality = "partial"
    else:
        quality = "weak"

    sorted_q = sorted((s["qmaxNorm"] for s in csi["shiftScores"]), reverse=True)
    shift_margin = round(sorted_q[0] - sorted_q[1], 4) if len(sorted_q) > 1 else 0.0
    fine_tot = fine_d11 + fine_d21 + fine_d12

    return {
        "bestShiftSemitones": best_shift,
        "bestShiftNote": (
            f"Track B shifted by {best_shift:+d} semitones aligns best under Serrà Qmax CSI."
            if best_shift != 0
            else "Track A and Track B align best at 0 semitones difference (same pitch center)."
        ),
        "bestShiftScore": round(float(csi["qmaxNorm"]), 4),
        "shiftMargin": shift_margin,
        "shiftScores": csi["shiftScores"],
        "csiSummary": {
            "method": "Serrà (2009) Mutual k-NN CRP + Smith-Waterman Qmax (m=7 delay-embedded CQT) + 0.10s Fair-Weight Fine DTW",
            "otiShift": csi["otiShift"],
            "qmax": csi["qmax"],
            "qmaxNorm": csi["qmaxNorm"],
            "shiftZScore": csi["shiftZScore"],
            "csiStatus": csi_status,
        },
        "pathDiagnostics": {
            **csi["diagStats"],
            "fineDiag11Steps": fine_d11,
            "fineStep21Steps": fine_d21,
            "fineStep12Steps": fine_d12,
            "fineDiagRatio": round(fine_d11 / max(1, fine_tot), 3),
        },
        "matchedSegments": matched_segments,
        "phraseWindows": phrase_windows,
        "unmatchedSegmentsA": unmatched_a,
        "unmatchedSegmentsB": unmatched_b,
        "timeMap": global_time_map,
        "localSimilarityCurve": local_curve,
        "crossSimilarityMatrix": cross_matrix_pooled,
        "selfSimilarityA": ssm_a_pooled,
        "selfSimilarityB": ssm_b_pooled,
        "matchedDurationA": round(matched_dur_a, 2),
        "matchedDurationB": round(matched_dur_b, 2),
        "coverageA": coverage_a,
        "coverageB": coverage_b,
        "meanMatchedChroma": mean_matched_chroma,
        "alignmentQuality": quality,
        "limitations": (
            "Stage 1 identifies shared musical sections via delay-embedded CRP + Smith-Waterman (independent of total length or Chorus repeats); "
            "Stage 2 aligns each matched section at 0.10s resolution. Coverage A/B measures matched duration %, not song relatedness."
        ),
    }


def _interp_b(time_a: float, fmap: List[Dict[str, float]], fallback: float = 0.0) -> float:
    if not fmap:
        return fallback
    if time_a <= fmap[0]["tA"]:
        return float(fmap[0]["tB"])
    if time_a >= fmap[-1]["tA"]:
        return float(fmap[-1]["tB"])
    for i in range(len(fmap) - 1):
        p0, p1 = fmap[i], fmap[i + 1]
        if p0["tA"] <= time_a <= p1["tA"]:
            span = max(1e-5, p1["tA"] - p0["tA"])
            return float(p0["tB"] + ((time_a - p0["tA"]) / span) * (p1["tB"] - p0["tB"]))
    return fallback
