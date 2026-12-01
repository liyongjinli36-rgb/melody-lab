from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from backend.services.harmony import transpose_chord_label


def _interpolate_time_b(time_a: float, time_map: List[Dict[str, float]]) -> Optional[float]:
    if not time_map:
        return None
    if time_a <= time_map[0]["tA"]:
        return time_map[0]["tB"]
    if time_a >= time_map[-1]["tA"]:
        return time_map[-1]["tB"]
    for i in range(len(time_map) - 1):
        p0, p1 = time_map[i], time_map[i + 1]
        if p0["tA"] <= time_a <= p1["tA"]:
            span = max(1e-5, p1["tA"] - p0["tA"])
            frac = (time_a - p0["tA"]) / span
            return p0["tB"] + frac * (p1["tB"] - p0["tB"])
    return None


def _lookup_voiced_note_midi(notes: List[Dict[str, Any]], t_target: float, tol: float = 0.25) -> Optional[float]:
    for n in notes:
        if (n["startSec"] - tol) <= t_target <= (n["startSec"] + n["durationSec"] + tol):
            return float(n["midi"])
        if n["startSec"] > t_target + tol:
            break
    return None


def _lookup_f0(series: List[Dict[str, Any]], notes: List[Dict[str, Any]], t_target: float, tol: float = 0.40) -> Optional[float]:
    if series:
        lo, hi = 0, len(series) - 1
        while lo < hi:
            mid = (lo + hi) // 2
            if series[mid]["t"] < t_target:
                lo = mid + 1
            else:
                hi = mid
        # Search small neighborhood for nearest voiced sample within tol
        best_val = None
        best_dt = tol + 1.0
        for idx in range(max(0, lo - 3), min(len(series), lo + 4)):
            pt = series[idx]
            dt = abs(pt["t"] - t_target)
            if dt <= tol and pt["midi"] is not None and dt < best_dt:
                best_dt = dt
                best_val = float(pt["midi"])
        if best_val is not None:
            return best_val
    return _lookup_voiced_note_midi(notes, t_target)


def _lookup_chord(chords: List[Dict[str, Any]], t_target: float) -> Optional[Dict[str, Any]]:
    for c in chords:
        if c["startSec"] <= t_target <= c["endSec"]:
            return c
    return None


def _compare_aligned_melody(
    mel_a: Dict[str, Any],
    mel_b: Dict[str, Any],
    alignment: Dict[str, Any],
) -> Dict[str, Any]:
    qual_a = mel_a.get("quality", "insufficient_vocal_signal")
    qual_b = mel_b.get("quality", "insufficient_vocal_signal")
    if qual_a == "insufficient_vocal_signal" or qual_b == "insufficient_vocal_signal":
        return {
            "score": None,
            "rawPitchAgreement": None,
            "pitchAgreement": None,
            "noteMatchRate": None,
            "noteEventMatchRate": None,
            "intervalMatchRate": None,
            "contourDirectionMatch": None,
            "meanSemitoneError": None,
            "validVocalCoverage": 0.0,
            "reliableSegmentCount": 0,
            "status": "insufficient_vocal_signal",
            "simpleConclusion": "Vocal melody signal is insufficient in at least one track (e.g., instrumental recording); melody similarity is withheld to avoid misleading numbers.",
            "musicalEvidence": "Check track vocal quality badges before interpreting melody contours.",
        }

    segments = alignment.get("matchedSegments", [])
    global_time_map = alignment.get("timeMap", [])
    align_quality = alignment.get("alignmentQuality", "weak")
    csi_status = (alignment.get("csiSummary") or {}).get("csiStatus", "")
    shift = int(alignment.get("bestShiftSemitones", 0))

    if align_quality == "weak" or csi_status == "no_reliable_shared_material" or not segments:
        return {
            "score": None,
            "rawPitchAgreement": None,
            "pitchAgreement": None,
            "noteMatchRate": None,
            "noteEventMatchRate": None,
            "intervalMatchRate": None,
            "contourDirectionMatch": None,
            "meanSemitoneError": None,
            "validVocalCoverage": 0.0,
            "reliableSegmentCount": 0,
            "status": "suspended_low_alignment",
            "simpleConclusion": "Upstream Cover Song alignment found no reliable shared musical sections; whole-song melody similarity is suspended to prevent misleading metrics.",
            "musicalEvidence": "CSI alignment did not cross reliability thresholds (unrelated works or missing shared harmonic structure).",
        }

    f0_a = mel_a.get("f0Series", [])
    f0_b = mel_b.get("f0Series", [])
    notes_a = mel_a.get("notes", [])
    notes_b = mel_b.get("notes", [])

    # Evaluate independently per segment using its own 0.10s fineTimeMap.
    # When Track A repeats or one-to-many segments overlap on Track A, keep each segment's
    # scores cleanly and deduplicate tA samples by taking the highest-chroma/closest segment occurrence.
    best_by_ta: Dict[float, Tuple[float, float, float, float, float]] = {}  # tA -> (tA, m_a, m_b_raw, m_b_key, chromaScore)
    any_voiced_ta: set[float] = set()
    reliable_seg_count = 0
    per_segment_melody: List[Dict[str, Any]] = []

    for seg in segments:
        fmap = seg.get("fineTimeMap") or global_time_map
        if not fmap:
            continue
        seg_samples: List[Tuple[float, float, float, float]] = []
        t_cur = float(seg["startA"])
        seg_end = float(seg["endA"])
        seg_chr = float(seg.get("chromaScore", 0.0))
        while t_cur <= seg_end:
            t_key = round(t_cur, 2)
            t_b = _interpolate_time_b(t_cur, fmap)
            if t_b is not None:
                m_a = _lookup_f0(f0_a, notes_a, t_cur)
                m_b = _lookup_f0(f0_b, notes_b, t_b)
                if m_a is not None or m_b is not None:
                    any_voiced_ta.add(t_key)
                if m_a is not None and m_b is not None:
                    m_b_key = m_b + shift
                    seg_samples.append((t_key, m_a, m_b, m_b_key))
                    prev = best_by_ta.get(t_key)
                    if prev is None or seg_chr > prev[4]:
                        best_by_ta[t_key] = (t_key, m_a, m_b, m_b_key, seg_chr)
            t_cur += 0.30

        if len(seg_samples) >= 8:
            diffs_s = [m_a - m_bk for _, m_a, _, m_bk in seg_samples]
            oct_s = round(float(np.median(diffs_s)) / 12.0) * 12.0
            err_s = [abs(m_a - (m_bk + oct_s)) for _, m_a, _, m_bk in seg_samples]
            agr_s = float(np.mean([1.0 if e <= 1.0 else 0.0 for e in err_s]))
            mean_es = float(np.mean(err_s))
            is_rel = agr_s >= 0.40 or mean_es <= 2.8
            if is_rel:
                reliable_seg_count += 1
            per_segment_melody.append(
                {
                    "segmentId": seg["id"],
                    "pitchAgreement": round(agr_s, 3),
                    "meanErrorSt": round(mean_es, 2),
                    "frames": len(seg_samples),
                    "reliable": is_rel,
                }
            )

    paired_sorted = [best_by_ta[k] for k in sorted(best_by_ta.keys())]
    paired_samples = [(ta, ma, mbk) for ta, ma, _, mbk, _ in paired_sorted]
    raw_diffs = [ma - mbk for _, ma, mbk in paired_samples]

    # Coverage relative to singing-active moments (ignoring instrumental solos/intros)
    valid_vocal_coverage = round(len(paired_samples) / max(1, len(any_voiced_ta)), 3)

    if len(paired_samples) < 12 or valid_vocal_coverage < 0.12:
        return {
            "score": None,
            "rawPitchAgreement": None,
            "pitchAgreement": None,
            "noteMatchRate": None,
            "noteEventMatchRate": None,
            "intervalMatchRate": None,
            "contourDirectionMatch": None,
            "meanSemitoneError": None,
            "validVocalCoverage": valid_vocal_coverage,
            "reliableSegmentCount": reliable_seg_count,
            "status": "insufficient_vocal_signal",
            "simpleConclusion": "Too few overlapping singing-voice moments inside aligned segments to compute a trustworthy melody similarity.",
            "musicalEvidence": f"Jointly voiced vocal coverage inside matched sections: {valid_vocal_coverage * 100:.1f}%.",
        }

    # Fold constant octave difference (0, ±12, ±24) between voices
    med_diff = float(np.median(raw_diffs))
    octave_fold = round(med_diff / 12.0) * 12.0

    # Strict ±1.0 semitone tolerance: both BEFORE key transposition (raw) and AFTER transposition
    raw_no_shift_diffs = [abs(ma - (mb + octave_fold)) for _, ma, mb, _, _ in paired_sorted]
    raw_pitch_agreement = round(float(np.mean([1.0 if e <= 1.0 else 0.0 for e in raw_no_shift_diffs])), 3)

    errors = [abs(m_a - (m_b_k + octave_fold)) for _, m_a, m_b_k in paired_samples]
    pitch_agreement = round(float(np.mean([1.0 if e <= 1.0 else 0.0 for e in errors])), 3)
    mean_err = round(float(np.mean(errors)), 2)

    # Event-level note & relative-interval correspondence using each segment's own fineTimeMap
    paired_notes: List[Tuple[Dict[str, Any], Dict[str, Any]]] = []
    if notes_a and notes_b:
        for na in notes_a:
            na_start = float(na["startSec"])
            covering = [s for s in segments if float(s["startA"]) <= na_start <= float(s["endA"])]
            if not covering:
                continue
            best_seg = max(covering, key=lambda x: float(x.get("chromaScore", 0.0)))
            fmap = best_seg.get("fineTimeMap") or global_time_map
            tb_exp = _interpolate_time_b(na_start, fmap)
            if tb_exp is None:
                continue
            best_nb = None
            best_dt = 0.50
            for nb in notes_b:
                nb_s = float(nb["startSec"])
                nb_e = nb_s + float(nb["durationSec"])
                if nb_s <= tb_exp <= nb_e:
                    dt = 0.0
                else:
                    dt = min(abs(tb_exp - nb_s), abs(tb_exp - nb_e))
                if dt < best_dt:
                    best_dt = dt
                    best_nb = nb
                if nb_s > tb_exp + 0.6:
                    break
            if best_nb is not None:
                paired_notes.append((na, best_nb))

    note_event_match_rate: Optional[float] = None
    interval_match_rate: Optional[float] = None
    note_dur_ratio_mean: Optional[float] = None
    if len(paired_notes) >= 6:
        ev_matches = [
            1.0 if abs(float(na["midi"]) - (float(nb["midi"]) + shift + octave_fold)) <= 1.0 else 0.0
            for na, nb in paired_notes
        ]
        note_event_match_rate = round(float(np.mean(ev_matches)), 3)
        dur_ratios = [
            float(nb["durationSec"]) / max(0.08, float(na["durationSec"]))
            for na, nb in paired_notes
        ]
        note_dur_ratio_mean = round(float(np.median(dur_ratios)), 2)

        int_matches: List[float] = []
        for idx in range(1, len(paired_notes)):
            na0, nb0 = paired_notes[idx - 1]
            na1, nb1 = paired_notes[idx]
            if float(na1["startSec"]) - float(na0["startSec"]) <= 3.0:
                da_int = float(na1["midi"]) - float(na0["midi"])
                db_int = float(nb1["midi"]) - float(nb0["midi"])
                int_matches.append(1.0 if abs(da_int - db_int) <= 1.0 else 0.0)
        if len(int_matches) >= 5:
            interval_match_rate = round(float(np.mean(int_matches)), 3)

    # Relative contour direction agreement (up / down / steady over ~0.7s step)
    dir_matches = 0
    dir_total = 0
    for i in range(2, len(paired_samples)):
        t_prev, ma0, mb0 = paired_samples[i - 2]
        t_now, ma1, mb1 = paired_samples[i]
        if t_now - t_prev <= 1.2:
            da = np.sign(ma1 - ma0) if abs(ma1 - ma0) >= 0.6 else 0
            db = np.sign(mb1 - mb0) if abs(mb1 - mb0) >= 0.6 else 0
            if da != 0 or db != 0:
                dir_total += 1
                if da == db:
                    dir_matches += 1
    contour_match = round(dir_matches / max(1, dir_total), 3) if dir_total >= 5 else None

    # Use conservative blend when note-event matching is available, else aligned pitch agreement
    mel_score = pitch_agreement

    if mel_score >= 0.72:
        conclusion = (
            f"Strong vocal pitch agreement: {pitch_agreement*100:.0f}% of aligned singing frames fall within ±1.0 semitone "
            f"after a {shift:+d}-semitone key shift" + (f" (and {int(octave_fold):+d} st vocal register offset)." if octave_fold != 0 else ".")
        )
    elif mel_score >= 0.45:
        conclusion = (
            f"Partial vocal pitch correspondence ({pitch_agreement*100:.0f}% aligned frame match within ±1.0 st); "
            "vibrato, ornamental phrasing, or differing melodic ornaments explain remaining frame-level divergence."
        )
    else:
        conclusion = (
            f"Low aligned vocal pitch agreement ({pitch_agreement*100:.0f}% within ±1.0 st); "
            "the two tracks do not share the same sustained vocal melody."
        )

    return {
        "score": mel_score,
        "rawPitchAgreement": raw_pitch_agreement,
        "pitchAgreement": pitch_agreement,
        "noteMatchRate": pitch_agreement,
        "noteEventMatchRate": note_event_match_rate,
        "intervalMatchRate": interval_match_rate,
        "noteDurationRatioMean": note_dur_ratio_mean,
        "contourDirectionMatch": contour_match,
        "meanSemitoneError": mean_err,
        "octaveFoldSemitones": int(octave_fold),
        "validVocalCoverage": valid_vocal_coverage,
        "reliableSegmentCount": reliable_seg_count,
        "evaluatedFrames": len(paired_samples),
        "evaluatedNotePairs": len(paired_notes),
        "perSegmentMelody": per_segment_melody,
        "pairedSamples": [
            {"tA": round(t_a, 2), "diffSt": round(abs(m_a - (m_b_k + octave_fold)), 2)}
            for t_a, m_a, m_b_k in paired_samples
        ],
        "status": "computed",
        "simpleConclusion": conclusion,
        "musicalEvidence": (
            f"Raw pitch agreement: {raw_pitch_agreement*100:.0f}% -> Transposed: {pitch_agreement*100:.0f}% "
            f"across {len(paired_samples)} frames & {len(paired_notes)} note pairs ({reliable_seg_count}/{len(segments)} reliable segment(s)); "
            f"mean error = {mean_err:.2f} st"
            + (f", interval match = {interval_match_rate*100:.0f}%" if interval_match_rate is not None else "")
            + f", vocal overlap = {valid_vocal_coverage*100:.0f}%."
        ),
    }


def _compare_aligned_harmony(
    harm_a: Dict[str, Any],
    harm_b: Dict[str, Any],
    alignment: Dict[str, Any],
) -> Dict[str, Any]:
    chords_a = harm_a.get("chords", [])
    chords_b = harm_b.get("chords", [])
    segments = alignment.get("matchedSegments", [])
    global_time_map = alignment.get("timeMap", [])
    align_quality = alignment.get("alignmentQuality", "weak")
    csi_status = (alignment.get("csiSummary") or {}).get("csiStatus", "")
    shift = int(alignment.get("bestShiftSemitones", 0))

    nc_ratio_a = float(harm_a.get("ncRatio", 0.0))
    nc_ratio_b = float(harm_b.get("ncRatio", 0.0))

    if align_quality == "weak" or csi_status == "no_reliable_shared_material" or not segments or not chords_a or not chords_b:
        return {
            "rootMatchRate": None,
            "rootAndQualityMatchRate": None,
            "ncRatioA": nc_ratio_a,
            "ncRatioB": nc_ratio_b,
            "alignedChords": [],
            "status": "suspended_low_alignment" if (align_quality == "weak" or csi_status == "no_reliable_shared_material") else "no_aligned_segments",
            "simpleConclusion": "No reliable shared alignment sections established between these recordings; whole-song chord comparison is suspended.",
            "musicalEvidence": f"Unrecognized / N.C. windows: Track A {nc_ratio_a*100:.0f}%, Track B {nc_ratio_b*100:.0f}%.",
        }

    aligned_chords: List[Dict[str, Any]] = []
    root_matches = 0
    exact_matches = 0
    comparable = 0

    for c_a in chords_a:
        mid_a = 0.5 * (c_a["startSec"] + c_a["endSec"])
        covering = [s for s in segments if s["startA"] <= mid_a <= s["endA"]]
        if not covering:
            continue
        best_seg = max(covering, key=lambda x: float(x.get("chromaScore", 0.0)))
        fmap = best_seg.get("fineTimeMap") or global_time_map
        t_b = _interpolate_time_b(mid_a, fmap)
        if t_b is None:
            continue
        c_b = _lookup_chord(chords_b, t_b)
        if not c_b:
            continue

        root_a = c_a.get("root")
        root_b = c_b.get("root")
        qual_a = c_a.get("quality", "nc")
        qual_b = c_b.get("quality", "nc")

        if root_a is None or root_b is None or qual_a == "nc" or qual_b == "nc":
            continue

        comparable += 1
        root_b_transposed = (root_b + shift) % 12
        is_root_match = root_a == root_b_transposed
        is_exact_match = is_root_match and (qual_a == qual_b)

        if is_root_match:
            root_matches += 1
        if is_exact_match:
            exact_matches += 1

        aligned_chords.append(
            {
                "id": f"ac_{len(aligned_chords) + 1}",
                "startA": c_a["startSec"],
                "endA": c_a["endSec"],
                "startB": c_b["startSec"],
                "endB": c_b["endSec"],
                "chordA": c_a["chord"],
                "romanA": c_a["roman"],
                "chordB": c_b["chord"],
                "chordBTransposed": transpose_chord_label(root_b, qual_b, shift),
                "romanB": c_b["roman"],
                "rootMatch": is_root_match,
                "exactMatch": is_exact_match,
            }
        )

    if comparable == 0:
        return {
            "rootMatchRate": None,
            "rootAndQualityMatchRate": None,
            "ncRatioA": nc_ratio_a,
            "ncRatioB": nc_ratio_b,
            "alignedChords": [],
            "status": "insufficient_chord_signal",
            "simpleConclusion": "Insufficient recognized chord windows inside the aligned sections.",
            "musicalEvidence": f"N.C. ratio: Track A {nc_ratio_a*100:.0f}%, Track B {nc_ratio_b*100:.0f}%.",
        }

    root_rate = round(root_matches / comparable, 3)
    exact_rate = round(exact_matches / comparable, 3)

    conclusion = (
        f"After transposing Track B by {shift:+d} semitones along matched phrases, {root_rate*100:.0f}% of chord roots match "
        f"and {exact_rate*100:.0f}% match on both root and chord quality (major/minor/7th)."
    )

    return {
        "rootMatchRate": root_rate,
        "rootAndQualityMatchRate": exact_rate,
        "comparableWindows": comparable,
        "ncRatioA": nc_ratio_a,
        "ncRatioB": nc_ratio_b,
        "alignedChords": aligned_chords,
        "status": "computed",
        "simpleConclusion": conclusion,
        "musicalEvidence": (
            f"{root_matches}/{comparable} aligned chord windows share the same transposed root; "
            f"{exact_matches}/{comparable} match on both root and quality."
        ),
    }


def compute_pairwise_similarity(
    track_a: Dict[str, Any],
    track_b: Dict[str, Any],
    alignment: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Computes 4 musicologically grounded, alignment-backed core comparisons:
      1. Melodic Pitch & Contour Correspondence (on aligned vocal segments)
      2. Aligned Chord Progression Match (transposed root & quality match)
      3. Structural/Harmonic Alignment & Transposition
      4. Tempo & Rhythmic Pacing Comparison
    Never reports raw Chroma cosine as chord similarity, and omits meaningless
    metrics (duration/segment counts, uncalibrated MFCC timbre, character Jaccard).
    """
    feat_a = track_a["features"]
    feat_b = track_b["features"]
    mel_a = track_a["melody"]
    mel_b = track_b["melody"]
    harm_a = track_a["harmony"]
    harm_b = track_b["harmony"]

    if alignment is None:
        alignment = {
            "bestShiftSemitones": 0,
            "coverageA": 0.0,
            "coverageB": 0.0,
            "meanMatchedChroma": 0.0,
            "alignmentQuality": "weak",
            "matchedSegments": [],
            "timeMap": [],
        }

    mel_cmp = _compare_aligned_melody(mel_a, mel_b, alignment)
    harm_cmp = _compare_aligned_harmony(harm_a, harm_b, alignment)

    # Tempo & Rhythm comparison using canonical BPM
    bpm_a = float(feat_a["bpm"])
    bpm_b = float(feat_b["bpm"])
    rel_bpm_diff = abs(bpm_a - bpm_b) / max(1.0, min(bpm_a, bpm_b))
    tempo_sim = round(max(0.0, min(1.0, 1.0 - rel_bpm_diff)), 3)

    segs = alignment.get("matchedSegments", [])
    dur_ratio_str = (
        f"Matched phrase duration ratio (B/A): {sum(s['durationB'] for s in segs) / max(0.1, sum(s['durationA'] for s in segs)):.2f}x"
        if segs
        else f"Full duration: {feat_a['durationSec']:.1f}s vs {feat_b['durationSec']:.1f}s"
    )

    cov_a = float(alignment.get("coverageA", 0.0))
    cov_b = float(alignment.get("coverageB", 0.0))
    csi_summary = alignment.get("csiSummary") or {}
    csi_qnorm = csi_summary.get("qmaxNorm")
    csi_z = csi_summary.get("shiftZScore")
    csi_status = csi_summary.get("csiStatus", "")
    # Work-level CSI shared material score is kept strictly separate from Track A / B duration coverage
    work_csi_score = round(min(1.0, float(csi_qnorm)), 3) if csi_qnorm is not None else round((2.0 * cov_a * cov_b / (cov_a + cov_b)) if (cov_a + cov_b) > 0 else 0.0, 3)

    mel_score = mel_cmp["score"]
    root_match = harm_cmp["rootMatchRate"]
    exact_match = harm_cmp["rootAndQualityMatchRate"]
    align_quality = alignment.get("alignmentQuality", "weak")

    # Build enriched local similarity curve (melody + harmony + chroma + quality flag per ~3.6s window)
    raw_curve = alignment.get("localSimilarityCurve", []) or []
    paired_samples_list = mel_cmp.get("pairedSamples", []) or []
    aligned_chords_list = harm_cmp.get("alignedChords", []) or []
    both_vocal_good = mel_a.get("quality") == "good" and mel_b.get("quality") == "good"

    local_curve_enriched: List[Dict[str, Any]] = []
    for pt in raw_curve:
        t_center = float(pt["tA"])
        w0, w1 = t_center - 2.0, t_center + 2.0
        win_mel = [s["diffSt"] for s in paired_samples_list if w0 <= s["tA"] <= w1]
        win_harm = [
            1.0 if c["rootMatch"] else 0.0
            for c in aligned_chords_list
            if c["endA"] >= w0 and c["startA"] <= w1
        ]
        pitch_loc = round(float(np.mean([1.0 if d <= 1.0 else 0.0 for d in win_mel])), 3) if len(win_mel) >= 2 else None
        harm_loc = round(float(np.mean(win_harm)), 3) if win_harm else None
        voc_cov_loc = round(min(1.0, len(win_mel) / 10.0), 2)
        local_curve_enriched.append(
            {
                "tA": pt["tA"],
                "tB": pt["tB"],
                "chromaSim": pt["chromaSim"],
                "pitchAgreement": pitch_loc,
                "chordRootMatch": harm_loc,
                "vocalCoverage": voc_cov_loc,
                "inMatchedSegment": pt.get("inMatchedSegment", False),
                "lowQuality": (not both_vocal_good) or len(win_mel) < 2,
            }
        )

    # Honest unrelated-song guard
    unrelated_warning = False
    if align_quality == "weak" or csi_status == "no_reliable_shared_material":
        unrelated_warning = True
    elif exact_match is not None and exact_match < 0.20 and (mel_score is None or mel_score < 0.45):
        unrelated_warning = True
    elif mel_score is not None and mel_score < 0.36:
        # Generic pop chord loop (e.g. I-V-vi-IV) can yield high chroma/harmony overlap even for unrelated melodies
        unrelated_warning = True
    elif mel_score is not None and mel_score < 0.42 and (root_match is None or root_match < 0.50):
        unrelated_warning = True

    mel_details_public = {k: v for k, v in mel_cmp.items() if k != "pairedSamples"}

    dimensions = [
        {
            "id": "melody_correspondence",
            "nameEn": "Aligned Vocal Pitch Agreement",
            "nameZh": "对齐后人声音高一致率",
            "score": mel_cmp["score"],
            "status": mel_cmp["status"],
            "simpleConclusion": mel_cmp["simpleConclusion"],
            "numericEvidence": (
                f"Raw: {mel_cmp['rawPitchAgreement']*100:.0f}% -> Shifted (±1.0 st): {mel_cmp['pitchAgreement']*100:.0f}% (n={mel_cmp['evaluatedFrames']} frames)"
                + (f" · Note events: {mel_cmp['noteEventMatchRate']*100:.0f}% (n={mel_cmp['evaluatedNotePairs']})" if mel_cmp.get("noteEventMatchRate") is not None else "")
                + (f" · Intervals: {mel_cmp['intervalMatchRate']*100:.0f}%" if mel_cmp.get("intervalMatchRate") is not None else "")
                + f" · Reliable segs: {mel_cmp.get('reliableSegmentCount', 0)}"
                if mel_cmp.get("pitchAgreement") is not None
                else f"Status: {mel_cmp['status']}"
            ),
            "musicalEvidence": mel_cmp["musicalEvidence"],
            "method": "pYIN F0 (E2–A5) on Demucs vocals -> evaluated inside each section's 0.10s fineTimeMap -> raw vs transposed pitch agreement + event & interval checks.",
            "limitations": "0.30s pitch agreement reflects frame-level melodic proximity; suppressed whenever upstream CSI alignment is unreliable.",
            "details": mel_details_public,
        },
        {
            "id": "harmony_correspondence",
            "nameEn": "Harmonic & Chord Progression Match",
            "nameZh": "和声背景与和弦匹配度",
            "score": harm_cmp["rootAndQualityMatchRate"],
            "rootMatchRate": harm_cmp["rootMatchRate"],
            "status": harm_cmp["status"],
            "simpleConclusion": harm_cmp["simpleConclusion"],
            "numericEvidence": (
                f"Root match: {harm_cmp['rootMatchRate']*100:.0f}% · Root+Quality match: {harm_cmp['rootAndQualityMatchRate']*100:.0f}% · Comp: {harm_cmp.get('comparableWindows', 0)} windows · N.C.: A {harm_cmp['ncRatioA']*100:.0f}% / B {harm_cmp['ncRatioB']*100:.0f}%"
                if harm_cmp["rootMatchRate"] is not None
                else f"Status: {harm_cmp['status']}"
            ),
            "musicalEvidence": harm_cmp["musicalEvidence"],
            "method": "Beat-synchronous CQT chord template recognition compared per matched section's 0.10s fineTimeMap after optimal transposition.",
            "limitations": "Template differences may reflect bass inversions, passing tones, or mix noise rather than deliberate arranger chord substitution.",
            "alignedChords": harm_cmp.get("alignedChords", []),
        },
        {
            "id": "alignment_transposition",
            "nameEn": "Cover Song Identification & Key Shift",
            "nameZh": "同源片段识别与录制覆盖率",
            "score": work_csi_score,
            "coverageA": round(cov_a, 3),
            "coverageB": round(cov_b, 3),
            "csiQmaxNorm": csi_qnorm,
            "csiZScore": csi_z,
            "status": "computed",
            "simpleConclusion": (
                f"CSI detected {len(segs)} matched section(s) at {alignment['bestShiftSemitones']:+d} st (Q/minLen={csi_qnorm if csi_qnorm is not None else work_csi_score:.2f}, Z={csi_z if csi_z is not None else 0:.1f}); "
                f"recording coverage is {cov_a*100:.0f}% of A and {cov_b*100:.0f}% of B."
                if segs
                else f"No reliable shared musical sections found (CSI Z={csi_z if csi_z is not None else 0:.1f})."
            ),
            "numericEvidence": (
                f"Best shift: {alignment['bestShiftSemitones']:+d} st · CSI Q/minLen: {csi_qnorm if csi_qnorm is not None else work_csi_score:.3f} (Z={csi_z if csi_z is not None else 0:.1f}) · "
                f"Recording Cov A: {cov_a*100:.0f}% · Cov B: {cov_b*100:.0f}% · Chroma: {alignment['meanMatchedChroma']:.2f}"
            ),
            "musicalEvidence": (
                ", ".join(f"{s['startA']:.0f}–{s['endA']:.0f}s ↔ {s['startB']:.0f}–{s['endB']:.0f}s" for s in segs[:4])
                if segs
                else "No matched local sections passed Serrà Smith-Waterman significance."
            ),
            "method": "Stage 1: Serrà (2009) Mutual k-NN CRP + Smith-Waterman Qmax across 12 chromatic shifts. Stage 2: 0.10s Fair-Weight Fine DTW per section.",
            "limitations": alignment.get("limitations", ""),
        },
        {
            "id": "tempo_rhythm",
            "nameEn": "Tempo & Rhythmic Pacing",
            "nameZh": "速度与节拍律动对照",
            "score": tempo_sim,
            "status": "computed",
            "simpleConclusion": (
                f"Track A ({bpm_a:.1f} BPM) and Track B ({bpm_b:.1f} BPM) differ in primary beat pulse by {rel_bpm_diff*100:.1f}%."
            ),
            "numericEvidence": f"Primary BPM: {bpm_a:.1f} vs {bpm_b:.1f} ({rel_bpm_diff*100:.1f}% diff) · Raw beat tracker: {feat_a['rawBpm']} vs {feat_b['rawBpm']} BPM",
            "musicalEvidence": dur_ratio_str,
            "method": "Tempogram-verified onset beat tracking with half/double-time candidate inspection.",
            "limitations": "Shared tempos (and half/double-time octaves like 68 vs 136 BPM) occur frequently across unrelated songs and never establish adaptation.",
        },
    ]

    # High-level research synthesis answering the 3 project questions (track-agnostic)
    shift = int(alignment.get("bestShiftSemitones", 0))
    if unrelated_warning:
        what_preserved = "No reliable shared melodic or harmonic sequence was confirmed across the recordings."
        what_changed = f"Both tracks differ substantially in pitch contour, harmony, and/or tempo ({bpm_a:.1f} vs {bpm_b:.1f} BPM)."
        what_connects = "Acoustic evidence alone does not support an adaptation relationship. Check Music Discovery to verify whether any historical connection exists."
    else:
        preserved_parts = [f"Aligned harmonic backbone across {cov_a*100:.0f}% of Track A / {cov_b*100:.0f}% of Track B"]
        if mel_score is not None and mel_score >= 0.45:
            preserved_parts.append(f"vocal pitch contour ({mel_score*100:.0f}% ±1.0 st agreement)")
        if root_match is not None and root_match >= 0.65:
            preserved_parts.append(f"chord roots ({root_match*100:.0f}% match)")
        what_preserved = "; ".join(preserved_parts) + "."

        changed_parts = []
        if shift != 0:
            changed_parts.append(f"transposed pitch center ({shift:+d} semitones between Track B and Track A)")
        if abs(bpm_a - bpm_b) >= 1.5:
            changed_parts.append(f"tempo pacing ({bpm_a:.1f} vs {bpm_b:.1f} BPM)")
        changed_parts.append("vocal language/register, instrumentation balance, and local chord voicings")
        what_changed = "; ".join(changed_parts).capitalize() + "."

        what_connects = (
            "Strong acoustic alignment indicates shared melodic/harmonic material across transposition; "
            "verify discographic credits, covers, and scholarly sources in Music Discovery."
        )

    return {
        "policyNote": "Reports 4 musicologically distinct, alignment-backed metrics with separate Track A/B denominators and no fabricated overall song %.",
        "unrelatedWarning": unrelated_warning,
        "unrelatedMessage": (
            "Weak or divergent musical alignment detected. These tracks do not exhibit sustained shared melody or harmony—do not infer historical adaptation."
            if unrelated_warning
            else None
        ),
        "researchSynthesis": {
            "whatIsPreserved": what_preserved,
            "whatHasChanged": what_changed,
            "whatConnectsThem": what_connects,
        },
        "localSimilarityCurve": local_curve_enriched,
        "alignedChords": harm_cmp.get("alignedChords", []),
        "dimensions": dimensions,
    }
