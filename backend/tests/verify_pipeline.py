"""
Real-audio end-to-end verification suite for Melody Lab FastAPI backend.
Synthesizes real musical WAV signals and exercises:
  1. Identical audio repeat & SHA-256 cache hit
  2. +3 semitone transposed comparison
  3. 1.15x tempo-scaled comparison
  4. Unrelated song comparison (triggers unrelatedWarning)
  5. Cover-style arrangement variation
  6. Manual TXT/LRC lyrics import & DeepSeek graceful fallback (no API key)
  7. Corrupted file rejection without polluting prior state
  8. Phrase remix rendering
"""

from __future__ import annotations

import os
import sys
import tempfile
import time
from pathlib import Path
from typing import List, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import numpy as np
import soundfile as sf
from fastapi.testclient import TestClient

# Ensure DeepSeek key is unset during graceful-fallback test
os.environ.pop("DEEPSEEK_API_KEY", None)

from backend.main import app  # noqa: E402

SR = 22050


def synth_song(
    path: Path,
    melody_notes: List[Tuple[int, float]],
    bpm: float = 120.0,
    timbre: str = "bright",
) -> None:
    beat_sec = 60.0 / bpm
    total_dur = sum(d * beat_sec for _, d in melody_notes) + 0.2
    t_all = np.linspace(0, total_dur, int(SR * total_dur), endpoint=False)
    sig = np.zeros_like(t_all)

    cur_t = 0.0
    for midi, beats in melody_notes:
        dur = beats * beat_sec
        s_idx = int(cur_t * SR)
        e_idx = min(len(sig), int((cur_t + dur * 0.92) * SR))
        tt = np.arange(e_idx - s_idx) / SR
        freq = 440.0 * (2.0 ** ((midi - 69) / 12.0))
        env = np.minimum(1.0, tt / 0.02) * np.exp(-1.5 * tt / max(0.2, dur))

        if timbre == "bright":
            wave = 0.65 * np.sin(2 * np.pi * freq * tt) + 0.25 * np.sin(4 * np.pi * freq * tt)
        else:
            wave = 0.55 * np.sin(2 * np.pi * freq * tt) + 0.20 * np.sin(6 * np.pi * freq * tt) + 0.12 * np.sin(np.pi * freq * tt)

        sig[s_idx:e_idx] += wave * env
        cur_t += dur

    # Add subtle steady kick pulse on beats so beat tracker locks cleanly
    beat_idx = 0
    while beat_idx * beat_sec < total_dur - 0.1:
        b_s = int(beat_idx * beat_sec * SR)
        b_e = min(len(sig), b_s + int(0.08 * SR))
        tt = np.arange(b_e - b_s) / SR
        kick = 0.28 * np.sin(2 * np.pi * 65 * tt) * np.exp(-35 * tt)
        sig[b_s:b_e] += kick
        beat_idx += 1

    sig = sig / max(1.0, np.max(np.abs(sig))) * 0.85
    sf.write(str(path), sig, SR, subtype="PCM_16")


def wait_job(client: TestClient, job_id: str, timeout: float = 45.0) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        res = client.get(f"/api/jobs/{job_id}")
        assert res.status_code == 200
        job = res.json()
        if job["status"] in ("completed", "failed", "cancelled"):
            return job
        time.sleep(0.25)
    raise TimeoutError(f"Job {job_id} timed out")


def run_all() -> None:
    client = TestClient(app)

    # Clean storage before test
    assert client.delete("/api/storage/cleanup").status_code == 200

    health = client.get("/api/health").json()
    assert health["status"] == "ok"
    print("[PASS] /api/health:", health)

    base_melody = [
        (60, 1.0), (62, 1.0), (64, 1.0), (67, 1.0),
        (69, 1.5), (67, 0.5), (64, 1.0), (60, 1.0),
        (65, 1.0), (64, 1.0), (62, 1.0), (60, 1.0),
        (67, 1.5), (64, 0.5), (62, 1.0), (60, 1.0),
    ]
    transposed_melody = [(m + 3, d) for m, d in base_melody]
    unrelated_melody = [
        (73, 0.5), (61, 0.5), (70, 1.0), (66, 0.5),
        (74, 1.5), (63, 0.5), (71, 1.0), (62, 1.0),
        (75, 0.75), (64, 0.75), (68, 1.5), (61, 1.0),
    ]

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        f_base = tmp_dir / "base.wav"
        f_trans = tmp_dir / "transposed.wav"
        f_fast = tmp_dir / "fast.wav"
        f_cover = tmp_dir / "cover.wav"
        f_unrel = tmp_dir / "unrelated.wav"
        f_bad = tmp_dir / "corrupt.mp3"

        synth_song(f_base, base_melody, bpm=100.0, timbre="bright")
        synth_song(f_trans, transposed_melody, bpm=100.0, timbre="bright")
        synth_song(f_fast, base_melody, bpm=116.0, timbre="bright")
        synth_song(f_cover, transposed_melody, bpm=104.0, timbre="warm")
        synth_song(f_unrel, unrelated_melody, bpm=138.0, timbre="warm")
        f_bad.write_bytes(b"NOT_REAL_AUDIO_CONTENT_1234567890" * 10)

        def upload(p: Path, slot: str) -> dict:
            with p.open("rb") as fh:
                r = client.post("/api/tracks/upload", files={"file": (p.name, fh, "audio/wav")}, data={"slot": slot})
            assert r.status_code == 200, r.text
            return r.json()

        t_base1 = upload(f_base, "A")
        t_base2 = upload(f_base, "B")
        t_trans = upload(f_trans, "B")
        t_fast = upload(f_fast, "B")
        t_cover = upload(f_cover, "B")
        t_unrel = upload(f_unrel, "B")

        # 1. Identical repeat + MIDI export + audio streaming
        j_ident = client.post("/api/jobs/analyze", json={"trackIds": [t_base1["trackId"], t_base2["trackId"]]}).json()
        res_ident = wait_job(client, j_ident["jobId"])
        assert res_ident["status"] == "completed", res_ident
        comp_ident = list(res_ident["results"]["comparisons"].values())[0]
        scores_ident = {d["id"]: d["score"] for d in comp_ident["dimensions"]}
        assert scores_ident["melodic"] >= 0.95, scores_ident
        assert scores_ident["harmonic"] >= 0.98, scores_ident
        assert client.get(f"/api/tracks/{t_base1['trackId']}/midi").status_code == 200
        assert client.get(f"/api/tracks/{t_base1['trackId']}/audio/working").status_code == 200
        print("[PASS] 1. Identical repeat scores:", scores_ident)

        # Re-run identical -> verify SHA-256 cacheHit
        j_cached = client.post("/api/jobs/analyze", json={"trackIds": [t_base1["trackId"], t_base2["trackId"]]}).json()
        res_cached = wait_job(client, j_cached["jobId"])
        assert res_cached["cacheHit"] is True
        print("[PASS] 1b. SHA-256 cache hit verified")

        # 2. Transposed (+3 semitones)
        j_trans = client.post("/api/jobs/analyze", json={"trackIds": [t_base1["trackId"], t_trans["trackId"]]}).json()
        res_trans = wait_job(client, j_trans["jobId"])
        comp_trans = list(res_trans["results"]["comparisons"].values())[0]
        scores_trans = {d["id"]: d["score"] for d in comp_trans["dimensions"]}
        assert scores_trans["melodic"] >= 0.80, scores_trans
        print("[PASS] 2. +3 semitone transposed scores:", scores_trans)

        # 3. Time-stretched (100 -> 116 BPM)
        j_fast = client.post("/api/jobs/analyze", json={"trackIds": [t_base1["trackId"], t_fast["trackId"]]}).json()
        res_fast = wait_job(client, j_fast["jobId"])
        comp_fast = list(res_fast["results"]["comparisons"].values())[0]
        scores_fast = {d["id"]: d["score"] for d in comp_fast["dimensions"]}
        assert scores_fast["melodic"] >= 0.80, scores_fast
        print("[PASS] 3. Tempo-scaled (1.16x) scores:", scores_fast)

        # 4. Unrelated song -> unrelatedWarning == True
        j_unrel = client.post("/api/jobs/analyze", json={"trackIds": [t_base1["trackId"], t_unrel["trackId"]]}).json()
        res_unrel = wait_job(client, j_unrel["jobId"])
        comp_unrel = list(res_unrel["results"]["comparisons"].values())[0]
        scores_unrel = {d["id"]: d["score"] for d in comp_unrel["dimensions"]}
        assert scores_unrel["melodic"] < scores_trans["melodic"], (scores_unrel, scores_trans)
        assert comp_unrel["unrelatedWarning"] is True, comp_unrel
        print("[PASS] 4. Unrelated song comparison:", scores_unrel, "warning=", comp_unrel["unrelatedWarning"])

        # 5. Cover-style arrangement variation
        j_cover = client.post("/api/jobs/analyze", json={"trackIds": [t_base1["trackId"], t_cover["trackId"]]}).json()
        res_cover = wait_job(client, j_cover["jobId"])
        comp_cover = list(res_cover["results"]["comparisons"].values())[0]
        scores_cover = {d["id"]: d["score"] for d in comp_cover["dimensions"]}
        assert scores_cover["melodic"] >= 0.78, scores_cover
        print("[PASS] 5. Cover-style variation scores:", scores_cover)

        # 6. Manual lyrics import + graceful DeepSeek fallback (no key)
        r_lyr_a = client.post(
            f"/api/tracks/{t_base1['trackId']}/lyrics",
            json={"mode": "lrc", "content": "[00:01.00] Sunset road ahead\n[00:04.00] Holding onto dreams"},
        )
        r_lyr_b = client.post(
            f"/api/tracks/{t_cover['trackId']}/lyrics",
            json={"mode": "txt", "content": "Sunset road ahead\nParting in the evening"},
        )
        assert r_lyr_a.status_code == 200 and r_lyr_b.status_code == 200
        r_sim_lyr = client.post("/api/tracks/compare-lyrics", json={"trackIds": [t_base1["trackId"], t_cover["trackId"]]})
        assert r_sim_lyr.status_code == 200
        lyr_dim = [d for d in r_sim_lyr.json()["dimensions"] if d["id"] == "lyrical"][0]
        assert lyr_dim["score"] is not None and lyr_dim["score"] > 0.2, lyr_dim

        r_ai = client.post(
            "/api/ai/interpret",
            json={"trackAId": t_base1["trackId"], "trackBId": t_cover["trackId"], "task": "compare_songs", "targetLanguage": "en"},
        )
        assert r_ai.status_code == 200 and r_ai.json()["status"] == "not_configured"
        print("[PASS] 6. Lyrics import & DeepSeek graceful no-key fallback")

        # 7. Corrupted audio rejected cleanly without breaking existing cached data
        with f_bad.open("rb") as fh:
            r_bad = client.post("/api/tracks/upload", files={"file": ("corrupt.mp3", fh, "audio/mpeg")}, data={"slot": "B"})
        assert r_bad.status_code == 400
        assert client.get(f"/api/tracks/{t_base1['trackId']}").status_code == 200
        print("[PASS] 7. Invalid audio rejected cleanly (HTTP 400); prior tracks intact")

        # 8. Experimental phrase remix render
        r_mix = client.post(
            "/api/remix/render",
            json={"vocalTrackId": t_cover["trackId"], "instrumentalTrackId": t_base1["trackId"], "startSec": 0.0, "durationSec": 8.0, "forceIncompatible": True},
        )
        assert r_mix.status_code == 200 and r_mix.json()["status"] == "ready"
        assert client.get(r_mix.json()["audioUrl"]).status_code == 200
        print("[PASS] 8. Experimental phrase remix rendered & streamed:", r_mix.json()["message"])

    # Clean up test artifacts
    client.delete("/api/storage/cleanup")
    print("\nALL 8 REAL-AUDIO PIPELINE TESTS PASSED.")


if __name__ == "__main__":
    run_all()
