from __future__ import annotations

import hashlib
import json
import threading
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
from backend.services.stems import separate_stems


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class JobManager:
    def __init__(self) -> None:
        self._executor = ThreadPoolExecutor(max_workers=2)
        self._lock = threading.Lock()
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._cancel_flags: Dict[str, threading.Event] = {}

    def _track_cache_path(self, file_hash: str) -> Path:
        return CACHE_DIR / f"track_{file_hash}_{ANALYSIS_VERSION}.json"

    def _pair_cache_key(self, hashes: List[str], lyrics_hashes: List[str]) -> str:
        joined = "|".join(hashes) + "||" + "|".join(lyrics_hashes) + f"||{ANALYSIS_VERSION}"
        return hashlib.sha256(joined.encode("utf-8")).hexdigest()[:20]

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
            return json.loads(json.dumps(job)) if job else None

    def cancel_job(self, job_id: str) -> bool:
        with self._lock:
            ev = self._cancel_flags.get(job_id)
            job = self._jobs.get(job_id)
            if not ev or not job:
                return False
            ev.set()
            if job["status"] in ("queued", "running"):
                job["status"] = "cancelled"
                job["updatedAt"] = _now_iso()
            return True

    def start_analysis(self, track_ids: List[str], force_recompute: bool = False, run_stems: bool = False) -> Dict[str, Any]:
        if len(track_ids) < 2:
            raise ValueError("At least two tracks (Track A and Track B) are required for comparison.")

        job_id = f"job_{uuid.uuid4().hex[:10]}"
        cancel_ev = threading.Event()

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
            "progress": 0,
            "currentStage": "audio_read",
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
            self._cancel_flags[job_id] = cancel_ev

        self._executor.submit(self._run_job, job_id, track_ids, force_recompute, run_stems)
        return self.get_job(job_id)  # type: ignore

    def _update_stage(self, job_id: str, stage_id: str, status: str, progress: Optional[int] = None) -> None:
        with self._lock:
            job = self._jobs[job_id]
            for st in job["stages"]:
                if st["id"] == stage_id:
                    st["status"] = status
            if status == "running":
                job["currentStage"] = stage_id
            if progress is not None:
                job["progress"] = progress
            job["updatedAt"] = _now_iso()

    def _run_job(self, job_id: str, track_ids: List[str], force_recompute: bool, run_stems: bool) -> None:
        cancel_ev = self._cancel_flags[job_id]
        try:
            with self._lock:
                self._jobs[job_id]["status"] = "running"
                self._jobs[job_id]["updatedAt"] = _now_iso()

            self._update_stage(job_id, "audio_read", "running", 8)
            records = [self.load_track_record(tid) for tid in track_ids]
            if cancel_ev.is_set():
                return
            self._update_stage(job_id, "audio_read", "done", 15)

            track_analyses: Dict[str, Dict[str, Any]] = {}
            all_cached = True

            # Stage: Basic Features
            self._update_stage(job_id, "basic_features", "running", 22)
            for rec in records:
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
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
            self._update_stage(job_id, "basic_features", "done", 40)

            # Stage: Optional Stems
            if run_stems:
                self._update_stage(job_id, "stems", "running", 45)
                for rec in records:
                    if cancel_ev.is_set():
                        return
                    tid = rec["trackId"]
                    t_dir = TRACKS_DIR / tid
                    res = separate_stems(t_dir / "working.wav", t_dir / "stems")
                    rec["availableStems"] = res["stems"]
                    rec["stemsStatus"] = res["status"]
                    rec["stemsMessage"] = res["message"]
                    self.save_track_record(tid, rec)
                self._update_stage(job_id, "stems", "done", 58)

            # Stage: Melody Extraction + MIDI file generation
            self._update_stage(job_id, "melody", "running", 62)
            for rec in records:
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
                t_dir = TRACKS_DIR / tid
                if "melody" not in track_analyses[tid] or force_recompute:
                    vocals_wav = t_dir / "stems" / "vocals.wav"
                    use_vocal = vocals_wav.exists()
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
            self._update_stage(job_id, "melody", "done", 76)

            # Stage: Harmony & Chords
            self._update_stage(job_id, "harmony", "running", 80)
            for rec in records:
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
                t_dir = TRACKS_DIR / tid
                if "harmony" not in track_analyses[tid] or force_recompute:
                    inst_wav = t_dir / "stems" / "instrumental.wav"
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
            self._update_stage(job_id, "harmony", "done", 90)

            # Stage: Pairwise Similarity (A-B, and A-C / B-C if 3rd track present)
            self._update_stage(job_id, "similarity", "running", 94)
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
                    job["progress"] = 100
                    job["currentStage"] = "completed"
                    job["updatedAt"] = _now_iso()
            self._update_stage(job_id, "similarity", "done", 100)

        except Exception as exc:
            with self._lock:
                job = self._jobs[job_id]
                job["status"] = "failed"
                job["error"] = str(exc)
                job["updatedAt"] = _now_iso()
                for st in job["stages"]:
                    if st["status"] == "running":
                        st["status"] = "failed"


job_manager = JobManager()
