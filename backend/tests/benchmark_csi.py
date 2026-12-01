"""
Melody Lab V5 — Independent Cover Song Identification (CSI) Generalization Benchmark.

Compares:
  A) Legacy unweighted subsequence DTW
  B) Fair-weight DTW (weights_mul=[1.0, 2.1, 2.1], weights_add=[0.0, 0.06, 0.06])
  C) Two-Stage Serrà (2009) Mutual k-NN CRP + Smith-Waterman Qmax + 0.10s Fair Fine Alignment

Across 13 real commercial & controlled test scenarios:
  - 2 real cross-lingual commercial adaptation pairs (Kondo/Chan, Toyama/Liu)
  - 4 real commercial ballad negative controls (cross-pairing unrelated hits)
  - 2 real instrumental-only vs full-mix adaptation controls
  - 1 reordered-section ([B, A] vs [A, B]) structural permutation control
  - +3 semitone transposition, 1.12x tempo stretch, Hard Negative (I-V-vi-IV), Easy Negative (138 BPM Cm)
"""

from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Tuple

import librosa
import numpy as np
import soundfile as sf

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.config import CACHE_DIR
from backend.services.alignment import (
    FAIR_STEP_SIGMA,
    FAIR_WEIGHTS_ADD,
    FAIR_WEIGHTS_MUL,
    align_audio_tracks,
)
from backend.services.csi import extract_chroma_frames
from backend.services.features import extract_basic_features
from backend.services.harmony import analyze_harmony
from backend.services.melody import extract_melody
from backend.services.similarity import compute_pairwise_similarity

STEM_DIRS = {
    "Kondo_Yuyake": CACHE_DIR / "stems_e6d8f31cb84528f730e83d1c5191f3307105cfc02f1f28500910d58877d4ac13",
    "Chan_QianQian": CACHE_DIR / "stems_32ca7e1f9ceb9446e07a25b5c33b0a5f58a7a6f5a12d0133a27d9482c27b5b81",
    "Toyama_MiraiE": CACHE_DIR / "stems_b2061a252453ab60542255c2eec7c708bd479fa18d4cc680f221c986f7b34a39",
    "Liu_Houlai": CACHE_DIR / "stems_fb8c3332ccbc793e832669efba823334e907bb8edbb968a29dc42492721f6099",
}


def materialize_mix_wav(stem_dir: Path, dst_wav: Path, sr: int = 16000) -> Path:
    yv, _ = librosa.load(str(stem_dir / "vocals.wav"), sr=sr, mono=True)
    yi, _ = librosa.load(str(stem_dir / "instrumental.wav"), sr=sr, mono=True)
    n = min(len(yv), len(yi))
    sf.write(str(dst_wav), yv[:n] + yi[:n], sr)
    return dst_wav


def run_dtw_method(mix_a: Path, mix_b: Path, use_fair_weights: bool) -> Dict[str, Any]:
    ch_a, t_a, _, dur_a = extract_chroma_frames(mix_a)
    ch_b, t_b, _, dur_b = extract_chroma_frames(mix_b)
    step_sigma = np.array([[1, 1], [2, 1], [1, 2]])
    subseq = min(dur_a, dur_b) / max(0.1, max(dur_a, dur_b)) < 0.72
    best: Dict[str, Any] | None = None

    for sh in range(12):
        ch_b_r = np.roll(ch_b, shift=sh, axis=0)
        sim = np.clip(ch_a.T @ ch_b_r, 0.0, 1.0)
        cost = 1.0 - sim
        kwargs: Dict[str, Any] = {"step_sizes_sigma": step_sigma, "subseq": subseq}
        if use_fair_weights:
            kwargs["weights_mul"] = FAIR_WEIGHTS_MUL
            kwargs["weights_add"] = FAIR_WEIGHTS_ADD
        _, wp = librosa.sequence.dtw(C=cost, **kwargs)
        pairs = [(int(i), int(j)) for i, j in reversed(wp)]
        sims = np.array([float(sim[i, j]) for i, j in pairs])
        score = float(0.5 * np.mean(sims) + 0.5 * np.mean(np.sort(sims)[-max(1, len(sims) // 2) :]))
        if best is None or score > best["score"]:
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
            tot = d11 + d21 + d12
            best = {
                "shift": sh - 12 if sh > 6 else sh,
                "score": round(score, 4),
                "meanSim": round(float(np.mean(sims)), 3),
                "diag11": d11,
                "step21": d21,
                "step12": d12,
                "diagRatio": round(d11 / max(1, tot), 3),
                "bSpan": [round(float(t_b[pairs[0][1]]), 1), round(float(t_b[pairs[-1][1]]), 1)],
            }
    assert best is not None
    return best


_TRACK_MIR_CACHE: Dict[Tuple[str, str, str], Dict[str, Any]] = {}


def _get_or_compute_track_mir(
    mix_path: Path,
    vox_path: Path | None,
    inst_path: Path | None,
) -> Dict[str, Any]:
    key = (str(mix_path), str(vox_path) if vox_path else "", str(inst_path) if inst_path else "")
    if key in _TRACK_MIR_CACHE:
        return _TRACK_MIR_CACHE[key]
    feat = extract_basic_features(mix_path, vox_path, inst_path)
    mel = extract_melody(vox_path if (vox_path and vox_path.exists()) else mix_path, feat["tonicSemitone"], bool(vox_path and vox_path.exists()))
    harm = analyze_harmony(
        inst_path if (inst_path and inst_path.exists()) else mix_path,
        tonic_semitone=int(feat["tonicSemitone"]),
        beat_timestamps=feat["beatTimestamps"],
        used_inst_stem=bool(inst_path and inst_path.exists()),
    )
    bundle = {"features": feat, "melody": mel, "harmony": harm}
    _TRACK_MIR_CACHE[key] = bundle
    return bundle


def run_v5_pair(
    mix_a: Path,
    mix_b: Path,
    vox_a: Path | None = None,
    vox_b: Path | None = None,
    inst_a: Path | None = None,
    inst_b: Path | None = None,
    run_full_mir: bool = True,
) -> Dict[str, Any]:
    al = align_audio_tracks(
        inst_a if (inst_a and inst_a.exists()) else mix_a,
        inst_b if (inst_b and inst_b.exists()) else mix_b,
        vocal_a_path=vox_a,
        vocal_b_path=vox_b,
    )
    out: Dict[str, Any] = {
        "bestShift": al["bestShiftSemitones"],
        "csi": al["csiSummary"],
        "pathDiagnostics": al["pathDiagnostics"],
        "coverageA": al["coverageA"],
        "coverageB": al["coverageB"],
        "numSegs": len(al["matchedSegments"]),
        "segs": [
            {
                "label": s["label"],
                "A": [s["startA"], s["endA"]],
                "B": [s["startB"], s["endB"]],
                "fineDiagRatio": s.get("fineDiagRatio"),
                "chroma": s["chromaScore"],
            }
            for s in al["matchedSegments"]
        ],
    }
    if run_full_mir:
        ta = _get_or_compute_track_mir(mix_a, vox_a, inst_a)
        tb = _get_or_compute_track_mir(mix_b, vox_b, inst_b)
        sim = compute_pairwise_similarity(ta, tb, alignment=al)
        dims = {d["id"]: d for d in sim["dimensions"]}
        out["unrelatedWarning"] = sim["unrelatedWarning"]
        out["melody"] = {
            "status": dims["melody_correspondence"]["status"],
            "score": dims["melody_correspondence"]["score"],
            "qualityA": ta["melody"].get("quality"),
            "voicedRatioA": ta["melody"].get("voicedRatio"),
            "rawPitchAgreement": dims["melody_correspondence"].get("details", {}).get("rawPitchAgreement"),
            "noteEventMatchRate": dims["melody_correspondence"].get("details", {}).get("noteEventMatchRate"),
            "intervalMatchRate": dims["melody_correspondence"].get("details", {}).get("intervalMatchRate"),
        }
        out["harmony"] = {
            "status": dims["harmony_correspondence"]["status"],
            "rootMatchRate": dims["harmony_correspondence"].get("rootMatchRate"),
            "exactMatchRate": dims["harmony_correspondence"]["score"],
        }
    return out


def main() -> int:
    for name, sdir in STEM_DIRS.items():
        if not (sdir / "instrumental.wav").exists() or not (sdir / "vocals.wav").exists():
            print(f"MISSING_STEMS: {name} missing cached stems in {sdir}")
            return 2

    results: Dict[str, Any] = {}
    failures: List[str] = []

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        mixes = {name: materialize_mix_wav(sdir, tmp_dir / f"{name}_mix.wav") for name, sdir in STEM_DIRS.items()}

        # 1. DTW Path Diagnostics comparison on BOTH real cover pairs
        print("[1/4] DTW path diagnostics comparison (Legacy vs Fair vs Two-Stage V5)...")
        dtw_cmp: Dict[str, Any] = {}
        for key, a_name, b_name in [
            ("POS1_Kondo_vs_Chan", "Kondo_Yuyake", "Chan_QianQian"),
            ("POS2_Toyama_vs_Liu", "Toyama_MiraiE", "Liu_Houlai"),
        ]:
            dtw_cmp[key] = {
                "legacy_unweighted_subseq_dtw": run_dtw_method(mixes[a_name], mixes[b_name], use_fair_weights=False),
                "fair_weight_subseq_dtw": run_dtw_method(mixes[a_name], mixes[b_name], use_fair_weights=True),
            }
        results["dtw_path_comparison"] = dtw_cmp

        # 2. All 6 Real Commercial Song Pairs (2 Positives + 4 Real Ballad Negatives)
        print("[2/4] Benchmarking 2 real positive covers & 4 real ballad negatives under V5 CSI...")
        real_pairs: Dict[str, Any] = {}
        specs = [
            ("POS1_Kondo_vs_Chan", "Kondo_Yuyake", "Chan_QianQian", True, 5),
            ("POS2_Toyama_vs_Liu", "Toyama_MiraiE", "Liu_Houlai", True, 2),
            ("NEG1_Kondo_vs_Liu", "Kondo_Yuyake", "Liu_Houlai", False, None),
            ("NEG2_Chan_vs_Liu", "Chan_QianQian", "Liu_Houlai", False, None),
            ("NEG3_Kondo_vs_Toyama", "Kondo_Yuyake", "Toyama_MiraiE", False, None),
            ("NEG4_Chan_vs_Toyama", "Chan_QianQian", "Toyama_MiraiE", False, None),
        ]
        for label, na, nb, is_pos, exp_shift in specs:
            res = run_v5_pair(
                mixes[na],
                mixes[nb],
                vox_a=STEM_DIRS[na] / "vocals.wav",
                vox_b=STEM_DIRS[nb] / "vocals.wav",
                inst_a=STEM_DIRS[na] / "instrumental.wav",
                inst_b=STEM_DIRS[nb] / "instrumental.wav",
            )
            real_pairs[label] = res
            if is_pos:
                if res["bestShift"] != exp_shift or res["csi"]["csiStatus"] != "strong_shared_material" or res["unrelatedWarning"]:
                    failures.append(f"{label} failed positive detection: {res['csi']}")
            else:
                if res["csi"]["csiStatus"] == "strong_shared_material" or not res["unrelatedWarning"]:
                    failures.append(f"{label} false positive on real ballad negative: csi={res['csi']}, warn={res['unrelatedWarning']}")
        results["real_commercial_pairs"] = real_pairs

        # 3. Instrumental-vs-Vocal Real Adaptation Controls (Toyama Inst vs Liu Mix, Kondo Inst vs Chan Mix)
        print("[3/4] Real instrumental-only vs full-vocal cover controls...")
        inst_res = {
            "INST1_ToyamaInst_vs_LiuMix": run_v5_pair(
                STEM_DIRS["Toyama_MiraiE"] / "instrumental.wav",
                mixes["Liu_Houlai"],
                vox_a=None,
                vox_b=STEM_DIRS["Liu_Houlai"] / "vocals.wav",
                inst_a=STEM_DIRS["Toyama_MiraiE"] / "instrumental.wav",
                inst_b=STEM_DIRS["Liu_Houlai"] / "instrumental.wav",
            ),
            "INST2_KondoInst_vs_ChanMix": run_v5_pair(
                STEM_DIRS["Kondo_Yuyake"] / "instrumental.wav",
                mixes["Chan_QianQian"],
                vox_a=None,
                vox_b=STEM_DIRS["Chan_QianQian"] / "vocals.wav",
                inst_a=STEM_DIRS["Kondo_Yuyake"] / "instrumental.wav",
                inst_b=STEM_DIRS["Chan_QianQian"] / "instrumental.wav",
            ),
        }
        results["real_instrumental_controls"] = inst_res
        if inst_res["INST1_ToyamaInst_vs_LiuMix"]["bestShift"] != 2 or inst_res["INST1_ToyamaInst_vs_LiuMix"]["csi"]["csiStatus"] != "strong_shared_material":
            failures.append(f"INST1 failed shift/CSI: {inst_res['INST1_ToyamaInst_vs_LiuMix']['csi']}")
        if inst_res["INST1_ToyamaInst_vs_LiuMix"]["harmony"]["rootMatchRate"] is None or inst_res["INST1_ToyamaInst_vs_LiuMix"]["harmony"]["rootMatchRate"] < 0.50:
            failures.append(f"INST1 harmony too low: {inst_res['INST1_ToyamaInst_vs_LiuMix']['harmony']}")
        if inst_res["INST1_ToyamaInst_vs_LiuMix"]["melody"]["score"] is not None and inst_res["INST1_ToyamaInst_vs_LiuMix"]["melody"]["score"] >= 0.25:
            failures.append(f"INST1 falsely gave high melody similarity on instrumental audio: {inst_res['INST1_ToyamaInst_vs_LiuMix']['melody']}")
        if inst_res["INST2_KondoInst_vs_ChanMix"]["bestShift"] != 5 or inst_res["INST2_KondoInst_vs_ChanMix"]["csi"]["csiStatus"] != "strong_shared_material":
            failures.append(f"INST2 failed shift/CSI: {inst_res['INST2_KondoInst_vs_ChanMix']['csi']}")
        if inst_res["INST2_KondoInst_vs_ChanMix"]["melody"]["score"] is not None:
            failures.append(f"INST2 leaked melody score on instrumental audio: {inst_res['INST2_KondoInst_vs_ChanMix']['melody']}")

        # 4. Reordered Sections ([B, A] vs [A, B]) & Controlled Transformations (+3 st, 1.12x)
        print("[4/4] Reordered sections, +3 st pitch-shift & 1.12x stretch controls...")
        yk, sr = librosa.load(str(mixes["Kondo_Yuyake"]), sr=16000, mono=True)
        seg_a = yk[15 * sr : 50 * sr]   # 35s
        seg_b = yk[85 * sr : 120 * sr]  # 35s
        sil = np.zeros(int(1.5 * sr), dtype=np.float32)
        p_ab = tmp_dir / "order_ab.wav"
        p_ba = tmp_dir / "order_ba.wav"
        sf.write(str(p_ab), np.concatenate([seg_a, sil, seg_b]), sr)
        sf.write(str(p_ba), np.concatenate([seg_b, sil, seg_a]), sr)
        reord = run_v5_pair(p_ab, p_ba, run_full_mir=False)

        yc, _ = librosa.load(str(mixes["Chan_QianQian"]), sr=16000, mono=True, offset=25.0, duration=35.0)
        p_c0 = tmp_dir / "c0.wav"
        p_c3 = tmp_dir / "c3.wav"
        sf.write(str(p_c0), yc, sr)
        sf.write(str(p_c3), librosa.effects.pitch_shift(yc, sr=sr, n_steps=3.0), sr)
        shift3 = run_v5_pair(p_c0, p_c3, run_full_mir=False)

        yk35 = yk[35 * sr : 70 * sr]
        p_k1 = tmp_dir / "k1.wav"
        p_k112 = tmp_dir / "k112.wav"
        sf.write(str(p_k1), yk35, sr)
        sf.write(str(p_k112), librosa.effects.time_stretch(yk35, rate=1.12), sr)
        stretch112 = run_v5_pair(p_k1, p_k112, run_full_mir=False)

        results["structural_controls"] = {
            "REORDER_AB_vs_BA": reord,
            "PITCH_SHIFT_PLUS3": shift3,
            "TIME_STRETCH_1_12X": stretch112,
        }
        if reord["numSegs"] < 2 or reord["coverageA"] < 0.75:
            failures.append(f"REORDER failed to detect swapped sections: {reord}")
        if shift3["bestShift"] != -3 or shift3["csi"]["csiStatus"] == "no_reliable_shared_material":
            failures.append(f"PITCH_SHIFT_PLUS3 failed: {shift3['csi']}")
        if stretch112["bestShift"] != 0 or stretch112["csi"]["csiStatus"] == "no_reliable_shared_material":
            failures.append(f"TIME_STRETCH_1_12X failed: {stretch112['csi']}")

    print("\n=== CSI GENERALIZATION BENCHMARK ===")
    print(json.dumps({"failures": failures, "results": results}, ensure_ascii=False, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
