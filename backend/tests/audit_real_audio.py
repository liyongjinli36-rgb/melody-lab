"""
Melody Lab v3 Real-Audio & Control Audit Suite.

Validates the full FastAPI + MIR + Discovery + AI-RAG + Remix pipeline using:
  1. Real uploaded MP3 recordings (Kondo Masahiko 'Yuyake no Uta' vs Priscilla Chan 'Chin Chin Kuet Go')
  2. Real audio subclip offset matching
  3. Self-repeat consistency
  4. +3 semitone pitch-shifted positive control
  5. 1.12x time-stretched positive control
  6. Offset subsequence alignment
  7. Hard negative control (same tempo/key pop progression, unrelated melody)
  8. Easy negative control (different BPM/key/style)
  9. Pure instrumental track (no vocals)
 10. Invalid audio upload isolation + Remix strict Demucs stem gating + no-key AI fallback

Safety: Never deletes existing user tracks (trk_a_925f11cc, trk_b_0fc2d04c) or cached Demucs stems.
Any temporary test tracks/files created during this run are cleaned up in a finally block.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import patch

import librosa
import numpy as np
import soundfile as sf
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.config import CACHE_DIR, REMIX_DIR, TRACKS_DIR
from backend.main import app


client = TestClient(app)


def make_harmonic_voice_wave(
    sr: int,
    notes: List[tuple[float, float, float]],
    backing_chords: List[tuple[float, float, List[float]]] | None = None,
    drum_bpm: float | None = None,
) -> np.ndarray:
    """Create rich harmonic polyphonic test audio for controlled negative/instrumental experiments."""
    max_t = 0.0
    for s, d, _ in notes:
        max_t = max(max_t, s + d)
    if backing_chords:
        for s, d, _ in backing_chords:
            max_t = max(max_t, s + d)
    n_samples = int((max_t + 0.5) * sr)
    y = np.zeros(n_samples, dtype=np.float32)

    if backing_chords:
        for start, dur, freqs in backing_chords:
            i0 = int(start * sr)
            i1 = min(n_samples, int((start + dur) * sr))
            if i1 <= i0:
                continue
            t = np.arange(i1 - i0) / sr
            env = np.minimum(1.0, t / 0.03) * np.minimum(1.0, (dur - t) / 0.05)
            pad = np.zeros_like(t)
            for idx, f in enumerate(freqs):
                w = 0.09 if idx == 0 else 0.06
                pad += w * (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t))
            y[i0:i1] += (pad * env).astype(np.float32)

    for start, dur, freq in notes:
        if freq <= 0:
            continue
        i0 = int(start * sr)
        i1 = min(n_samples, int((start + dur) * sr))
        if i1 <= i0:
            continue
        t = np.arange(i1 - i0) / sr
        env = np.minimum(1.0, t / 0.025) * np.minimum(1.0, (dur - t) / 0.04)
        # Prominent vocal-like vibrato + harmonics so pYIN tracks lead melody clearly over light pad
        vib = 1.0 + 0.004 * np.sin(2 * np.pi * 5.2 * t)
        sig = (
            0.48 * np.sin(2 * np.pi * freq * vib * t)
            + 0.22 * np.sin(4 * np.pi * freq * vib * t)
            + 0.08 * np.sin(6 * np.pi * freq * vib * t)
        )
        y[i0:i1] += (sig * env).astype(np.float32)

    if drum_bpm:
        beat = 60.0 / drum_bpm
        t_pos = 0.0
        step = 0
        while t_pos < max_t:
            i0 = int(t_pos * sr)
            dur_s = int(0.06 * sr)
            i1 = min(n_samples, i0 + dur_s)
            if i1 > i0:
                t_loc = np.arange(i1 - i0) / sr
                if step % 2 == 0:
                    y[i0:i1] += (0.28 * np.sin(2 * np.pi * (110 * np.exp(-t_loc * 28)) * t_loc)).astype(np.float32)
                else:
                    rng = np.random.default_rng(step)
                    y[i0:i1] += (0.12 * np.exp(-t_loc * 35) * rng.standard_normal(len(t_loc))).astype(np.float32)
            t_pos += beat * 0.5
            step += 1

    peak = float(np.max(np.abs(y)))
    if peak > 0.9:
        y = y / peak * 0.85
    return y


def poll_job_sync(job_id: str, timeout_sec: float = 180.0) -> Dict[str, Any]:
    t0 = time.perf_counter()
    while time.perf_counter() - t0 < timeout_sec:
        r = client.get(f"/api/jobs/{job_id}")
        assert r.status_code == 200, r.text
        data = r.json()
        if data["status"] in ("completed", "failed", "cancelled"):
            return data
        time.sleep(0.35)
    raise TimeoutError(f"Job {job_id} did not finish within {timeout_sec}s")


def upload_wav_bytes(
    y: np.ndarray,
    sr: int,
    filename: str,
    slot: str,
    created_tracks: List[str],
    created_hashes: List[str],
) -> Dict[str, Any]:
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_path = Path(tf.name)
    try:
        sf.write(str(tmp_path), y, sr)
        with tmp_path.open("rb") as fp:
            r = client.post(
                "/api/tracks/upload",
                data={"slot": slot},
                files={"file": (filename, fp, "audio/wav")},
            )
        assert r.status_code == 200, r.text
        rec = r.json()
        created_tracks.append(rec["trackId"])
        created_hashes.append(rec["fileHash"])
        return rec
    finally:
        tmp_path.unlink(missing_ok=True)


def run_pair_analysis(id_a: str, id_b: str, run_stems: bool = False, force: bool = True) -> Dict[str, Any]:
    r = client.post(
        "/api/jobs/analyze",
        json={"trackIds": [id_a, id_b], "forceRecompute": force, "runStems": run_stems},
    )
    assert r.status_code == 200, r.text
    job = poll_job_sync(r.json()["jobId"])
    assert job["status"] == "completed", f"Job failed: {job}"
    return job


def main() -> int:
    created_tracks: List[str] = []
    created_hashes: List[str] = []
    created_remixes: List[Path] = []
    report: Dict[str, Any] = {}
    failures: List[str] = []

    try:
        # ------------------------------------------------------------------
        # Verify Real MP3 presence (supports Toyama/Liu OR Kondo/Chan uploaded tracks)
        # ------------------------------------------------------------------
        pair_candidates = [
            ("trk_a_099e83a9", "trk_b_a9257a92", 2, "Toyama vs Liu"),
            ("trk_a_925f11cc", "trk_b_0fc2d04c", 5, "Kondo vs Chan"),
        ]
        selected_pair = next(
            (
                cand
                for cand in pair_candidates
                if (TRACKS_DIR / cand[0] / "working.wav").exists() and (TRACKS_DIR / cand[1] / "working.wav").exists()
            ),
            None,
        )
        if selected_pair is None:
            print(
                "MISSING_REAL_MP3: Expected real uploaded tracks in TRACKS_DIR "
                "(trk_a_099e83a9/trk_b_a9257a92 or trk_a_925f11cc/trk_b_0fc2d04c). "
                "Please upload both MP3 files via UploadDeck before running audit_real_audio.py."
            )
            return 2

        real_a_id, real_b_id, expected_shift, pair_label = selected_pair
        wav_a_path = TRACKS_DIR / real_a_id / "working.wav"
        wav_b_path = TRACKS_DIR / real_b_id / "working.wav"

        # ------------------------------------------------------------------
        # 1. Real MP3 Pair: Full V5 CSI + Alignment + MIR Pipeline
        # ------------------------------------------------------------------
        print(f"[Case 1/11] Real MP3 pair ({pair_label}) full V5 pipeline...")
        t0 = time.perf_counter()
        job_real = run_pair_analysis(real_a_id, real_b_id, run_stems=True, force=True)
        elapsed_real = round(time.perf_counter() - t0, 2)
        pair_key = f"{real_a_id}__{real_b_id}"
        al_real = job_real["results"]["alignments"][pair_key]
        comp_real = job_real["results"]["comparisons"][pair_key]
        feat_a = job_real["results"]["tracks"][real_a_id]["features"]
        feat_b = job_real["results"]["tracks"][real_b_id]["features"]
        mel_a = job_real["results"]["tracks"][real_a_id]["melody"]
        mel_b = job_real["results"]["tracks"][real_b_id]["melody"]
        harm_a = job_real["results"]["tracks"][real_a_id]["harmony"]
        harm_b = job_real["results"]["tracks"][real_b_id]["harmony"]

        dims_real = {d["id"]: d for d in comp_real["dimensions"]}
        case1 = {
            "elapsedSec": elapsed_real,
            "bpmA": feat_a["bpm"],
            "rawBpmA": feat_a["rawBpm"],
            "keyA": feat_a["key"],
            "bpmB": feat_b["bpm"],
            "rawBpmB": feat_b["rawBpm"],
            "keyB": feat_b["key"],
            "bestShiftSemitones": al_real["bestShiftSemitones"],
            "csiSummary": al_real.get("csiSummary"),
            "pathDiagnostics": al_real.get("pathDiagnostics"),
            "alignmentQuality": al_real["alignmentQuality"],
            "coverageA": al_real["coverageA"],
            "coverageB": al_real["coverageB"],
            "meanMatchedChroma": al_real["meanMatchedChroma"],
            "matchedSegCount": len(al_real.get("matchedSegments") or []),
            "melodyA": {"quality": mel_a["quality"], "range": mel_a["pitchRange"], "noteCount": mel_a["noteCount"], "voicedRatio": mel_a["voicedRatio"]},
            "melodyB": {"quality": mel_b["quality"], "range": mel_b["pitchRange"], "noteCount": mel_b["noteCount"], "voicedRatio": mel_b["voicedRatio"]},
            "harmonyA": {"ncRatio": harm_a["ncRatio"], "chordCount": len(harm_a["chords"])},
            "harmonyB": {"ncRatio": harm_b["ncRatio"], "chordCount": len(harm_b["chords"])},
            "tempoCandidatesA": feat_a.get("tempoCandidates", []),
            "stemEnergiesA": feat_a.get("stemEnergies", {}),
            "localCurveCount": len(comp_real.get("localSimilarityCurve") or []),
            "crossMatrixShape": [
                len((al_real.get("crossSimilarityMatrix") or {}).get("values") or []),
                len(((al_real.get("crossSimilarityMatrix") or {}).get("values") or [[]])[0]),
            ],
            "rawPitchAgreement": dims_real["melody_correspondence"].get("details", {}).get("rawPitchAgreement"),
            "noteEventMatchRate": dims_real["melody_correspondence"].get("details", {}).get("noteEventMatchRate"),
            "intervalMatchRate": dims_real["melody_correspondence"].get("details", {}).get("intervalMatchRate"),
            "reliableSegmentCount": dims_real["melody_correspondence"].get("details", {}).get("reliableSegmentCount"),
            "dimensions": {k: {"score": v["score"], "status": v["status"], "numericEvidence": v["numericEvidence"]} for k, v in dims_real.items()},
            "unrelatedWarning": comp_real["unrelatedWarning"],
            "phraseWindowCount": len(al_real.get("phraseWindows", [])),
        }

        # MIDI endpoint check
        r_midi = client.get(f"/api/tracks/{real_a_id}/midi")
        case1["midiBytes"] = len(r_midi.content) if r_midi.status_code == 200 else 0
        case1["midiValid"] = r_midi.status_code == 200 and r_midi.content[:4] == b"MThd"

        # Real aligned phrase remix check (Kondo inst + Chan vocals)
        win0 = al_real["phraseWindows"][0]
        r_mix = client.post(
            "/api/remix/render",
            json={
                "vocalTrackId": real_b_id,
                "instrumentalTrackId": real_a_id,
                "vocalStartSec": win0["startB"],
                "vocalEndSec": win0["endB"],
                "instStartSec": win0["startA"],
                "instEndSec": win0["endA"],
                "durationSec": min(14.0, max(8.0, win0["endB"] - win0["startB"])),
                "semitoneShiftOverride": int(al_real["bestShiftSemitones"]),
            },
        )
        assert r_mix.status_code == 200, r_mix.text
        mix_json = r_mix.json()
        case1["remixStatus"] = mix_json.get("status")
        case1["remixShift"] = mix_json.get("semitoneShift")
        case1["remixChordCheck"] = mix_json.get("chordCompatibility")
        if mix_json.get("audioUrl"):
            mix_file = REMIX_DIR / Path(mix_json["audioUrl"]).name
            created_remixes.append(mix_file)
            r_audio = client.get(mix_json["audioUrl"])
            case1["remixHttpStatus"] = r_audio.status_code
            case1["remixWavBytes"] = len(r_audio.content)

        # Discovery check (MusicBrainz + OpenAlex + Crossref)
        r_disc = client.post(
            "/api/discovery/search",
            json={"trackAId": real_a_id, "trackBId": real_b_id, "forceRefresh": True},
        )
        assert r_disc.status_code == 200, r_disc.text
        disc = r_disc.json()
        case1["discovery"] = {
            "mbA": len((disc.get("musicbrainz") or {}).get("trackA") or []),
            "mbB": len((disc.get("musicbrainz") or {}).get("trackB") or []),
            "genealogyNodes": len((disc.get("genealogyGraph") or {}).get("nodes") or []),
            "genealogyEdges": len((disc.get("genealogyGraph") or {}).get("edges") or []),
            "academicPapers": len(disc.get("academicPapers") or []),
            "paperCategories": list({p.get("category") for p in (disc.get("academicPapers") or [])}),
            "sampleDois": [p.get("doi") for p in (disc.get("academicPapers") or [])[:3]],
            "queriesUsed": disc.get("queriesUsed", {}),
        }

        # DeepSeek missing-key graceful fallback check (mock runtime config so user's .env stays untouched)
        with patch(
            "backend.services.ai_assistant.get_runtime_settings",
            return_value={"DEEPSEEK_API_KEY": "", "DEEPSEEK_BASE_URL": "https://api.deepseek.com", "DEEPSEEK_MODEL": "deepseek-chat"},
        ):
            r_ai = client.post(
                "/api/ai/interpret",
                json={
                    "trackAId": real_a_id,
                    "trackBId": real_b_id,
                    "task": "compare_songs",
                    "targetLanguage": "zh",
                    "audienceMode": "researcher",
                },
            )
            assert r_ai.status_code == 200, r_ai.text
            ai_json = r_ai.json()
            case1["aiNoKeyStatus"] = ai_json.get("status")

        report["case1_real_mp3_pair"] = case1
        if al_real["bestShiftSemitones"] != expected_shift:
            failures.append(f"Case 1: expected shift {expected_shift:+d}, got {al_real['bestShiftSemitones']}")
        if comp_real["unrelatedWarning"]:
            failures.append("Case 1: unexpected unrelatedWarning=True on adaptation pair")
        if case1.get("remixStatus") != "ready" or not case1["midiValid"]:
            failures.append("Case 1: remix or MIDI failed")
        if case1["aiNoKeyStatus"] != "not_configured":
            failures.append(f"Case 1: expected aiNoKeyStatus=not_configured, got {case1['aiNoKeyStatus']}")
        if case1["crossMatrixShape"][0] < 10 or case1["localCurveCount"] < 10:
            failures.append(f"Case 1: V4 similarity matrix or curve missing: {case1['crossMatrixShape']}, {case1['localCurveCount']}")

        # Load slices of real audio at 22050 Hz for Cases 2-6, 8, 9
        sr_test = 22050
        y_real_a, _ = librosa.load(str(wav_a_path), sr=sr_test, mono=True, offset=35.0, duration=40.0)
        y_real_b, _ = librosa.load(str(wav_b_path), sr=sr_test, mono=True, offset=20.0, duration=75.0)
        y_a_clip35 = y_real_a[: int(35.0 * sr_test)]

        # ------------------------------------------------------------------
        # 2. Real Partial Offset Sub-clip (Kondo 55-90s vs Chan 20-95s)
        # ------------------------------------------------------------------
        print("[Case 2/10] Real audio partial offset clip...")
        y_real_a_55, _ = librosa.load(str(wav_a_path), sr=sr_test, mono=True, offset=55.0, duration=32.0)
        t2a = upload_wav_bytes(y_real_a_55, sr_test, "kondo_55_87.wav", "C", created_tracks, created_hashes)
        t2b = upload_wav_bytes(y_real_b, sr_test, "chan_20_95.wav", "B", created_tracks, created_hashes)
        job2 = run_pair_analysis(t2a["trackId"], t2b["trackId"], run_stems=False)
        al2 = job2["results"]["alignments"][f"{t2a['trackId']}__{t2b['trackId']}"]
        comp2 = job2["results"]["comparisons"][f"{t2a['trackId']}__{t2b['trackId']}"]
        report["case2_real_partial_offset"] = {
            "bestShiftSemitones": al2["bestShiftSemitones"],
            "coverageA": al2["coverageA"],
            "alignmentQuality": al2["alignmentQuality"],
            "unrelatedWarning": comp2["unrelatedWarning"],
            "firstMatchedSeg": al2["matchedSegments"][0] if al2["matchedSegments"] else None,
        }
        if al2["bestShiftSemitones"] != expected_shift or al2["coverageA"] < 0.4:
            failures.append(f"Case 2: failed real offset alignment ({al2['bestShiftSemitones']} != {expected_shift}, covA={al2['coverageA']})")

        # ------------------------------------------------------------------
        # 3. Self-Repeat Consistency
        # ------------------------------------------------------------------
        print("[Case 3/10] Self-repeat consistency...")
        t3a = upload_wav_bytes(y_a_clip35, sr_test, "self_a.wav", "C", created_tracks, created_hashes)
        t3b = upload_wav_bytes(y_a_clip35, sr_test, "self_b.wav", "B", created_tracks, created_hashes)
        job3 = run_pair_analysis(t3a["trackId"], t3b["trackId"], run_stems=False)
        al3 = job3["results"]["alignments"][f"{t3a['trackId']}__{t3b['trackId']}"]
        comp3 = job3["results"]["comparisons"][f"{t3a['trackId']}__{t3b['trackId']}"]
        dims3 = {d["id"]: d["score"] for d in comp3["dimensions"]}
        report["case3_self_repeat"] = {
            "bestShiftSemitones": al3["bestShiftSemitones"],
            "coverageA": al3["coverageA"],
            "dimensions": dims3,
            "unrelatedWarning": comp3["unrelatedWarning"],
        }
        if al3["bestShiftSemitones"] != 0 or (dims3.get("melody_correspondence") or 0) < 0.9:
            failures.append(f"Case 3: self-repeat consistency low: {report['case3_self_repeat']}")

        # ------------------------------------------------------------------
        # 4. +3 Semitone Artificial Transposition Positive Control
        # ------------------------------------------------------------------
        print("[Case 4/10] +3 semitone pitch-shift positive control...")
        y_b_35 = y_real_b[int(25 * sr_test) : int(60 * sr_test)]
        y_b_shift3 = librosa.effects.pitch_shift(y_b_35, sr=sr_test, n_steps=3.0)
        t4a = upload_wav_bytes(y_b_35, sr_test, "chan_orig35.wav", "C", created_tracks, created_hashes)
        t4b = upload_wav_bytes(y_b_shift3, sr_test, "chan_plus3.wav", "B", created_tracks, created_hashes)
        job4 = run_pair_analysis(t4a["trackId"], t4b["trackId"], run_stems=False)
        al4 = job4["results"]["alignments"][f"{t4a['trackId']}__{t4b['trackId']}"]
        comp4 = job4["results"]["comparisons"][f"{t4a['trackId']}__{t4b['trackId']}"]
        report["case4_plus3_transposition"] = {
            "bestShiftSemitones": al4["bestShiftSemitones"],
            "coverageA": al4["coverageA"],
            "meanMatchedChroma": al4["meanMatchedChroma"],
            "alignmentQuality": al4["alignmentQuality"],
            "unrelatedWarning": comp4["unrelatedWarning"],
        }
        if abs(al4["bestShiftSemitones"]) not in (3, 9) or al4["bestShiftSemitones"] != -3:
            # Note: B is +3 higher than A, so shifting B down by -3 aligns B chroma to A.
            failures.append(f"Case 4: expected bestShift=-3 to align +3 track B to A, got {al4['bestShiftSemitones']}")

        # ------------------------------------------------------------------
        # 5. 1.12x Tempo-Stretch Positive Control
        # ------------------------------------------------------------------
        print("[Case 5/10] 1.12x tempo-stretch positive control...")
        y_a_stretch = librosa.effects.time_stretch(y_a_clip35, rate=1.12)
        t5a = upload_wav_bytes(y_a_clip35, sr_test, "kondo_1x.wav", "C", created_tracks, created_hashes)
        t5b = upload_wav_bytes(y_a_stretch, sr_test, "kondo_1_12x.wav", "B", created_tracks, created_hashes)
        job5 = run_pair_analysis(t5a["trackId"], t5b["trackId"], run_stems=False)
        al5 = job5["results"]["alignments"][f"{t5a['trackId']}__{t5b['trackId']}"]
        comp5 = job5["results"]["comparisons"][f"{t5a['trackId']}__{t5b['trackId']}"]
        report["case5_tempo_stretch_1_12x"] = {
            "bpmA": job5["results"]["tracks"][t5a["trackId"]]["features"]["bpm"],
            "bpmB": job5["results"]["tracks"][t5b["trackId"]]["features"]["bpm"],
            "bestShiftSemitones": al5["bestShiftSemitones"],
            "coverageA": al5["coverageA"],
            "unrelatedWarning": comp5["unrelatedWarning"],
        }
        if al5["bestShiftSemitones"] != 0 or al5["coverageA"] < 0.7 or comp5["unrelatedWarning"]:
            failures.append(f"Case 5: 1.12x stretch alignment degraded: {report['case5_tempo_stretch_1_12x']}")

        # ------------------------------------------------------------------
        # 6. Offset Subsequence Alignment (20s-50s subclip vs 0s-85s full clip)
        # ------------------------------------------------------------------
        print("[Case 6/10] Offset subsequence alignment...")
        y_a_85, _ = librosa.load(str(wav_a_path), sr=sr_test, mono=True, offset=0.0, duration=85.0)
        y_a_20_50 = y_a_85[int(20.0 * sr_test) : int(50.0 * sr_test)]
        t6a = upload_wav_bytes(y_a_20_50, sr_test, "kondo_20_50.wav", "C", created_tracks, created_hashes)
        t6b = upload_wav_bytes(y_a_85, sr_test, "kondo_0_85.wav", "B", created_tracks, created_hashes)
        job6 = run_pair_analysis(t6a["trackId"], t6b["trackId"], run_stems=False)
        al6 = job6["results"]["alignments"][f"{t6a['trackId']}__{t6b['trackId']}"]
        seg6 = al6["matchedSegments"][0] if al6["matchedSegments"] else {}
        report["case6_subsequence_offset"] = {
            "bestShiftSemitones": al6["bestShiftSemitones"],
            "coverageA": al6["coverageA"],
            "coverageB": al6["coverageB"],
            "matchedSeg0": seg6,
        }
        if (
            al6["bestShiftSemitones"] != 0
            or al6["coverageA"] < 0.7
            or al6["coverageB"] > 0.70
            or not (16.0 <= seg6.get("startB", -1) <= 24.0)
            or seg6.get("durationB", 99.0) > 36.0
        ):
            failures.append(f"Case 6: subsequence coverage/startB inaccurate: {report['case6_subsequence_offset']}")

        # ------------------------------------------------------------------
        # 7. Hard Negative Control: Same BPM (67) + Same Key & I-V-vi-IV progression, Completely Different Melody
        # ------------------------------------------------------------------
        print("[Case 7/10] Hard negative control (same tempo/key/I-V-vi-IV, different melody)...")
        beat = 60.0 / 67.0
        # Both share identical E Major I-V-vi-IV backing loop, but contrasting vocal melodies
        e_chords = [
            (0 * beat, 4 * beat, [164.81, 329.63, 415.30, 493.88]),  # E
            (4 * beat, 4 * beat, [123.47, 246.94, 311.13, 369.99]),  # B
            (8 * beat, 4 * beat, [138.59, 277.18, 329.63, 415.30]),  # C#m
            (12 * beat, 4 * beat, [110.00, 220.00, 277.18, 329.63]), # A
        ]
        chords_x, chords_y = [], []
        notes_x, notes_y = [], []
        # Motif X: tight stepwise lower register (E4 -> F#4 -> G#4 -> F#4 -> E4)
        motif_x = [329.63, 369.99, 415.30, 369.99, 329.63, 329.63, 369.99, 329.63]
        # Motif Y: wide descending chromatic/leap high phrasing (B4 -> E4 -> C#5 -> F#4 -> D#5 -> G#4 -> E5 -> B4)
        motif_y = [493.88, 329.63, 554.37, 369.99, 622.25, 415.30, 659.25, 493.88]
        for rep in range(3):
            off = rep * 16 * beat
            for s, d, fr in e_chords:
                chords_x.append((off + s, d, fr))
                chords_y.append((off + s, d, fr))
            for idx in range(8):
                notes_x.append((off + idx * 2 * beat, 1.8 * beat, motif_x[idx]))
                notes_y.append((off + idx * 2 * beat, 1.8 * beat, motif_y[idx]))
        y_hard_a = make_harmonic_voice_wave(sr_test, notes_x, chords_x, drum_bpm=67.0)
        y_hard_b = make_harmonic_voice_wave(sr_test, notes_y, chords_y, drum_bpm=67.0)
        t7a = upload_wav_bytes(y_hard_a, sr_test, "hard_neg_a.wav", "C", created_tracks, created_hashes)
        t7b = upload_wav_bytes(y_hard_b, sr_test, "hard_neg_b.wav", "B", created_tracks, created_hashes)
        job7 = run_pair_analysis(t7a["trackId"], t7b["trackId"], run_stems=False)
        comp7 = job7["results"]["comparisons"][f"{t7a['trackId']}__{t7b['trackId']}"]
        al7 = job7["results"]["alignments"][f"{t7a['trackId']}__{t7b['trackId']}"]
        dims7 = {d["id"]: d["score"] for d in comp7["dimensions"]}
        report["case7_hard_negative"] = {
            "bestShiftSemitones": al7["bestShiftSemitones"],
            "alignmentQuality": al7["alignmentQuality"],
            "coverageA": al7["coverageA"],
            "dimensions": dims7,
            "unrelatedWarning": comp7["unrelatedWarning"],
        }
        if not comp7["unrelatedWarning"] and (dims7.get("melody_correspondence") or 0) >= 0.45:
            failures.append(f"Case 7: hard negative produced high melody match without warning: {report['case7_hard_negative']}")

        # ------------------------------------------------------------------
        # 8. Easy Negative Control: 138 BPM C Minor Techno/Pulse vs Real Chan Ballad
        # ------------------------------------------------------------------
        print("[Case 8/10] Easy negative control (138 BPM Cm vs Chan 67 BPM E Major)...")
        beat_fast = 60.0 / 138.0
        cm_chords = []
        cm_notes = []
        cm_freqs = [261.63, 311.13, 392.00, 349.23, 293.66, 233.08]
        for bar in range(16):
            off = bar * 4 * beat_fast
            cm_chords.append((off, 4 * beat_fast, [130.81, 261.63, 311.13, 392.00] if bar % 2 == 0 else [174.61, 349.23, 415.30, 523.25]))
            for j in range(4):
                cm_notes.append((off + j * beat_fast, 0.7 * beat_fast, cm_freqs[(bar + j) % len(cm_freqs)]))
        y_easy_neg = make_harmonic_voice_wave(sr_test, cm_notes, cm_chords, drum_bpm=138.0)
        y_real_b_35 = y_real_b[: int(35.0 * sr_test)]
        t8a = upload_wav_bytes(y_real_b_35, sr_test, "chan_35s.wav", "C", created_tracks, created_hashes)
        t8b = upload_wav_bytes(y_easy_neg, sr_test, "fast_cm_neg.wav", "B", created_tracks, created_hashes)
        job8 = run_pair_analysis(t8a["trackId"], t8b["trackId"], run_stems=False)
        comp8 = job8["results"]["comparisons"][f"{t8a['trackId']}__{t8b['trackId']}"]
        al8 = job8["results"]["alignments"][f"{t8a['trackId']}__{t8b['trackId']}"]
        report["case8_easy_negative"] = {
            "alignmentQuality": al8["alignmentQuality"],
            "coverageA": al8["coverageA"],
            "meanMatchedChroma": al8["meanMatchedChroma"],
            "unrelatedWarning": comp8["unrelatedWarning"],
            "dimensions": {d["id"]: d["score"] for d in comp8["dimensions"]},
        }
        if not comp8["unrelatedWarning"]:
            failures.append(f"Case 8: easy negative did not trigger unrelatedWarning: {report['case8_easy_negative']}")

        # ------------------------------------------------------------------
        # 9. Pure Instrumental / Percussive Non-Vocal Track (no vocal pitch gating)
        # ------------------------------------------------------------------
        print("[Case 9/10] Pure percussive/unvoiced track (melody gate)...")
        rng = np.random.default_rng(42)
        dur9 = int(18.0 * sr_test)
        y_perc = np.zeros(dur9, dtype=np.float32)
        step9 = int(0.45 * sr_test)
        for pos in range(0, dur9 - 1000, step9):
            t_loc = np.arange(min(1800, dur9 - pos)) / sr_test
            y_perc[pos : pos + len(t_loc)] += (0.4 * np.exp(-t_loc * 30) * rng.standard_normal(len(t_loc))).astype(np.float32)
        t9a = upload_wav_bytes(y_perc, sr_test, "pure_perc_no_vocal.wav", "C", created_tracks, created_hashes)
        t9b = upload_wav_bytes(y_a_clip35[:dur9], sr_test, "kondo_18s.wav", "B", created_tracks, created_hashes)
        job9 = run_pair_analysis(t9a["trackId"], t9b["trackId"], run_stems=False)
        mel9 = job9["results"]["tracks"][t9a["trackId"]]["melody"]
        comp9 = job9["results"]["comparisons"][f"{t9a['trackId']}__{t9b['trackId']}"]
        mel_dim9 = next(d for d in comp9["dimensions"] if d["id"] == "melody_correspondence")
        report["case9_instrumental_no_vocal"] = {
            "melodyQuality": mel9["quality"],
            "voicedRatio": mel9["voicedRatio"],
            "noteCount": mel9["noteCount"],
            "melodyDimScore": mel_dim9["score"],
            "melodyDimStatus": mel_dim9["status"],
        }
        if mel9["quality"] != "insufficient_vocal_signal" or mel_dim9["score"] is not None:
            failures.append(f"Case 9: expected insufficient_vocal_signal and score=None, got {report['case9_instrumental_no_vocal']}")

        # ------------------------------------------------------------------
        # 10. Invalid Audio Upload Isolation + Remix Strict Demucs Stems Check
        # ------------------------------------------------------------------
        print("[Case 10/10] Invalid audio isolation & Remix strict stem check...")
        r_bad = client.post(
            "/api/tracks/upload",
            data={"slot": "C"},
            files={"file": ("corrupt.mp3", b"NOT_VALID_AUDIO_BYTES_" * 20, "audio/mpeg")},
        )
        # Try remix using t3a / t3b (which do NOT have Demucs stems separated)
        r_no_stems = client.post(
            "/api/remix/render",
            json={
                "vocalTrackId": t3a["trackId"],
                "instrumentalTrackId": t3b["trackId"],
                "vocalStartSec": 5.0,
                "vocalEndSec": 18.0,
                "durationSec": 13.0,
            },
        )
        assert r_no_stems.status_code == 200, r_no_stems.text
        report["case10_error_isolation_and_stem_gate"] = {
            "badAudioHttpStatus": r_bad.status_code,
            "remixWithoutStemsStatus": r_no_stems.json().get("status"),
        }
        if r_bad.status_code != 400 or r_no_stems.json().get("status") != "stems_required":
            failures.append(f"Case 10: bad status: {report['case10_error_isolation_and_stem_gate']}")

        # ------------------------------------------------------------------
        # 11. Multi-Language Zero-Contamination, Hanzi Ambiguity & AI Citation Verification
        # ------------------------------------------------------------------
        print("[Case 11/11] Multi-language zero-contamination & AI citation integrity...")
        from backend.services.ai_assistant import _extract_validated_citations

        t11a = upload_wav_bytes(y_a_clip35[: int(12 * sr_test)], sr_test, "Someone Like You.wav", "C", created_tracks, created_hashes)
        t11b = upload_wav_bytes(y_real_b[: int(12 * sr_test)], sr_test, "La Vie En Rose.wav", "B", created_tracks, created_hashes)
        client.patch(f"/api/tracks/{t11a['trackId']}/metadata", json={"title": "Someone Like You", "artist": "Adele", "language": "en"})
        client.patch(f"/api/tracks/{t11b['trackId']}/metadata", json={"title": "La Vie en Rose", "artist": "Edith Piaf", "language": "fr"})
        r_disc_11 = client.post("/api/discovery/search", json={"trackAId": t11a["trackId"], "trackBId": t11b["trackId"], "forceRefresh": True})
        assert r_disc_11.status_code == 200, r_disc_11.text
        queries_11 = " ".join((r_disc_11.json().get("queriesUsed") or {}).get("scholar") or [])
        leaked_terms = [kw for kw in ("Cantopop", "Japanese", "Hong Kong", "日曲粤唱") if kw.lower() in queries_11.lower()]

        # Han-only lyrics must NEVER auto-classify as Cantonese ('yue')
        r_han_lyr = client.post(
            f"/api/tracks/{t11a['trackId']}/lyrics",
            json={"mode": "manual", "content": "明天会更好\n轻轻敲醒沉睡的心灵"},
        )
        assert r_han_lyr.status_code == 200, r_han_lyr.text
        han_det = (r_han_lyr.json().get("detectedLanguage") or {}).get("detectedCode")

        r_cmp_lyr = client.post("/api/lyrics/compare", json={"trackAId": t11a["trackId"], "trackBId": t11b["trackId"]})
        assert r_cmp_lyr.status_code == 200, r_cmp_lyr.text

        # AI citation validator must retain real IDs and drop hallucinated IDs
        reg = {"EV_MELODY_CORRESPONDENCE": {"id": "EV_MELODY_CORRESPONDENCE", "type": "acoustic_metric", "label": "Melody"}, "PHR_1": {"id": "PHR_1", "type": "audio_phrase", "label": "Phrase 1"}}
        cit_res = _extract_validated_citations("Evidence [EV_MELODY_CORRESPONDENCE], [PHR_1], and fake [PAPER_99].", reg)
        cit_ids = [c["id"] for c in cit_res]

        report["case11_multilingual_and_citation_guard"] = {
            "leakedEastAsiaQueries": leaked_terms,
            "hanziOnlyDetectedCode": han_det,
            "lyricsCompareStatus": r_cmp_lyr.json().get("status"),
            "validatedCitationIds": cit_ids,
        }
        if leaked_terms or han_det == "yue" or cit_ids != ["EV_MELODY_CORRESPONDENCE", "PHR_1"]:
            failures.append(f"Case 11 failed: {report['case11_multilingual_and_citation_guard']}")

    finally:
        # Clean up ONLY temporary test artifacts (never touch user tracks!)
        protected_ids = {"trk_a_925f11cc", "trk_b_0fc2d04c", "trk_a_099e83a9", "trk_b_a9257a92"}
        for tid in created_tracks:
            if tid not in protected_ids:
                shutil.rmtree(TRACKS_DIR / tid, ignore_errors=True)
        for h in created_hashes:
            if not h:
                continue
            for pat in (f"*{h[:16]}*",):
                for f in CACHE_DIR.glob(pat):
                    if f.is_file():
                        f.unlink(missing_ok=True)
            al_dir = CACHE_DIR / "alignments"
            if al_dir.exists():
                for f in al_dir.glob(f"*{h[:16]}*.json"):
                    f.unlink(missing_ok=True)
        for mf in created_remixes:
            mf.unlink(missing_ok=True)

    print("\n=== AUDIT SUMMARY ===")
    print(json.dumps({"failures": failures, "report": report}, ensure_ascii=False, indent=2))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
