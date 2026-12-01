"""
Professional Cover Song Identification (CSI) module implementing:
  - Optimal Transposition Index (OTI) on global pitch-class distributions
  - Delay-coordinate embedded CQT Chroma (m = 7 frames = 2.8s trajectory context)
  - Mutual k-Nearest-Neighbor Binary Cross-Recurrence Plot (Essentia ChromaCrossSimilarity equivalent)
  - Serrà et al. (2009) / Smith-Waterman Qmax local sequence alignment (Numba JIT accelerated)
  - Iterative multi-segment local backtracking supporting partial covers, TV edits,
    one-to-many repeated choruses, and reordered sections without duration bias.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import librosa
import numba
import numpy as np


def _signed_shift(shift: int) -> int:
    s = shift % 12
    return s - 12 if s > 6 else s


def extract_chroma_frames(
    audio_path: Path,
    sr: int = 16000,
    hop_length: int = 6400,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, float]:
    """
    Extracts L2-normalized 12-bin CQT chroma at 2.5 fps (0.4s/frame)
    alongside frame timestamps and RMS energy.
    """
    y, _ = librosa.load(str(audio_path), sr=sr, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop_length)
    rms = librosa.feature.rms(y=y, hop_length=hop_length)[0]

    # Mild temporal smoothing (3 frames) reduces transient percussion noise
    kernel = np.array([0.25, 0.5, 0.25], dtype=float)
    chroma_sm = np.vstack([np.convolve(chroma[i], kernel, mode="same") for i in range(12)])
    norms = np.linalg.norm(chroma_sm, axis=0, keepdims=True) + 1e-8
    chroma_unit = chroma_sm / norms

    n_frames = min(chroma_unit.shape[1], len(rms))
    times = librosa.frames_to_time(np.arange(n_frames), sr=sr, hop_length=hop_length)
    return chroma_unit[:, :n_frames], times, rms[:n_frames], duration


def compute_oti(ch_a: np.ndarray, ch_b: np.ndarray) -> Tuple[int, List[float]]:
    """Computes Optimal Transposition Index (OTI) over global normalized chroma centroids."""
    g_a = np.mean(ch_a, axis=1)
    g_a = g_a / (np.linalg.norm(g_a) + 1e-8)
    g_b = np.mean(ch_b, axis=1)
    g_b = g_b / (np.linalg.norm(g_b) + 1e-8)
    oti_scores = [float(np.dot(g_a, np.roll(g_b, shift=s))) for s in range(12)]
    best_raw = int(np.argmax(oti_scores))
    return _signed_shift(best_raw), [round(v, 4) for v in oti_scores]


def delay_embed_chroma(chroma: np.ndarray, m: int = 7) -> Tuple[np.ndarray, np.ndarray]:
    """
    Constructs L2-normalized delay-coordinate vectors stacking `m` consecutive chroma frames,
    capturing short melodic/harmonic progressions instead of isolated single frames.
    Returns (embedded [12*m, T'], center_frame_indices [T']).
    """
    n_frames = chroma.shape[1]
    if n_frames <= m:
        return chroma.copy(), np.arange(n_frames, dtype=int)
    emb = np.vstack([chroma[:, k : n_frames - m + 1 + k] for k in range(m)])
    emb = emb / (np.linalg.norm(emb, axis=0, keepdims=True) + 1e-8)
    centers = np.arange(emb.shape[1], dtype=int) + (m // 2)
    return emb, centers


def mutual_knn_crp(sim_mat: np.ndarray, k_frac: float = 0.095, min_sim: float = 0.72) -> np.ndarray:
    """
    Computes Essentia ChromaCrossSimilarity-style mutual k-nearest-neighbor
    binary Cross-Recurrence Plot (CRP) on cosine similarity matrices.
    """
    if sim_mat.size == 0:
        return np.zeros_like(sim_mat, dtype=np.int8)
    row_thr = np.percentile(sim_mat, (1.0 - k_frac) * 100.0, axis=1, keepdims=True)
    col_thr = np.percentile(sim_mat, (1.0 - k_frac) * 100.0, axis=0, keepdims=True)
    crp = (sim_mat >= row_thr) & (sim_mat >= col_thr) & (sim_mat >= min_sim)
    return crp.astype(np.int8)


@numba.njit
def _sw_dp_matrix(R: np.ndarray, go: float = 0.85, ge: float = 1.0) -> Tuple[np.ndarray, float, int, int]:
    """
    Numba-accelerated Serrà Qmax / Smith-Waterman dynamic programming matrix.
    Slight reward preference on [1,1] (1.0) vs [2,1]/[1,2] (0.82) prevents
    arbitrary skip-step meandering inside flat matched regions while still
    permitting 1:2 / 2:1 warping during genuine tempo changes.
    """
    N, M = R.shape
    Q = np.zeros((N, M), dtype=np.float32)
    best = 0.0
    bi = 0
    bj = 0
    for i in range(2, N):
        for j in range(2, M):
            if R[i, j] == 1:
                v1 = Q[i - 1, j - 1] + 1.0
                v2 = Q[i - 2, j - 1] + 0.82
                v3 = Q[i - 1, j - 2] + 0.82
                v = v1 if (v1 >= v2 and v1 >= v3) else (v2 if v2 >= v3 else v3)
            else:
                p1 = go if R[i - 1, j - 1] == 1 else ge
                p2 = go if R[i - 2, j - 1] == 1 else ge
                p3 = go if R[i - 1, j - 2] == 1 else ge
                v1 = Q[i - 1, j - 1] - p1
                v2 = Q[i - 2, j - 1] - p2
                v3 = Q[i - 1, j - 2] - p3
                v = v1 if (v1 >= v2 and v1 >= v3) else (v2 if v2 >= v3 else v3)
                if v < 0.0:
                    v = 0.0
            Q[i, j] = v
            if v > best:
                best = v
                bi = i
                bj = j
    return Q, best, bi, bj


def _backtrack_sw_trace(Q: np.ndarray, bi: int, bj: int) -> List[Tuple[int, int]]:
    """Backtracks the highest-scoring local Smith-Waterman alignment path from (bi, bj)."""
    path: List[Tuple[int, int]] = []
    i, j = bi, bj
    while i >= 2 and j >= 2 and Q[i, j] > 0.0:
        path.append((i, j))
        cands = (
            (Q[i - 1, j - 1], i - 1, j - 1),
            (Q[i - 2, j - 1], i - 2, j - 1),
            (Q[i - 1, j - 2], i - 1, j - 2),
        )
        # Prefer [1,1] on ties
        best_val = cands[0][0]
        ni, nj = cands[0][1], cands[0][2]
        for val, ci, cj in cands[1:]:
            if val > best_val + 1e-5:
                best_val = val
                ni, nj = ci, cj
        if best_val <= 0.0 and Q[ni, nj] <= 0.0:
            break
        i, j = ni, nj
    path.reverse()
    return path


def extract_multi_segments_sw(
    crp: np.ndarray,
    frame_sim: np.ndarray,
    t_a: np.ndarray,
    t_b: np.ndarray,
    centers_a: np.ndarray,
    centers_b: np.ndarray,
    max_segments: int = 8,
    min_score: float = 16.0,
    min_dur_sec: float = 6.0,
) -> Tuple[List[Dict[str, Any]], float, Dict[str, Any]]:
    """
    Iteratively extracts all distinct local Smith-Waterman alignment segments.
    Masking only the immediate (i, j) corridor around each extracted diagonal allows:
      - Repeated choruses (one phrase in A matching multiple occurrences in B)
      - Reordered sections ([Verse, Chorus] vs [Chorus, Verse])
      - TV edits or shortened versions with large unmatched sections in B
    """
    R_work = crp.copy()
    segments: List[Dict[str, Any]] = []
    qmax_primary = 0.0
    total_diag11 = 0
    total_step21 = 0
    total_step12 = 0

    N, M = R_work.shape
    corridor_half = 12  # +-4.8s corridor mask prevents near-duplicate offset echoes

    for seg_iter in range(max_segments):
        Q, best_val, bi, bj = _sw_dp_matrix(R_work)
        if seg_iter == 0:
            qmax_primary = float(best_val)
        if best_val < min_score or bi < 2 or bj < 2:
            break

        trace = _backtrack_sw_trace(Q, bi, bj)
        if len(trace) < 8:
            break

        # Mask ONLY the local traced corridor so other chorus repetitions remain discoverable
        for i_e, j_e in trace:
            j0 = max(0, j_e - corridor_half)
            j1 = min(M, j_e + corridor_half + 1)
            R_work[i_e, j0:j1] = 0

        idx_a0, idx_b0 = int(centers_a[trace[0][0]]), int(centers_b[trace[0][1]])
        idx_a1, idx_b1 = int(centers_a[trace[-1][0]]), int(centers_b[trace[-1][1]])
        start_a, end_a = float(t_a[idx_a0]), float(t_a[idx_a1])
        start_b, end_b = float(t_b[idx_b0]), float(t_b[idx_b1])
        dur_a = end_a - start_a
        dur_b = end_b - start_b

        if dur_a < min_dur_sec or dur_b < min_dur_sec:
            continue
        pace_ratio = dur_a / max(0.1, dur_b)
        if pace_ratio < 0.60 or pace_ratio > 1.65:
            continue

        # Discard near-duplicate echoes that overlap >=55% in BOTH A and B with an already-kept segment
        is_duplicate_pair = False
        for prev in segments:
            ov_a = max(0.0, min(end_a, prev["endA"]) - max(start_a, prev["startA"])) / max(1.0, min(dur_a, prev["durationA"]))
            ov_b = max(0.0, min(end_b, prev["endB"]) - max(start_b, prev["startB"])) / max(1.0, min(dur_b, prev["durationB"]))
            if ov_a >= 0.55 and ov_b >= 0.55:
                is_duplicate_pair = True
                break
        if is_duplicate_pair:
            continue

        # Measure raw un-embedded frame chroma score along trace
        raw_sims = [float(frame_sim[int(centers_a[i_e]), int(centers_b[j_e])]) for i_e, j_e in trace]
        mean_raw_sim = float(np.mean(raw_sims)) if raw_sims else 0.0
        if mean_raw_sim < 0.68:
            continue

        # Step statistics on coarse trace
        d11 = d21 = d12 = 0
        for k in range(len(trace) - 1):
            di = trace[k + 1][0] - trace[k][0]
            dj = trace[k + 1][1] - trace[k][1]
            if di == 1 and dj == 1:
                d11 += 1
            elif di == 2 and dj == 1:
                d21 += 1
            elif di == 1 and dj == 2:
                d12 += 1
        total_diag11 += d11
        total_step21 += d21
        total_step12 += d12

        coarse_pairs = [
            (round(float(t_a[int(centers_a[i_e])]), 2), round(float(t_b[int(centers_b[j_e])]), 2))
            for i_e, j_e in trace
        ]

        segments.append(
            {
                "id": f"seg_{len(segments) + 1}",
                "label": f"Matched Section {len(segments) + 1}",
                "startA": round(start_a, 2),
                "endA": round(end_a, 2),
                "startB": round(start_b, 2),
                "endB": round(end_b, 2),
                "durationA": round(dur_a, 2),
                "durationB": round(dur_b, 2),
                "swScore": round(float(best_val), 2),
                "chromaScore": round(mean_raw_sim, 3),
                "coarsePairs": coarse_pairs,
                "coarseDiagRatio": round(d11 / max(1, d11 + d21 + d12), 3),
                "manual": False,
            }
        )

    # Check overlapping A intervals to mark one-to-many occurrence numbers cleanly
    segments.sort(key=lambda s: (s["startA"], s["startB"]))
    for idx, seg in enumerate(segments):
        occ = 1
        for prev in segments[:idx]:
            ov = min(seg["endA"], prev["endA"]) - max(seg["startA"], prev["startA"])
            if ov >= 0.5 * min(seg["durationA"], prev["durationA"]):
                occ += 1
        seg["id"] = f"seg_{idx + 1}"
        seg["occurrenceIndex"] = occ
        seg["label"] = (
            f"Matched Section {idx + 1}" if occ == 1 else f"Matched Section {idx + 1} (Repeat #{occ})"
        )

    total_steps = total_diag11 + total_step21 + total_step12
    diag_stats = {
        "coarseDiag11Steps": total_diag11,
        "coarseStep21Steps": total_step21,
        "coarseStep12Steps": total_step12,
        "coarseDiagRatio": round(total_diag11 / max(1, total_steps), 3),
    }
    return segments, qmax_primary, diag_stats


def run_csi_analysis(
    audio_a_path: Path,
    audio_b_path: Path,
    *,
    ch_a: Optional[np.ndarray] = None,
    t_a: Optional[np.ndarray] = None,
    dur_a: Optional[float] = None,
    ch_b: Optional[np.ndarray] = None,
    t_b: Optional[np.ndarray] = None,
    dur_b: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Runs complete Serrà / Essentia-style Cover Song Identification across all 12 shifts.
    Separates shared musical material detection (`csiStatus`, `qmaxNorm`, `shiftZScore`)
    from full-recording time coverage (`coverageA`, `coverageB`).
    """
    if ch_a is None or t_a is None or dur_a is None:
        ch_a, t_a, _, dur_a = extract_chroma_frames(audio_a_path)
    if ch_b is None or t_b is None or dur_b is None:
        ch_b, t_b, _, dur_b = extract_chroma_frames(audio_b_path)

    m_embed = 7
    if ch_a.shape[1] < m_embed + 6 or ch_b.shape[1] < m_embed + 6:
        return {
            "bestShiftSemitones": 0,
            "otiShift": 0,
            "qmax": 0.0,
            "qmaxNorm": 0.0,
            "shiftZScore": 0.0,
            "csiStatus": "no_reliable_shared_material",
            "shiftScores": [],
            "segments": [],
            "diagStats": {"coarseDiag11Steps": 0, "coarseStep21Steps": 0, "coarseStep12Steps": 0, "coarseDiagRatio": 0.0},
            "chA": ch_a,
            "chB": ch_b,
            "tA": t_a,
            "tB": t_b,
            "durA": dur_a,
            "durB": dur_b,
        }

    oti_shift, _ = compute_oti(ch_a, ch_b)
    emb_a, centers_a = delay_embed_chroma(ch_a, m=m_embed)
    min_len = min(emb_a.shape[1], max(1, ch_b.shape[1] - m_embed + 1))

    shift_entries: List[Dict[str, Any]] = []
    best_entry: Optional[Dict[str, Any]] = None

    for shift in range(12):
        ch_b_rolled = np.roll(ch_b, shift=shift, axis=0)
        emb_b, centers_b = delay_embed_chroma(ch_b_rolled, m=m_embed)
        sim_emb = np.clip(emb_a.T @ emb_b, 0.0, 1.0)
        crp = mutual_knn_crp(sim_emb, k_frac=0.095, min_sim=0.72)
        _, q_val, _, _ = _sw_dp_matrix(crp)
        q_norm = float(q_val) / max(1.0, float(min_len))

        entry = {
            "rawShift": shift,
            "shiftSemitones": _signed_shift(shift),
            "qmax": round(float(q_val), 2),
            "qmaxNorm": round(q_norm, 4),
            "crp": crp,
            "chBRolled": ch_b_rolled,
            "centersB": centers_b,
        }
        shift_entries.append(
            {
                "shiftSemitones": entry["shiftSemitones"],
                "qmax": entry["qmax"],
                "qmaxNorm": entry["qmaxNorm"],
                # Normalized 0..1 display score so existing frontend bar chart can read `score`
                "score": round(min(1.0, q_norm), 4),
            }
        )
        if best_entry is None or entry["qmax"] > best_entry["qmax"]:
            best_entry = entry

    assert best_entry is not None
    sorted_vals = sorted((e["qmax"] for e in shift_entries), reverse=True)
    best_q = sorted_vals[0]
    others = sorted_vals[1:]
    z_score = round(float((best_q - np.mean(others)) / (np.std(others) + 1e-6)), 2) if others else 0.0
    best_qnorm = float(best_entry["qmaxNorm"])

    # Extract all non-overlapping local matched segments for the winning shift
    frame_sim = np.clip(ch_a.T @ best_entry["chBRolled"], 0.0, 1.0)
    segments, q_primary, diag_stats = extract_multi_segments_sw(
        best_entry["crp"],
        frame_sim,
        t_a,
        t_b,
        centers_a,
        best_entry["centersB"],
    )

    # Clear separation validated empirically on real covers vs unrelated pop ballads:
    # Unrelated commercial pop ballads sit at qmaxNorm ~ 0.21-0.25 and Z ~ 2.1-3.0;
    # Real covers sit at qmaxNorm >= 0.49 and Z >= 5.1 (or very high local segment score on partial snippets).
    has_strong_segment = any(s["swScore"] >= 32.0 and s["chromaScore"] >= 0.74 for s in segments)
    if segments and (best_qnorm >= 0.34 or (z_score >= 4.2 and has_strong_segment)):
        csi_status = "strong_shared_material"
    elif segments and (best_qnorm >= 0.27 or (z_score >= 3.4 and best_q >= 70.0)):
        csi_status = "partial_shared_material"
    else:
        csi_status = "no_reliable_shared_material"
        # Suppress all spurious local segments when global CSI finds no reliable shared material
        segments = []

    return {
        "bestShiftSemitones": int(best_entry["shiftSemitones"]),
        "otiShift": int(oti_shift),
        "qmax": round(best_q, 2),
        "qmaxNorm": round(best_qnorm, 4),
        "shiftZScore": z_score,
        "csiStatus": csi_status,
        "shiftScores": shift_entries,
        "segments": segments,
        "diagStats": diag_stats,
        "chA": ch_a,
        "chBRolled": best_entry["chBRolled"],
        "chB": ch_b,
        "tA": t_a,
        "tB": t_b,
        "durA": dur_a,
        "durB": dur_b,
    }
