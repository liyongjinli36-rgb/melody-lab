from __future__ import annotations

import hashlib
import json
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.config import ANALYSIS_VERSION, CACHE_DIR, TRACKS_DIR
from backend.services.features import extract_basic_features
from backend.services.harmony import analyze_harmony
from backend.services.melody import extract_melody, write_standard_midi
from backend.services.similarity import compute_pairwise_similarity
from backend.services.stems import detect_compute_device, separate_stems


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class JobManager:
    def __init__(self) -> None:
        self._executor = ThreadPoolExecutor(max_workers=2)
        self._lock = threading.Lock()
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._start_mono: Dict[str, float] = {}
        self._cancel_flags: Dict[str, threading.Event] = {}

    def _track_cache_path(self, file_hash: str) -> Path:
        return CACHE_DIR / f"track_{file_hash}_{ANALYSIS_VERSION}.json"

    def load_track_record(self, track_id: str) -> Dict[str, Any]:
        meta_path = TRACKS_DIR / track_id / "meta.json"
        if not meta_path.exists():
            raise FileNotFoundError(f"Track '{track_id}' not found.")
        return json.loads(meta_path.read_text(encoding="utf-8"))

    def save_track_record(self, track_id: str, data: Dict[str, Any]) -> None:
        meta_path = TRACKS_DIR / track_id / "meta.json"
        meta_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    def load_track_lyrics(self, track_id: str) -> Optional[Dict[str, Any]]:
        lyr_path = TRACKS_DIR / track_id / "lyrics.json"
        if not lyr_path.exists():
            return None
        return json.loads(lyr_path.read_text(encoding="utf-8"))

    def load_cached_track_analysis(self, file_hash: str) -> Optional[Dict[str, Any]]:
        p = self._track_cache_path(file_hash)
        if p.exists():
            return json.loads(p.read_text(encoding="utf-8"))
        return None

    def save_cached_track_analysis(self, file_hash: str, payload: Dict[str, Any]) -> None:
        p = self._track_cache_path(file_hash)
        p.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return None
            copy = json.loads(json.dumps(job))
            if copy["status"] in ("queued", "running") and job_id in self._start_mono:
                copy["elapsedSec"] = round(max(0.0, time.monotonic() - self._start_mono[job_id]), 1)
            return copy

    def cancel_job(self, job_id: str) -> bool:
        with self._lock:
            ev = self._cancel_flags.get(job_id)
            job = self._jobs.get(job_id)
            if not ev or not job:
                return False
            ev.set()
            if job["status"] in ("queued", "running"):
                job["status"] = "cancelled"
                job["etaSec"] = 0
                job["detail"] = "Cancelled by user"
                job["updatedAt"] = _now_iso()
            return True

    def start_analysis(self, track_ids: List[str], force_recompute: bool = False, run_stems: bool = False) -> Dict[str, Any]:
        if len(track_ids) < 2:
            raise ValueError("At least two tracks (Track A and Track B) are required for comparison.")

        job_id = f"job_{uuid.uuid4().hex[:10]}"
        cancel_ev = threading.Event()
        device = detect_compute_device()

        stages = [
            {"id": "audio_read", "label": "Audio Validation & Reading", "status": "pending"},
            {"id": "basic_features", "label": "Basic MIR Features (BPM / Key / Chroma / MFCC)", "status": "pending"},
            {"id": "stems", "label": "Demucs Source Separation", "status": "pending" if run_stems else "skipped"},
            {"id": "melody", "label": "Melody F0 & MIDI Extraction", "status": "pending"},
            {"id": "harmony", "label": "Harmonic & Chord Progression Analysis", "status": "pending"},
            {"id": "similarity", "label": "Cross-Track Quantitative Similarity", "status": "pending"},
        ]

        job_state: Dict[str, Any] = {
            "jobId": job_id,
            "trackIds": track_ids,
            "status": "queued",
            "progress": 0.0,
            "currentStage": "audio_read",
            "detail": "Preparing audio pipeline...",
            "elapsedSec": 0.0,
            "etaSec": None,
            "speedX": None,
            "device": device,
            "cacheHit": False,
            "error": None,
            "createdAt": _now_iso(),
            "updatedAt": _now_iso(),
            "stages": stages,
            "results": {
                "tracks": {},
                "comparisons": {},
            },
        }

        with self._lock:
            self._jobs[job_id] = job_state
            self._start_mono[job_id] = time.monotonic()
            self._cancel_flags[job_id] = cancel_ev

        self._executor.submit(self._run_job, job_id, track_ids, force_recompute, run_stems)
        return self.get_job(job_id)  # type: ignore

    def _update_progress(
        self,
        job_id: str,
        *,
        stage_id: Optional[str] = None,
        stage_status: Optional[str] = None,
        progress: Optional[float] = None,
        detail: Optional[str] = None,
        eta_sec: Optional[float] = None,
        speed_x: Optional[float] = None,
        device: Optional[str] = None,
    ) -> None:
        with self._lock:
            job = self._jobs[job_id]
            if stage_id and stage_status:
                for st in job["stages"]:
                    if st["id"] == stage_id:
                        st["status"] = stage_status
                if stage_status == "running":
                    job["currentStage"] = stage_id
            if progress is not None:
                job["progress"] = round(min(100.0, max(0.0, progress)), 1)
            if detail is not None:
                job["detail"] = detail
            elapsed = max(0.0, time.monotonic() - self._start_mono[job_id])
            job["elapsedSec"] = round(elapsed, 1)
            if eta_sec is not None:
                job["etaSec"] = max(0, int(round(eta_sec)))
            elif job["progress"] > 2.0 and job["progress"] < 99.9:
                job["etaSec"] = max(1, int(round(elapsed * (100.0 - job["progress"]) / job["progress"])))
            if speed_x is not None:
                job["speedX"] = round(speed_x, 1)
            if device is not None:
                job["device"] = device
            job["updatedAt"] = _now_iso()

    def _run_job(self, job_id: str, track_ids: List[str], force_recompute: bool, run_stems: bool) -> None:
        cancel_ev = self._cancel_flags[job_id]
        try:
            with self._lock:
                self._jobs[job_id]["status"] = "running"
                self._jobs[job_id]["updatedAt"] = _now_iso()

            self._update_progress(job_id, stage_id="audio_read", stage_status="running", progress=3.0, detail="Validating uploaded audio files...")
            records = [self.load_track_record(tid) for tid in track_ids]
            total_audio_sec = sum(float(r.get("durationSec", 60.0)) for r in records)
            if cancel_ev.is_set():
                return
            self._update_progress(job_id, stage_id="audio_read", stage_status="done", progress=6.0)

            track_analyses: Dict[str, Dict[str, Any]] = {}
            all_cached = True

            # Stage: Basic Features (6% -> 18%)
            self._update_progress(job_id, stage_id="basic_features", stage_status="running", progress=8.0, detail="Extracting BPM, key, spectral & structure features...")
            n_tracks = len(records)
            for idx, rec in enumerate(records):
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
                self._update_progress(
                    job_id,
                    progress=8.0 + (idx / n_tracks) * 10.0,
                    detail=f"Analyzing Track {rec.get('slot', idx+1)} ({rec['title']}) · BPM / Key / Chroma...",
                )
                cached = None if force_recompute else self.load_cached_track_analysis(rec["fileHash"])
                if cached:
                    track_analyses[tid] = cached
                else:
                    all_cached = False
                    working_wav = TRACKS_DIR / tid / "working.wav"
                    feats = extract_basic_features(working_wav)
                    track_analyses[tid] = {"features": feats}
                with self._lock:
                    self._jobs[job_id]["results"]["tracks"][tid] = dict(track_analyses[tid])
            self._update_progress(job_id, stage_id="basic_features", stage_status="done", progress=18.0)

            # Stage: Optional Demucs Stems (18% -> 76%) with real chunk-by-chunk ETA
            if run_stems:
                self._update_progress(job_id, stage_id="stems", stage_status="running", progress=18.5, detail="Initializing Demucs (htdemucs) model...")
                stems_span = 57.5  # 18% -> 75.5%
                durations = [float(r.get("durationSec", 60.0)) for r in records]
                sum_dur = max(1.0, sum(durations))
                cum_dur_before = 0.0

                for idx, rec in enumerate(records):
                    if cancel_ev.is_set():
                        return
                    tid = rec["trackId"]
                    t_dir = TRACKS_DIR / tid
                    track_dur = durations[idx]
                    remaining_other_dur = sum(durations[idx + 1 :])

                    def on_stem_chunk(
                        frac: float,
                        proc_sec: float,
                        tot_sec: float,
                        speed_x: float,
                        c_idx: int,
                        tot_chunks: int,
                        dev: str,
                    ) -> None:
                        overall_stem_frac = (cum_dur_before + frac * track_dur) / sum_dur
                        pct = 18.0 + overall_stem_frac * stems_span
                        rem_audio = max(0.0, (tot_sec - proc_sec) + remaining_other_dur)
                        # Remaining stems time + ~0.04x audio length for pYIN/harmony
                        est_eta = (rem_audio / max(0.25, speed_x)) + (total_audio_sec * 0.035)
                        p_mm, p_ss = divmod(int(proc_sec), 60)
                        t_mm, t_ss = divmod(int(tot_sec), 60)
                        self._update_progress(
                            job_id,
                            progress=pct,
                            eta_sec=est_eta,
                            speed_x=speed_x,
                            device=dev,
                            detail=(
                                f"Demucs · Track {rec.get('slot', idx+1)}《{rec['title']}》 "
                                f"{p_mm:02d}:{p_ss:02d}/{t_mm:02d}:{t_ss:02d} "
                                f"(Chunk {c_idx}/{tot_chunks} · {speed_x:.1f}x {dev.upper()})"
                            ),
                        )

                    res = separate_stems(
                        t_dir / "working.wav",
                        t_dir / "stems",
                        file_hash=rec.get("fileHash"),
                        progress_cb=on_stem_chunk,
                        cancel_event=cancel_ev,
                    )
                    if res["status"] == "cancelled" or cancel_ev.is_set():
                        return
                    rec["availableStems"] = res["stems"]
                    rec["stemsStatus"] = res["status"]
                    rec["stemsMessage"] = res["message"]
                    self.save_track_record(tid, rec)
                    cum_dur_before += track_dur

                self._update_progress(job_id, stage_id="stems", stage_status="done", progress=76.0)

            melody_start = 76.0 if run_stems else 22.0
            harmony_start = 88.0 if run_stems else 60.0

            # Stage: Melody Extraction + MIDI file generation
            self._update_progress(
                job_id,
                stage_id="melody",
                stage_status="running",
                progress=melody_start,
                detail="Extracting pYIN F0 melody contour & MIDI notes...",
            )
            for idx, rec in enumerate(records):
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
                t_dir = TRACKS_DIR / tid
                vocals_wav = t_dir / "stems" / "vocals.wav"
                use_vocal = vocals_wav.exists()
                # Re-extract melody cleanly if vocal stem became available or uncached
                if "melody" not in track_analyses[tid] or force_recompute or (use_vocal and track_analyses[tid].get("melody", {}).get("sourceStem") != "vocals"):
                    self._update_progress(
                        job_id,
                        progress=melody_start + (idx / n_tracks) * (harmony_start - melody_start),
                        detail=f"Extracting melody F0 · Track {rec.get('slot', idx+1)}《{rec['title']}》 ({'Vocal stem' if use_vocal else 'Mix'})...",
                    )
                    src_wav = vocals_wav if use_vocal else (t_dir / "working.wav")
                    mel = extract_melody(
                        src_wav,
                        tonic_semitone=int(track_analyses[tid]["features"]["tonicSemitone"]),
                        used_vocal_stem=use_vocal,
                    )
                    track_analyses[tid]["melody"] = mel
                    if mel["notes"]:
                        write_standard_midi(
                            mel["notes"],
                            t_dir / "melody.mid",
                            bpm=float(track_analyses[tid]["features"]["bpm"]),
                        )
                with self._lock:
                    self._jobs[job_id]["results"]["tracks"][tid] = dict(track_analyses[tid])
            self._update_progress(job_id, stage_id="melody", stage_status="done", progress=harmony_start)

            # Stage: Harmony & Chords
            self._update_progress(
                job_id,
                stage_id="harmony",
                stage_status="running",
                progress=harmony_start + 1.0,
                detail="Matching chord progressions & 12-bin Chroma...",
            )
            for idx, rec in enumerate(records):
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
                t_dir = TRACKS_DIR / tid
                inst_wav = t_dir / "stems" / "instrumental.wav"
                if "harmony" not in track_analyses[tid] or force_recompute or inst_wav.exists():
                    src_wav = inst_wav if inst_wav.exists() else (t_dir / "working.wav")
                    harm = analyze_harmony(
                        src_wav,
                        tonic_semitone=int(track_analyses[tid]["features"]["tonicSemitone"]),
                        beat_timestamps=track_analyses[tid]["features"]["beatTimestamps"],
                    )
                    track_analyses[tid]["harmony"] = harm
                    self.save_cached_track_analysis(rec["fileHash"], track_analyses[tid])
                with self._lock:
                    self._jobs[job_id]["results"]["tracks"][tid] = dict(track_analyses[tid])
            self._update_progress(job_id, stage_id="harmony", stage_status="done", progress=95.0)

            # Stage: Pairwise Similarity
            self._update_progress(
                job_id,
                stage_id="similarity",
                stage_status="running",
                progress=96.0,
                detail="Computing transposition-invariant DTW & pairwise similarity...",
                eta_sec=1,
            )
            comparisons: Dict[str, Any] = {}
            lyrics_map: Dict[str, str] = {}
            for tid in track_ids:
                lyr = self.load_track_lyrics(tid)
                lyrics_map[tid] = lyr.get("text", "") if lyr else ""

            pairs = [(track_ids[0], track_ids[1])]
            if len(track_ids) >= 3:
                pairs.extend([(track_ids[0], track_ids[2]), (track_ids[1], track_ids[2])])

            for a_id, b_id in pairs:
                if cancel_ev.is_set():
                    return
                sim = compute_pairwise_similarity(
                    track_analyses[a_id],
                    track_analyses[b_id],
                    lyrics_a=lyrics_map.get(a_id),
                    lyrics_b=lyrics_map.get(b_id),
                )
                comparisons[f"{a_id}__{b_id}"] = sim

            with self._lock:
                job = self._jobs[job_id]
                if not cancel_ev.is_set():
                    job["results"]["comparisons"] = comparisons
                    job["cacheHit"] = all_cached
                    job["status"] = "completed"
                    job["progress"] = 100.0
                    job["etaSec"] = 0
                    job["elapsedSec"] = round(max(0.0, time.monotonic() - self._start_mono[job_id]), 1)
                    job["detail"] = "All MIR analysis stages completed"
                    job["currentStage"] = "completed"
                    job["updatedAt"] = _now_iso()
            self._update_progress(job_id, stage_id="similarity", stage_status="done", progress=100.0, eta_sec=0)

        except Exception as exc:
            with self._lock:
                job = self._jobs[job_id]
                job["status"] = "failed"
                job["etaSec"] = 0
                job["error"] = str(exc)
                job["detail"] = f"Failed: {exc}"
                job["updatedAt"] = _now_iso()
                for st in job["stages"]:
                    if st["status"] == "running":
                        st["status"] = "failed"


job_manager = JobManager()
