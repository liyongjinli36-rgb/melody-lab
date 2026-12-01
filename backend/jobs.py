from __future__ import annotations

import json
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.config import ANALYSIS_VERSION, CACHE_DIR, TRACKS_DIR
from backend.services.alignment import align_audio_tracks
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

    def _pair_align_cache_path(self, hash_a: str, hash_b: str) -> Path:
        return CACHE_DIR / f"align_{hash_a}_{hash_b}_{ANALYSIS_VERSION}.json"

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

    def load_cached_alignment(self, hash_a: str, hash_b: str) -> Optional[Dict[str, Any]]:
        p = self._pair_align_cache_path(hash_a, hash_b)
        if p.exists():
            return json.loads(p.read_text(encoding="utf-8"))
        return None

    def save_cached_alignment(self, hash_a: str, hash_b: str, payload: Dict[str, Any]) -> None:
        p = self._pair_align_cache_path(hash_a, hash_b)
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

    def start_analysis(self, track_ids: List[str], force_recompute: bool = False, run_stems: bool = True) -> Dict[str, Any]:
        if len(track_ids) < 2:
            raise ValueError("At least two tracks (Track A and Track B) are required for comparison.")

        job_id = f"job_{uuid.uuid4().hex[:10]}"
        cancel_ev = threading.Event()
        device = detect_compute_device()

        stages = [
            {"id": "audio_read", "label": "Audio Validation & Reading", "status": "pending"},
            {"id": "stems", "label": "Demucs Source Separation", "status": "pending" if run_stems else "skipped"},
            {"id": "basic_features", "label": "Tempo, Key & Energy Features", "status": "pending"},
            {"id": "alignment", "label": "12-Transposition Music Alignment", "status": "pending"},
            {"id": "melody", "label": "Vocal Melody F0 & MIDI", "status": "pending"},
            {"id": "harmony", "label": "Beat-Aligned Chord & Roman Analysis", "status": "pending"},
            {"id": "similarity", "label": "Musicological Correspondence Metrics", "status": "pending"},
        ]

        job_state: Dict[str, Any] = {
            "jobId": job_id,
            "trackIds": track_ids,
            "status": "queued",
            "progress": 0.0,
            "currentStage": "audio_read",
            "detail": "Preparing analysis pipeline...",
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
                "alignments": {},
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
            self._update_progress(job_id, stage_id="audio_read", stage_status="done", progress=5.0)

            # Stage: Optional Demucs Stems FIRST so Features, Alignment, Melody, Harmony all benefit from isolated vocals & instrumental!
            if run_stems:
                self._update_progress(job_id, stage_id="stems", stage_status="running", progress=6.0, detail="Initializing Demucs (htdemucs)...")
                stems_span = 52.0  # 6% -> 58%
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
                        pct = 6.0 + overall_stem_frac * stems_span
                        rem_audio = max(0.0, (tot_sec - proc_sec) + remaining_other_dur)
                        est_eta = (rem_audio / max(0.25, speed_x)) + (total_audio_sec * 0.04)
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

                self._update_progress(job_id, stage_id="stems", stage_status="done", progress=58.0)

            base_pct = 58.0 if run_stems else 10.0
            track_analyses: Dict[str, Dict[str, Any]] = {}
            all_cached = True
            n_tracks = len(records)

            # Stage: Basic Features
            self._update_progress(
                job_id,
                stage_id="basic_features",
                stage_status="running",
                progress=base_pct + 2.0,
                detail="Extracting canonical BPM, key profile & vocal/instrumental energy balance...",
            )
            for idx, rec in enumerate(records):
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
                t_dir = TRACKS_DIR / tid
                vox_p = t_dir / "stems" / "vocals.wav"
                inst_p = t_dir / "stems" / "instrumental.wav"
                drums_p = t_dir / "stems" / "drums.wav"
                bass_p = t_dir / "stems" / "bass.wav"
                other_p = t_dir / "stems" / "other.wav"
                cached = None if force_recompute else self.load_cached_track_analysis(rec["fileHash"])
                # Recompute if Demucs stems became newly available since cache was written
                if cached and (not vox_p.exists() or cached.get("melody", {}).get("sourceStem") == "vocals"):
                    track_analyses[tid] = cached
                else:
                    all_cached = False
                    feats = extract_basic_features(
                        t_dir / "working.wav",
                        vocal_wav=vox_p if vox_p.exists() else None,
                        inst_wav=inst_p if inst_p.exists() else None,
                        drums_wav=drums_p if drums_p.exists() else None,
                        bass_wav=bass_p if bass_p.exists() else None,
                        other_wav=other_p if other_p.exists() else None,
                    )
                    track_analyses[tid] = {"features": feats}
                with self._lock:
                    self._jobs[job_id]["results"]["tracks"][tid] = dict(track_analyses[tid])
            self._update_progress(job_id, stage_id="basic_features", stage_status="done", progress=base_pct + 10.0)

            # Stage: 12-Transposition Music Alignment
            self._update_progress(
                job_id,
                stage_id="alignment",
                stage_status="running",
                progress=base_pct + 12.0,
                detail="Searching 12 chromatic transpositions & DTW phrase alignment...",
            )
            pairs = [(records[0], records[1])]
            if len(records) >= 3:
                pairs.extend([(records[0], records[2]), (records[1], records[2])])

            alignments: Dict[str, Any] = {}
            for rec_a, rec_b in pairs:
                if cancel_ev.is_set():
                    return
                id_a, id_b = rec_a["trackId"], rec_b["trackId"]
                pair_key = f"{id_a}__{id_b}"
                cached_al = None if force_recompute else self.load_cached_alignment(rec_a["fileHash"], rec_b["fileHash"])
                if cached_al:
                    alignments[pair_key] = cached_al
                else:
                    all_cached = False
                    inst_a = TRACKS_DIR / id_a / "stems" / "instrumental.wav"
                    inst_b = TRACKS_DIR / id_b / "stems" / "instrumental.wav"
                    vox_a = TRACKS_DIR / id_a / "stems" / "vocals.wav"
                    vox_b = TRACKS_DIR / id_b / "stems" / "vocals.wav"
                    src_a = inst_a if inst_a.exists() else (TRACKS_DIR / id_a / "working.wav")
                    src_b = inst_b if inst_b.exists() else (TRACKS_DIR / id_b / "working.wav")
                    al = align_audio_tracks(
                        src_a,
                        src_b,
                        vocal_a_path=vox_a if vox_a.exists() else None,
                        vocal_b_path=vox_b if vox_b.exists() else None,
                    )
                    alignments[pair_key] = al
                    self.save_cached_alignment(rec_a["fileHash"], rec_b["fileHash"], al)

            with self._lock:
                self._jobs[job_id]["results"]["alignments"] = alignments
            self._update_progress(job_id, stage_id="alignment", stage_status="done", progress=base_pct + 20.0)

            # Stage: Melody Extraction (on isolated Demucs vocals when available)
            self._update_progress(
                job_id,
                stage_id="melody",
                stage_status="running",
                progress=base_pct + 22.0,
                detail="Extracting vocal melody F0 (E2–A5) & MIDI notes...",
            )
            for idx, rec in enumerate(records):
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
                t_dir = TRACKS_DIR / tid
                vox_p = t_dir / "stems" / "vocals.wav"
                use_vocal = vox_p.exists()
                if "melody" not in track_analyses[tid] or force_recompute or (use_vocal and track_analyses[tid].get("melody", {}).get("sourceStem") != "vocals"):
                    all_cached = False
                    src_wav = vox_p if use_vocal else (t_dir / "working.wav")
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
            self._update_progress(job_id, stage_id="melody", stage_status="done", progress=90.0)

            # Stage: Harmony & Chords
            self._update_progress(
                job_id,
                stage_id="harmony",
                stage_status="running",
                progress=92.0,
                detail="Extracting beat-synchronous chords & Roman numeral progressions...",
            )
            for idx, rec in enumerate(records):
                if cancel_ev.is_set():
                    return
                tid = rec["trackId"]
                t_dir = TRACKS_DIR / tid
                inst_p = t_dir / "stems" / "instrumental.wav"
                use_inst = inst_p.exists()
                if "harmony" not in track_analyses[tid] or force_recompute or (use_inst and track_analyses[tid].get("harmony", {}).get("sourceStem") != "instrumental"):
                    all_cached = False
                    src_wav = inst_p if use_inst else (t_dir / "working.wav")
                    harm = analyze_harmony(
                        src_wav,
                        tonic_semitone=int(track_analyses[tid]["features"]["tonicSemitone"]),
                        beat_timestamps=track_analyses[tid]["features"]["beatTimestamps"],
                        used_inst_stem=use_inst,
                    )
                    track_analyses[tid]["harmony"] = harm
                    self.save_cached_track_analysis(rec["fileHash"], track_analyses[tid])
                with self._lock:
                    self._jobs[job_id]["results"]["tracks"][tid] = dict(track_analyses[tid])
            self._update_progress(job_id, stage_id="harmony", stage_status="done", progress=96.0)

            # Stage: Musicological Correspondence Metrics
            self._update_progress(
                job_id,
                stage_id="similarity",
                stage_status="running",
                progress=98.0,
                detail="Computing aligned melody & chord correspondence metrics...",
                eta_sec=1,
            )
            comparisons: Dict[str, Any] = {}
            for rec_a, rec_b in pairs:
                if cancel_ev.is_set():
                    return
                pair_key = f"{rec_a['trackId']}__{rec_b['trackId']}"
                sim = compute_pairwise_similarity(
                    track_analyses[rec_a["trackId"]],
                    track_analyses[rec_b["trackId"]],
                    alignment=alignments.get(pair_key),
                )
                comparisons[pair_key] = sim

            with self._lock:
                job = self._jobs[job_id]
                if not cancel_ev.is_set():
                    job["results"]["comparisons"] = comparisons
                    job["cacheHit"] = all_cached
                    job["status"] = "completed"
                    job["progress"] = 100.0
                    job["etaSec"] = 0
                    job["elapsedSec"] = round(max(0.0, time.monotonic() - self._start_mono[job_id]), 1)
                    job["detail"] = "All musicological analysis stages completed"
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
