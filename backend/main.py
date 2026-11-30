from __future__ import annotations

import json
import shutil
import uuid
from pathlib import Path
from typing import Any, Dict, Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from backend.config import (
    ANALYSIS_VERSION,
    CACHE_DIR,
    REMIX_DIR,
    TRACKS_DIR,
    get_runtime_settings,
    save_local_deepseek_settings,
)
from backend.jobs import job_manager
from backend.models import (
    AIInterpretRequest,
    AnalyzeRequest,
    DeepSeekSettingsRequest,
    HarmonyOverrideRequest,
    LyricsUpdateRequest,
    MelodyOverrideRequest,
    RemixRequest,
    TrackMetadataUpdate,
)
from backend.services.ai_assistant import interpret_with_deepseek
from backend.services.audio_io import (
    ALLOWED_EXTENSIONS,
    compute_sha256,
    compute_waveform_peaks,
    extract_metadata_and_cover,
    resolve_ffmpeg_exe,
    transcode_to_working_wav,
)
from backend.services.lyrics import (
    parse_lrc_or_txt,
    transcribe_external_asr,
    transcribe_local_whisper,
)
from backend.services.melody import midi_to_name, write_standard_midi
from backend.services.remix import is_rubberband_available, render_experimental_remix
from backend.services.similarity import compute_pairwise_similarity
from backend.services.stems import detect_compute_device, is_demucs_available, separate_stems

app = FastAPI(title="Melody Lab MIR Backend", version=ANALYSIS_VERSION)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> Dict[str, Any]:
    cfg = get_runtime_settings()
    import importlib.util

    return {
        "status": "ok",
        "analysisVersion": ANALYSIS_VERSION,
        "ffmpegAvailable": resolve_ffmpeg_exe() is not None,
        "demucsAvailable": is_demucs_available(),
        "whisperAvailable": importlib.util.find_spec("whisper") is not None,
        "rubberbandAvailable": is_rubberband_available(),
        "computeDevice": detect_compute_device(),
        "deepseekConfigured": bool(cfg.get("DEEPSEEK_API_KEY", "").strip()),
        "deepseekModel": cfg.get("DEEPSEEK_MODEL", "deepseek-chat"),
    }


@app.post("/api/settings/deepseek")
def update_deepseek_settings(req: DeepSeekSettingsRequest) -> Dict[str, Any]:
    save_local_deepseek_settings(req.apiKey, req.baseUrl, req.model)
    cfg = get_runtime_settings()
    return {
        "configured": bool(cfg.get("DEEPSEEK_API_KEY", "").strip()),
        "model": cfg.get("DEEPSEEK_MODEL", "deepseek-chat"),
        "baseUrl": cfg.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com"),
    }


@app.post("/api/tracks/upload")
async def upload_track(
    file: UploadFile = File(...),
    slot: Literal["A", "B", "C"] = Form("A"),
) -> Dict[str, Any]:
    filename = file.filename or "audio.wav"
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported format '{ext}'. Supported formats: MP3, WAV, FLAC, M4A.",
        )

    track_id = f"trk_{slot.lower()}_{uuid.uuid4().hex[:8]}"
    track_dir = TRACKS_DIR / track_id
    track_dir.mkdir(parents=True, exist_ok=True)
    orig_path = track_dir / f"original{ext}"
    working_wav = track_dir / "working.wav"

    try:
        content = await file.read()
        if len(content) < 128:
            raise ValueError("Uploaded file is empty or too small to be valid audio.")
        orig_path.write_bytes(content)

        transcode_to_working_wav(orig_path, working_wav)
        peaks, duration_sec, sr, channels = compute_waveform_peaks(working_wav)
        meta = extract_metadata_and_cover(orig_path, track_dir)
        file_hash = compute_sha256(orig_path)

        cover_path: Path | None = meta["coverPath"]  # type: ignore
        has_cover = cover_path is not None and cover_path.exists()

        record = {
            "trackId": track_id,
            "slot": slot,
            "fileHash": file_hash,
            "originalFilename": filename,
            "format": ext.lstrip(".").upper(),
            "title": str(meta["title"]),
            "artist": str(meta["artist"]),
            "language": str(meta["language"]),
            "durationSec": duration_sec,
            "sampleRate": sr,
            "channels": channels,
            "hasCover": has_cover,
            "coverUrl": f"/api/tracks/{track_id}/cover" if has_cover else None,
            "coverPalette": [],
            "waveformPeaks": peaks,
            "availableStems": ["original", "working"],
            "stemsStatus": "not_run",
            "stemsMessage": None,
        }
        job_manager.save_track_record(track_id, record)
        return record
    except Exception as exc:
        shutil.rmtree(track_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail=f"Invalid audio file: {exc}")


@app.get("/api/tracks")
def list_workspace_tracks() -> Dict[str, Any]:
    """
    Restores the latest uploaded track per slot (A, B, C) along with any cached
    MIR analysis, saved lyrics, and pairwise comparisons so page refreshes or
    navigation never lose uploaded user work.
    """
    slot_latest: Dict[str, tuple[float, Dict[str, Any]]] = {}
    if TRACKS_DIR.exists():
        for t_dir in TRACKS_DIR.iterdir():
            meta_file = t_dir / "meta.json"
            if not meta_file.is_file():
                continue
            try:
                rec = json.loads(meta_file.read_text(encoding="utf-8"))
                slot = rec.get("slot", "A")
                mtime = meta_file.stat().st_mtime
                if slot not in slot_latest or mtime > slot_latest[slot][0]:
                    slot_latest[slot] = (mtime, rec)
            except Exception:
                continue

    tracks: Dict[str, Any] = {}
    analyses: Dict[str, Any] = {}
    lyrics: Dict[str, Any] = {}

    for slot in ("A", "B", "C"):
        if slot not in slot_latest:
            continue
        rec = slot_latest[slot][1]
        tid = rec["trackId"]
        tracks[slot] = rec
        cached = job_manager.load_cached_track_analysis(rec["fileHash"])
        if cached:
            analyses[tid] = cached
        lyr = job_manager.load_track_lyrics(tid)
        if lyr:
            lyrics[tid] = lyr

    comparisons: Dict[str, Any] = {}
    ordered_ids = [tracks[s]["trackId"] for s in ("A", "B", "C") if s in tracks and tracks[s]["trackId"] in analyses]
    pairs = []
    if len(ordered_ids) >= 2:
        pairs.append((ordered_ids[0], ordered_ids[1]))
    if len(ordered_ids) >= 3:
        pairs.extend([(ordered_ids[0], ordered_ids[2]), (ordered_ids[1], ordered_ids[2])])
    for a_id, b_id in pairs:
        if "melody" in analyses[a_id] and "melody" in analyses[b_id]:
            comparisons[f"{a_id}__{b_id}"] = compute_pairwise_similarity(
                analyses[a_id],
                analyses[b_id],
                lyrics_a=(lyrics.get(a_id) or {}).get("text", ""),
                lyrics_b=(lyrics.get(b_id) or {}).get("text", ""),
            )

    return {
        "tracks": tracks,
        "analyses": analyses,
        "lyrics": lyrics,
        "comparisons": comparisons,
    }


@app.get("/api/tracks/{track_id}")
def get_track(track_id: str) -> Dict[str, Any]:
    try:
        rec = job_manager.load_track_record(track_id)
        cached = job_manager.load_cached_track_analysis(rec["fileHash"])
        lyr = job_manager.load_track_lyrics(track_id)
        return {"track": rec, "analysis": cached, "lyrics": lyr}
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track not found")


@app.patch("/api/tracks/{track_id}/metadata")
def update_track_metadata(track_id: str, patch: TrackMetadataUpdate) -> Dict[str, Any]:
    try:
        rec = job_manager.load_track_record(track_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track not found")
    if patch.title is not None:
        rec["title"] = patch.title.strip() or rec["title"]
    if patch.artist is not None:
        rec["artist"] = patch.artist.strip() or rec["artist"]
    if patch.language is not None:
        rec["language"] = patch.language.strip() or rec["language"]
    job_manager.save_track_record(track_id, rec)
    return rec


@app.delete("/api/tracks/{track_id}")
def delete_track(track_id: str) -> Dict[str, Any]:
    track_dir = TRACKS_DIR / track_id
    if track_dir.exists():
        shutil.rmtree(track_dir, ignore_errors=True)
    return {"deleted": track_id}


@app.get("/api/tracks/{track_id}/cover")
def get_cover(track_id: str):
    t_dir = TRACKS_DIR / track_id
    for name in ("cover.jpg", "cover.png"):
        p = t_dir / name
        if p.exists():
            return FileResponse(str(p))
    raise HTTPException(status_code=404, detail="No embedded cover art found")


@app.get("/api/tracks/{track_id}/audio/{stem}")
def stream_audio(track_id: str, stem: str):
    t_dir = TRACKS_DIR / track_id
    if not t_dir.exists():
        raise HTTPException(status_code=404, detail="Track not found")
    if stem == "original":
        for ext in ALLOWED_EXTENSIONS:
            p = t_dir / f"original{ext}"
            if p.exists():
                return FileResponse(str(p))
    elif stem == "working":
        p = t_dir / "working.wav"
        if p.exists():
            return FileResponse(str(p), media_type="audio/wav")
    elif stem in ("vocals", "drums", "bass", "other", "instrumental"):
        p = t_dir / "stems" / f"{stem}.wav"
        if p.exists():
            return FileResponse(str(p), media_type="audio/wav")
    raise HTTPException(status_code=404, detail=f"Audio stem '{stem}' not available")


@app.get("/api/tracks/{track_id}/midi")
def download_midi(track_id: str):
    mid_path = TRACKS_DIR / track_id / "melody.mid"
    if not mid_path.exists():
        raise HTTPException(status_code=404, detail="MIDI file not generated yet. Run analysis first.")
    return FileResponse(str(mid_path), media_type="audio/midi", filename=f"{track_id}_melody.mid")


@app.post("/api/jobs/analyze")
def start_analyze_job(req: AnalyzeRequest) -> Dict[str, Any]:
    try:
        return job_manager.start_analysis(
            req.trackIds,
            force_recompute=req.forceRecompute,
            run_stems=req.runStems,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/jobs/{job_id}")
def get_job_status(job_id: str) -> Dict[str, Any]:
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/jobs/{job_id}/cancel")
def cancel_job(job_id: str) -> Dict[str, Any]:
    ok = job_manager.cancel_job(job_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"cancelled": True, "jobId": job_id}


@app.post("/api/tracks/{track_id}/stems")
def run_stems_for_track(track_id: str) -> Dict[str, Any]:
    try:
        rec = job_manager.load_track_record(track_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track not found")

    t_dir = TRACKS_DIR / track_id
    res = separate_stems(t_dir / "working.wav", t_dir / "stems", file_hash=rec.get("fileHash"))
    rec["availableStems"] = res["stems"]
    rec["stemsStatus"] = res["status"]
    rec["stemsMessage"] = res["message"]
    job_manager.save_track_record(track_id, rec)
    return {"track": rec, "result": res}


@app.put("/api/tracks/{track_id}/melody")
def override_melody_notes(track_id: str, req: MelodyOverrideRequest) -> Dict[str, Any]:
    try:
        rec = job_manager.load_track_record(track_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track not found")
    cached = job_manager.load_cached_track_analysis(rec["fileHash"])
    if not cached or "melody" not in cached:
        raise HTTPException(status_code=400, detail="Run analysis before editing melody notes.")

    tonic = int(cached["features"]["tonicSemitone"])
    updated_notes = []
    for n in req.notes:
        m = int(n["midi"])
        updated_notes.append(
            {
                **n,
                "midi": m,
                "noteName": midi_to_name(m),
                "normalizedMidi": 60 + ((m - tonic) % 24),
            }
        )
    cached["melody"]["notes"] = updated_notes
    cached["melody"]["noteCount"] = len(updated_notes)
    cached["melody"]["manuallyEdited"] = True
    cached["melody"]["relativeIntervals"] = [
        updated_notes[i]["midi"] - updated_notes[i - 1]["midi"] for i in range(1, len(updated_notes))
    ]
    job_manager.save_cached_track_analysis(rec["fileHash"], cached)
    if updated_notes:
        write_standard_midi(
            updated_notes,
            TRACKS_DIR / track_id / "melody.mid",
            bpm=float(cached["features"]["bpm"]),
        )
    return cached["melody"]


@app.put("/api/tracks/{track_id}/harmony")
def override_harmony_chords(track_id: str, req: HarmonyOverrideRequest) -> Dict[str, Any]:
    try:
        rec = job_manager.load_track_record(track_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track not found")
    cached = job_manager.load_cached_track_analysis(rec["fileHash"])
    if not cached or "harmony" not in cached:
        raise HTTPException(status_code=400, detail="Run analysis before editing chords.")
    cached["harmony"]["chords"] = req.chords
    cached["harmony"]["manuallyEdited"] = True
    job_manager.save_cached_track_analysis(rec["fileHash"], cached)
    return cached["harmony"]


@app.post("/api/tracks/{track_id}/lyrics")
def update_or_transcribe_lyrics(track_id: str, req: LyricsUpdateRequest) -> Dict[str, Any]:
    try:
        rec = job_manager.load_track_record(track_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track not found")

    t_dir = TRACKS_DIR / track_id
    vocals_wav = t_dir / "stems" / "vocals.wav"
    audio_target = vocals_wav if vocals_wav.exists() else (t_dir / "working.wav")

    if req.mode in ("manual", "txt", "lrc"):
        res = parse_lrc_or_txt(req.content or "", req.mode)
    elif req.mode == "auto_local_whisper":
        res = transcribe_local_whisper(audio_target, req.languageHint)
    else:
        res = transcribe_external_asr(audio_target, req.consentExternalAsr, req.languageHint)

    (t_dir / "lyrics.json").write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    return res


@app.post("/api/tracks/compare-lyrics")
def recompute_similarity_with_lyrics(req: AnalyzeRequest) -> Dict[str, Any]:
    if len(req.trackIds) < 2:
        raise HTTPException(status_code=400, detail="Need at least two tracks.")
    a_rec = job_manager.load_track_record(req.trackIds[0])
    b_rec = job_manager.load_track_record(req.trackIds[1])
    a_an = job_manager.load_cached_track_analysis(a_rec["fileHash"])
    b_an = job_manager.load_cached_track_analysis(b_rec["fileHash"])
    if not a_an or not b_an:
        raise HTTPException(status_code=400, detail="Run audio analysis first.")
    lyr_a = (job_manager.load_track_lyrics(req.trackIds[0]) or {}).get("text", "")
    lyr_b = (job_manager.load_track_lyrics(req.trackIds[1]) or {}).get("text", "")
    return compute_pairwise_similarity(a_an, b_an, lyr_a, lyr_b)


@app.post("/api/ai/interpret")
def ai_interpret(req: AIInterpretRequest) -> Dict[str, Any]:
    try:
        a_rec = job_manager.load_track_record(req.trackAId)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track A not found")
    a_an = job_manager.load_cached_track_analysis(a_rec["fileHash"]) or {}
    lyr_a = (job_manager.load_track_lyrics(req.trackAId) or {}).get("text")

    b_summary = None
    lyr_b = None
    sim = None
    if req.trackBId:
        try:
            b_rec = job_manager.load_track_record(req.trackBId)
            b_an = job_manager.load_cached_track_analysis(b_rec["fileHash"]) or {}
            lyr_b = (job_manager.load_track_lyrics(req.trackBId) or {}).get("text")
            b_summary = {
                "title": b_rec["title"],
                "artist": b_rec["artist"],
                "language": b_rec["language"],
                "features": {k: v for k, v in b_an.get("features", {}).items() if k not in ("beatTimestamps", "mfccMean", "tempogramVector")},
                "melodyQuality": b_an.get("melody", {}).get("quality"),
                "pitchRange": b_an.get("melody", {}).get("pitchRange"),
                "chordPreview": [c["roman"] for c in b_an.get("harmony", {}).get("chords", [])[:16]],
            }
            if a_an and b_an:
                sim = compute_pairwise_similarity(a_an, b_an, lyr_a, lyr_b)
        except FileNotFoundError:
            pass

    a_summary = {
        "title": a_rec["title"],
        "artist": a_rec["artist"],
        "language": a_rec["language"],
        "features": {k: v for k, v in a_an.get("features", {}).items() if k not in ("beatTimestamps", "mfccMean", "tempogramVector")},
        "melodyQuality": a_an.get("melody", {}).get("quality"),
        "pitchRange": a_an.get("melody", {}).get("pitchRange"),
        "chordPreview": [c["roman"] for c in a_an.get("harmony", {}).get("chords", [])[:16]],
    }

    return interpret_with_deepseek(
        task=req.task,
        target_language=req.targetLanguage,
        track_a_summary=a_summary,
        track_b_summary=b_summary,
        similarity_summary=sim,
        lyrics_a=lyr_a,
        lyrics_b=lyr_b,
        custom_prompt=req.customPrompt,
    )


@app.post("/api/remix/render")
def render_remix(req: RemixRequest) -> Dict[str, Any]:
    try:
        v_rec = job_manager.load_track_record(req.vocalTrackId)
        i_rec = job_manager.load_track_record(req.instrumentalTrackId)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Selected track not found")

    v_an = job_manager.load_cached_track_analysis(v_rec["fileHash"])
    i_an = job_manager.load_cached_track_analysis(i_rec["fileHash"])
    if not v_an or not i_an:
        raise HTTPException(status_code=400, detail="Run analysis on both tracks before rendering a phrase mix.")

    v_stem = TRACKS_DIR / req.vocalTrackId / "stems" / "vocals.wav"
    i_stem = TRACKS_DIR / req.instrumentalTrackId / "stems" / "instrumental.wav"
    used_stems = v_stem.exists() and i_stem.exists()

    v_audio = v_stem if v_stem.exists() else (TRACKS_DIR / req.vocalTrackId / "working.wav")
    i_audio = i_stem if i_stem.exists() else (TRACKS_DIR / req.instrumentalTrackId / "working.wav")

    mix_id = f"mix_{req.vocalTrackId}_{req.instrumentalTrackId}_{int(req.startSec)}.wav"
    out_wav = REMIX_DIR / mix_id

    res = render_experimental_remix(
        vocal_audio_path=v_audio,
        inst_audio_path=i_audio,
        vocal_features=v_an["features"],
        inst_features=i_an["features"],
        out_wav=out_wav,
        start_sec=req.startSec,
        duration_sec=req.durationSec,
        force_incompatible=req.forceIncompatible,
    )
    res["usedSeparatedStems"] = used_stems
    if res["status"] == "ready":
        res["audioUrl"] = f"/api/remix/audio/{mix_id}"
    return res


@app.get("/api/remix/audio/{mix_filename}")
def stream_remix(mix_filename: str):
    safe_name = Path(mix_filename).name
    p = REMIX_DIR / safe_name
    if not p.exists():
        raise HTTPException(status_code=404, detail="Remix file not found")
    return FileResponse(str(p), media_type="audio/wav")


@app.delete("/api/storage/cleanup")
def cleanup_storage() -> Dict[str, Any]:
    for d in (TRACKS_DIR, CACHE_DIR, REMIX_DIR):
        shutil.rmtree(d, ignore_errors=True)
        d.mkdir(parents=True, exist_ok=True)
    return {"cleaned": True}


# Serve built frontend bundle when running directly on port 8000
_DIST_DIR = Path(__file__).resolve().parents[1] / "dist"


@app.get("/{full_path:path}")
def serve_frontend(full_path: str):
    if full_path.startswith("api/") or full_path == "api":
        raise HTTPException(status_code=404, detail="API endpoint not found")
    if _DIST_DIR.exists():
        candidate = (_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(_DIST_DIR.resolve())):
            return FileResponse(str(candidate))
        index_html = _DIST_DIR / "index.html"
        if index_html.exists():
            return FileResponse(str(index_html))
    raise HTTPException(
        status_code=404,
        detail="Frontend not built yet. Run 'npm start' or open Vite on http://localhost:5173/",
    )
