from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np

PITCH_CLASSES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


def _extract_chroma_frames(audio_path: Path, sr: int = 16000, hop_length: int = 6400) -> Tuple[np.ndarray, np.ndarray, np.ndarray, float]:
    """
    Extracts smoothed 12-bin L2-normalized CQT chroma at 2.5 fps (0.4s/frame)
    along with frame timestamps and RMS energy mask.
    """
    y, _ = librosa.load(str(audio_path), sr=sr, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop_length)
    rms = librosa.feature.rms(y=y, hop_length=hop_length)[0]

    # Temporal smoothing (3 frames = 1.2s) stabilizes harmonic alignment against transients
    kernel = np.array([0.25, 0.5, 0.25], dtype=float)
    chroma_sm = np.vstack([np.convolve(chroma[i], kernel, mode="same") for i in range(12)])

    norms = np.linalg.norm(chroma_sm, axis=0, keepdims=True) + 1e-8
    chroma_unit = chroma_sm / norms

    n_frames = min(chroma_unit.shape[1], len(rms))
    times = librosa.frames_to_time(np.arange(n_frames), sr=sr, hop_length=hop_length)
    return chroma_unit[:, :n_frames], times, rms[:n_frames], duration


def _signed_shift(shift: int) -> int:
    s = shift % 12
    return s - 12 if s > 6 else s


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
        return {"rows": [], "cols": [], "values": []}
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


def align_audio_tracks(audio_a_path: Path, audio_b_path: Path) -> Dict[str, Any]:
    """
    Performs transposition-invariant music alignment across all 12 chromatic shifts
    using CQT chroma cosine distance + constrained DTW (supports subsequence clips).
    Identifies contiguous high-confidence matched phrase segments without forcing
    unrelated songs into fake alignment.
    """
    ch_a, t_a, rms_a, dur_a = _extract_chroma_frames(audio_a_path)
    ch_b, t_b, rms_b, dur_b = _extract_chroma_frames(audio_b_path)

    if ch_a.shape[1] < 6 or ch_b.shape[1] < 6:
        return {
            "bestShiftSemitones": 0,
            "bestShiftScore": 0.0,
            "shiftMargin": 0.0,
            "shiftScores": [],
            "matchedSegments": [],
            "phraseWindows": [],
            "unmatchedSegmentsA": [],
            "unmatchedSegmentsB": [],
            "timeMap": [],
            "localSimilarityCurve": [],
            "crossSimilarityMatrix": {"timesRow": [], "timesCol": [], "values": []},
            "selfSimilarityA": {"timesRow": [], "timesCol": [], "values": []},
            "selfSimilarityB": {"timesRow": [], "timesCol": [], "values": []},
            "matchedDurationA": 0.0,
            "matchedDurationB": 0.0,
            "coverageA": 0.0,
            "coverageB": 0.0,
            "meanMatchedChroma": 0.0,
            "alignmentQuality": "weak",
            "limitations": "Audio duration too short for reliable structural/harmonic alignment.",
        }

    # Active non-silent thresholds (10% of median active RMS)
    med_a = float(np.median(rms_a[rms_a > 1e-5])) if np.any(rms_a > 1e-5) else 0.0
    med_b = float(np.median(rms_b[rms_b > 1e-5])) if np.any(rms_b > 1e-5) else 0.0
    active_a = rms_a > (0.12 * med_a)
    active_b = rms_b > (0.12 * med_b)

    # Support subsequence matching when one audio clip is substantially shorter (< 0.7x)
    len_ratio = min(dur_a, dur_b) / max(0.1, max(dur_a, dur_b))
    use_subseq = len_ratio < 0.72
    swap_for_subseq = use_subseq and (ch_a.shape[1] > ch_b.shape[1])

    shift_results: List[Dict[str, Any]] = []
    best_entry: Dict[str, Any] | None = None

    step_sigma = np.array([[1, 1], [2, 1], [1, 2]])

    for shift in range(12):
        # Rolling ch_b upward by `shift` brings Track B into Track A's pitch space:
        # Pitch_B + signed_shift(shift) == Pitch_A
        ch_b_rolled = np.roll(ch_b, shift=shift, axis=0)

        if swap_for_subseq:
            # Query = ch_b_rolled (shorter), Reference = ch_a (longer)
            sim_mat = np.clip(ch_b_rolled.T @ ch_a, 0.0, 1.0)
            cost_mat = 1.0 - sim_mat
            D, wp = librosa.sequence.dtw(C=cost_mat, step_sizes_sigma=step_sigma, subseq=True)
            # wp is list of (idx_b, idx_a) in reverse chronological order
            pairs = [(int(a_i), int(b_i)) for b_i, a_i in reversed(wp)]
        else:
            sim_mat = np.clip(ch_a.T @ ch_b_rolled, 0.0, 1.0)
            cost_mat = 1.0 - sim_mat
            D, wp = librosa.sequence.dtw(C=cost_mat, step_sizes_sigma=step_sigma, subseq=use_subseq)
            pairs = [(int(a_i), int(b_i)) for a_i, b_i in reversed(wp)]

        path_sims = np.array(
            [float(np.dot(ch_a[:, i], ch_b_rolled[:, j])) for i, j in pairs],
            dtype=float,
        )
        # Weight by active frames
        valid_mask = np.array([bool(active_a[i] and active_b[j]) for i, j in pairs], dtype=bool)
        if np.any(valid_mask):
            mean_sim = float(np.mean(path_sims[valid_mask]))
            # Emphasize strong phrase regions (top 50% active frames) for transposition discrimination
            top_k = max(1, int(np.sum(valid_mask) * 0.5))
            peak_sim = float(np.mean(np.sort(path_sims[valid_mask])[-top_k:]))
        else:
            mean_sim = 0.0
            peak_sim = 0.0

        score_comb = 0.5 * mean_sim + 0.5 * peak_sim
        entry = {
            "shift": _signed_shift(shift),
            "meanPathChroma": round(mean_sim, 4),
            "peakPathChroma": round(peak_sim, 4),
            "score": round(score_comb, 4),
            "pairs": pairs,
            "pathSims": path_sims,
            "validMask": valid_mask,
        }
        shift_results.append(
            {
                "shiftSemitones": entry["shift"],
                "meanPathChroma": entry["meanPathChroma"],
                "peakPathChroma": entry["peakPathChroma"],
                "score": entry["score"],
            }
        )
        if best_entry is None or entry["score"] > best_entry["score"]:
            best_entry = entry

    assert best_entry is not None
    pairs = best_entry["pairs"]
    path_sims = best_entry["pathSims"]
    valid_mask = best_entry["validMask"]

    # Smooth path similarity over ~4.4s (11 frames at 2.5 fps) to find coherent musical phrases
    win = np.ones(11, dtype=float) / 11.0
    smooth_sims = np.convolve(path_sims, win, mode="same")

    # Also penalize pathological warping stretches (> 2.2x local slope) or silent intros/outros
    match_threshold = 0.78
    is_matched_step = (smooth_sims >= match_threshold) & valid_mask

    raw_segments: List[Tuple[int, int]] = []
    in_seg = False
    seg_start = 0
    for idx, ok in enumerate(is_matched_step):
        if ok and not in_seg:
            in_seg = True
            seg_start = idx
        elif not ok and in_seg:
            in_seg = False
            raw_segments.append((seg_start, idx - 1))
    if in_seg:
        raw_segments.append((seg_start, len(is_matched_step) - 1))

    # Merge tiny gaps <= 2.0s and keep segments >= 6.0s in Track A and Track B
    merged_segments: List[Tuple[int, int]] = []
    for s, e in raw_segments:
        if merged_segments:
            prev_s, prev_e = merged_segments[-1]
            gap_a = t_a[pairs[s][0]] - t_a[pairs[prev_e][0]]
            gap_b = t_b[pairs[s][1]] - t_b[pairs[prev_e][1]]
            if 0.0 <= gap_a <= 2.4 and 0.0 <= gap_b <= 2.4:
                merged_segments[-1] = (prev_s, e)
                continue
        merged_segments.append((s, e))

    matched_segments: List[Dict[str, Any]] = []
    for s_idx, e_idx in merged_segments:
        i0, j0 = pairs[s_idx]
        i1, j1 = pairs[e_idx]
        start_a, end_a = float(t_a[i0]), float(t_a[i1])
        start_b, end_b = float(t_b[j0]), float(t_b[j1])
        dur_seg_a = end_a - start_a
        dur_seg_b = end_b - start_b
        if dur_seg_a < 6.0 or dur_seg_b < 6.0:
            continue
        seg_ratio = dur_seg_a / max(0.1, dur_seg_b)
        if seg_ratio < 0.65 or seg_ratio > 1.55:
            continue
        seg_sim = float(np.mean(path_sims[s_idx : e_idx + 1]))
        matched_segments.append(
            {
                "id": f"seg_{len(matched_segments) + 1}",
                "label": f"Matched Phrase {len(matched_segments) + 1}",
                "startA": round(start_a, 2),
                "endA": round(end_a, 2),
                "startB": round(start_b, 2),
                "endB": round(end_b, 2),
                "durationA": round(dur_seg_a, 2),
                "durationB": round(dur_seg_b, 2),
                "chromaScore": round(seg_sim, 3),
                "manual": False,
            }
        )

    matched_dur_a = sum(s["durationA"] for s in matched_segments)
    matched_dur_b = sum(s["durationB"] for s in matched_segments)
    coverage_a = round(min(1.0, matched_dur_a / max(1.0, dur_a)), 3)
    coverage_b = round(min(1.0, matched_dur_b / max(1.0, dur_b)), 3)

    mean_matched_chroma = (
        round(
            float(
                sum(s["chromaScore"] * s["durationA"] for s in matched_segments)
                / max(1.0, matched_dur_a)
            ),
            3,
        )
        if matched_segments
        else round(best_entry["meanPathChroma"], 3)
    )

    # Measure how distinctly the winning transposition beats the second-best transposition
    sorted_shifts = sorted(shift_results, key=lambda x: x["score"], reverse=True)
    shift_margin = round(sorted_shifts[0]["score"] - sorted_shifts[1]["score"], 4) if len(sorted_shifts) > 1 else 0.0

    # Downsampled monotonic time map A -> B (every ~2s along warping path)
    stride = max(1, len(pairs) // 160)
    time_map = [
        {"tA": round(float(t_a[i]), 2), "tB": round(float(t_b[j]), 2)}
        for i, j in pairs[::stride]
    ]

    # Split long matched segments into ~16s auditionable phrase windows for player & remix
    phrase_windows: List[Dict[str, Any]] = []
    for seg in matched_segments:
        if seg["durationA"] <= 24.0:
            phrase_windows.append({**seg, "id": f"phr_{len(phrase_windows) + 1}", "label": f"Phrase {len(phrase_windows) + 1}"})
        else:
            # Slice into ~16s sub-phrases mapped via time_map
            cur_a = seg["startA"]
            while cur_a + 8.0 < seg["endA"]:
                end_a = min(seg["endA"], cur_a + 16.0)
                if seg["endA"] - end_a < 6.0:
                    end_a = seg["endA"]
                # Interpolate corresponding startB and endB from path pairs
                b_starts = [t_b[j] for i, j in pairs if t_a[i] >= cur_a]
                b_ends = [t_b[j] for i, j in pairs if t_a[i] <= end_a]
                if b_starts and b_ends:
                    sb = float(b_starts[0])
                    eb = float(b_ends[-1])
                    if eb - sb >= 6.0:
                        phrase_windows.append(
                            {
                                "id": f"phr_{len(phrase_windows) + 1}",
                                "label": f"Phrase {len(phrase_windows) + 1}",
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

    if matched_segments and (coverage_a >= 0.50 or coverage_b >= 0.50) and mean_matched_chroma >= 0.85:
        quality = "strong"
    elif matched_segments and (coverage_a >= 0.25 or coverage_b >= 0.25) and mean_matched_chroma >= 0.80:
        quality = "partial"
    else:
        quality = "weak"

    # Real cross-similarity & self-similarity matrices from CQT chroma (no synthetic patterns)
    best_raw_shift = (12 + int(best_entry["shift"])) % 12
    ch_b_best = np.roll(ch_b, shift=best_raw_shift, axis=0)
    cross_mat = np.clip(ch_a.T @ ch_b_best, 0.0, 1.0)
    ssm_a = np.clip(ch_a.T @ ch_a, 0.0, 1.0)
    ssm_b = np.clip(ch_b.T @ ch_b, 0.0, 1.0)

    cross_matrix_pooled = _pool_similarity_matrix(cross_mat, t_a, t_b, max_rows=46, max_cols=46)
    ssm_a_pooled = _pool_similarity_matrix(ssm_a, t_a, t_a, max_rows=36, max_cols=36)
    ssm_b_pooled = _pool_similarity_matrix(ssm_b, t_b, t_b, max_rows=36, max_cols=36)

    # Unmatched time spans for both recordings
    unmatched_a = _compute_unmatched_ranges(dur_a, [(s["startA"], s["endA"]) for s in matched_segments])
    unmatched_b = _compute_unmatched_ranges(dur_b, [(s["startB"], s["endB"]) for s in matched_segments])

    # Local chroma curve sampled every ~4s along Track A's timeline
    local_curve: List[Dict[str, Any]] = []
    if len(pairs) > 0:
        step_frames = max(4, int(round(3.6 / 0.4)))
        idx_a_to_sims: Dict[int, List[Tuple[int, float]]] = {}
        for idx_p, (i_a, i_b) in enumerate(pairs):
            idx_a_to_sims.setdefault(i_a, []).append((i_b, float(path_sims[idx_p])))
        for i_a in range(0, len(t_a), step_frames):
            w_sims = [
                val
                for k in range(i_a, min(len(t_a), i_a + step_frames))
                for _, val in idx_a_to_sims.get(k, [])
            ]
            j_vals = [
                j
                for k in range(i_a, min(len(t_a), i_a + step_frames))
                for j, _ in idx_a_to_sims.get(k, [])
            ]
            t_cur = float(t_a[i_a])
            t_b_cur = float(t_b[int(np.median(j_vals))]) if j_vals else 0.0
            in_seg = any(s["startA"] <= t_cur <= s["endA"] for s in matched_segments)
            local_curve.append(
                {
                    "tA": round(t_cur, 2),
                    "tB": round(t_b_cur, 2),
                    "chromaSim": round(float(np.mean(w_sims)), 3) if w_sims else 0.0,
                    "inMatchedSegment": in_seg,
                }
            )

    return {
        "bestShiftSemitones": int(best_entry["shift"]),
        "bestShiftNote": (
            f"Track B shifted by {best_entry['shift']:+d} semitones aligns best with Track A."
            if best_entry["shift"] != 0
            else "Track A and Track B align best at 0 semitones difference (same pitch center)."
        ),
        "bestShiftScore": best_entry["score"],
        "shiftMargin": shift_margin,
        "shiftScores": shift_results,
        "matchedSegments": matched_segments,
        "phraseWindows": phrase_windows,
        "unmatchedSegmentsA": unmatched_a,
        "unmatchedSegmentsB": unmatched_b,
        "timeMap": time_map,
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
            "Alignment searches 12 chromatic transpositions over CQT chroma using constrained DTW. "
            "Coverage percentages show how much of Track A and Track B align harmonically; they do not prove identical melodies or historical copying."
        ),
    }
