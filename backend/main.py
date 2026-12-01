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
    save_local_settings,
)
from backend.jobs import job_manager
from backend.models import (
    AIInterpretRequest,
    AlignmentAnchorRequest,
    AnalyzeRequest,
    DeepSeekSettingsRequest,
    DiscoveryRequest,
    HarmonyOverrideRequest,
    LyricsCompareRequest,
    LyricsUpdateRequest,
    MelodyOverrideRequest,
    RemixRequest,
    SearchSettingsRequest,
    TrackMetadataUpdate,
)
from backend.services.ai_assistant import interpret_with_deepseek
from backend.services.audio_io import (
    ALLOWED_EXTENSIONS,
    compute_sha256,
    compute_waveform_peaks,
    extract_metadata_and_cover,
    normalize_language_code,
    resolve_ffmpeg_exe,
    transcode_to_working_wav,
)
from backend.services.discovery import run_discovery_for_tracks
from backend.services.lyrics import (
    compare_lyrics_semantics,
    detect_lyrics_language,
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
        "webSearchProvider": cfg.get("WEB_SEARCH_PROVIDER", "") if cfg.get("WEB_SEARCH_API_KEY", "").strip() else "none",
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


@app.post("/api/settings/search")
def update_search_settings(req: SearchSettingsRequest) -> Dict[str, Any]:
    save_local_settings(
        {
            "WEB_SEARCH_PROVIDER": req.provider,
            "WEB_SEARCH_API_KEY": req.apiKey,
        }
    )
    cfg = get_runtime_settings()
    return {
        "provider": cfg.get("WEB_SEARCH_PROVIDER", "") if cfg.get("WEB_SEARCH_API_KEY", "").strip() else "none",
        "configured": bool(cfg.get("WEB_SEARCH_API_KEY", "").strip()),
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
            "album": str(meta.get("album", "")),
            "year": str(meta.get("year", "")),
            "language": str(meta["language"]),
            "durationSec": duration_sec,
            "sampleRate": sr,
            "channels": channels,
            "hasCover": has_cover,
            "coverUrl": f"/api/tracks/{track_id}/cover" if has_cover else None,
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
    Restores the latest uploaded track per slot (A, B, C) along with cached v3
    MIR analysis, alignments, lyrics, discovery data, and comparisons.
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

    alignments: Dict[str, Any] = {}
    comparisons: Dict[str, Any] = {}
    ordered_slots = [s for s in ("A", "B", "C") if s in tracks and tracks[s]["trackId"] in analyses]
    pairs = []
    if len(ordered_slots) >= 2:
        pairs.append((tracks[ordered_slots[0]], tracks[ordered_slots[1]]))
    if len(ordered_slots) >= 3:
        pairs.extend(
            [
                (tracks[ordered_slots[0]], tracks[ordered_slots[2]]),
                (tracks[ordered_slots[1]], tracks[ordered_slots[2]]),
            ]
        )

    for rec_a, rec_b in pairs:
        id_a, id_b = rec_a["trackId"], rec_b["trackId"]
        pair_key = f"{id_a}__{id_b}"
        al = job_manager.load_cached_alignment(rec_a["fileHash"], rec_b["fileHash"])
        if al:
            alignments[pair_key] = al
        if "melody" in analyses[id_a] and "melody" in analyses[id_b]:
            comparisons[pair_key] = compute_pairwise_similarity(
                analyses[id_a],
                analyses[id_b],
                alignment=al,
            )

    return {
        "tracks": tracks,
        "analyses": analyses,
        "alignments": alignments,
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
    for field in ("title", "artist", "album", "year"):
        val = getattr(patch, field)
        if val is not None:
            rec[field] = val.strip() or rec.get(field, "")
    if patch.language is not None:
        rec["language"] = normalize_language_code(patch.language)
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


@app.post("/api/alignment/anchors")
def add_manual_alignment_anchor(req: AlignmentAnchorRequest) -> Dict[str, Any]:
    try:
        rec_a = job_manager.load_track_record(req.trackAId)
        rec_b = job_manager.load_track_record(req.trackBId)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track not found")

    al = job_manager.load_cached_alignment(rec_a["fileHash"], rec_b["fileHash"])
    if not al:
        raise HTTPException(status_code=400, detail="Run analysis before adding manual alignment anchors.")

    new_seg = {
        "id": f"manual_{uuid.uuid4().hex[:6]}",
        "label": req.label or "Manual Anchor",
        "startA": round(req.startA, 2),
        "endA": round(req.endA, 2),
        "startB": round(req.startB, 2),
        "endB": round(req.endB, 2),
        "durationA": round(max(0.5, req.endA - req.startA), 2),
        "durationB": round(max(0.5, req.endB - req.startB), 2),
        "chromaScore": 1.0,
        "manual": True,
    }
    al["phraseWindows"] = [new_seg, *al.get("phraseWindows", [])]
    job_manager.save_cached_alignment(rec_a["fileHash"], rec_b["fileHash"], al)
    return al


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

    res["detectedLanguage"] = detect_lyrics_language(res.get("text", ""))
    (t_dir / "lyrics.json").write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    return res


@app.post("/api/lyrics/compare")
def compare_lyrics_endpoint(req: LyricsCompareRequest) -> Dict[str, Any]:
    try:
        rec_a = job_manager.load_track_record(req.trackAId)
        rec_b = job_manager.load_track_record(req.trackBId)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track not found")
    lyr_a = job_manager.load_track_lyrics(req.trackAId)
    lyr_b = job_manager.load_track_lyrics(req.trackBId)
    return compare_lyrics_semantics(lyr_a, lyr_b, rec_a.get("language", "unknown"), rec_b.get("language", "unknown"))


@app.post("/api/discovery/search")
def discover_history_and_literature(req: DiscoveryRequest) -> Dict[str, Any]:
    try:
        rec_a = job_manager.load_track_record(req.trackAId)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track A not found")

    rec_b = None
    if req.trackBId:
        try:
            rec_b = job_manager.load_track_record(req.trackBId)
        except FileNotFoundError:
            pass

    return run_discovery_for_tracks(rec_a, rec_b, force_refresh=req.forceRefresh)


@app.post("/api/ai/interpret")
def ai_interpret(req: AIInterpretRequest) -> Dict[str, Any]:
    try:
        a_rec = job_manager.load_track_record(req.trackAId)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Track A not found")

    a_an = job_manager.load_cached_track_analysis(a_rec["fileHash"]) or {}
    lyr_a = (job_manager.load_track_lyrics(req.trackAId) or {}).get("text")

    b_rec = None
    b_summary = None
    lyr_b = None
    al = None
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
                "bpm": b_an.get("features", {}).get("bpm"),
                "key": b_an.get("features", {}).get("key"),
                "melodyQuality": b_an.get("melody", {}).get("quality"),
                "pitchRange": b_an.get("melody", {}).get("pitchRange"),
                "chordPreview": [c["roman"] for c in b_an.get("harmony", {}).get("chords", [])[:16]],
            }
            al = job_manager.load_cached_alignment(a_rec["fileHash"], b_rec["fileHash"])
            if a_an and b_an:
                sim = compute_pairwise_similarity(a_an, b_an, alignment=al)
        except FileNotFoundError:
            pass

    a_summary = {
        "title": a_rec["title"],
        "artist": a_rec["artist"],
        "language": a_rec["language"],
        "bpm": a_an.get("features", {}).get("bpm"),
        "key": a_an.get("features", {}).get("key"),
        "melodyQuality": a_an.get("melody", {}).get("quality"),
        "pitchRange": a_an.get("melody", {}).get("pitchRange"),
        "chordPreview": [c["roman"] for c in a_an.get("harmony", {}).get("chords", [])[:16]],
    }

    # Load cached discovery (or fetch MusicBrainz/OpenAlex/Crossref) for grounded RAG
    discovery_data = None
    try:
        discovery_data = run_discovery_for_tracks(a_rec, b_rec, force_refresh=False)
    except Exception:
        pass

    # Build strict verifiable evidence registry so DeepSeek can only cite real observed evidence/sources
    evidence_registry: Dict[str, Dict[str, Any]] = {}
    if sim:
        for d in sim.get("dimensions", []):
            eid = f"EV_{d['id'].upper()}"
            evidence_registry[eid] = {
                "id": eid,
                "type": "acoustic_metric",
                "label": d.get("nameEn", d["id"]),
                "value": d.get("numericEvidence", ""),
            }
    if al:
        for phr in (al.get("phraseWindows") or [])[:6]:
            pid = phr["id"].upper()
            evidence_registry[pid] = {
                "id": pid,
                "type": "audio_phrase",
                "label": f"{phr['label']} ({phr['startA']:.0f}s↔{phr['startB']:.0f}s)",
                "startA": phr["startA"],
                "endA": phr["endA"],
                "startB": phr["startB"],
                "endB": phr["endB"],
            }
    if discovery_data:
        if (discovery_data.get("musicbrainz") or {}).get("sharedWorkEvidence"):
            evidence_registry["SRC_MB"] = {
                "id": "SRC_MB",
                "type": "database_record",
                "label": "MusicBrainz Work Relation",
            }
        for idx, p in enumerate((discovery_data.get("academicPapers") or [])[:6], start=1):
            pid = f"PAPER_{idx}"
            evidence_registry[pid] = {
                "id": pid,
                "type": "academic_paper",
                "label": f"{p.get('title', '')[:60]} ({p.get('year') or 'n.d.'})",
                "doi": p.get("doi"),
                "url": p.get("url"),
                "category": p.get("category"),
            }

    return interpret_with_deepseek(
        task=req.task,
        target_language=req.targetLanguage,
        audience_mode=req.audienceMode,
        track_a_summary=a_summary,
        track_b_summary=b_summary,
        alignment_summary={
            "bestShiftSemitones": al.get("bestShiftSemitones"),
            "coverageA": al.get("coverageA"),
            "coverageB": al.get("coverageB"),
            "alignmentQuality": al.get("alignmentQuality"),
            "phraseWindows": (al.get("phraseWindows") or [])[:6],
        }
        if al
        else None,
        similarity_summary=sim,
        lyrics_a=lyr_a,
        lyrics_b=lyr_b,
        discovery_summary={
            "musicbrainz": discovery_data.get("musicbrainz"),
            "academicPapers": [
                {
                    "citationId": f"PAPER_{idx}",
                    "title": p["title"],
                    "authors": p["authors"],
                    "year": p["year"],
                    "doi": p["doi"],
                    "url": p["url"],
                    "category": p.get("category"),
                    "directlyMentionsTrack": p.get("directlyMentionsTrack"),
                    "abstract": p.get("abstract", "")[:240],
                }
                for idx, p in enumerate((discovery_data.get("academicPapers") or [])[:6], start=1)
            ],
            "webResults": (discovery_data.get("webSearch") or {}).get("results", [])[:4],
        }
        if discovery_data
        else None,
        evidence_registry=evidence_registry,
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
    has_real_stems = v_stem.exists() and i_stem.exists()

    # Check alignment for semitone shift & local chord compatibility
    al = job_manager.load_cached_alignment(v_rec["fileHash"], i_rec["fileHash"])
    shift_override = req.semitoneShiftOverride
    aligned_chords = None
    if al:
        # alignment shift aligns second track to first; here instrumental -> vocal
        if shift_override is None:
            shift_override = int(al.get("bestShiftSemitones", 0))
        sim = compute_pairwise_similarity(v_an, i_an, alignment=al)
        aligned_chords = sim.get("alignedChords")
    else:
        al_rev = job_manager.load_cached_alignment(i_rec["fileHash"], v_rec["fileHash"])
        if al_rev:
            if shift_override is None:
                shift_override = -int(al_rev.get("bestShiftSemitones", 0))
            sim = compute_pairwise_similarity(i_an, v_an, alignment=al_rev)
            aligned_chords = sim.get("alignedChords")

    mix_id = f"mix_{req.vocalTrackId}_{req.instrumentalTrackId}_{int(req.vocalStartSec)}_{int(req.instStartSec or req.vocalStartSec)}.wav"
    out_wav = REMIX_DIR / mix_id

    res = render_experimental_remix(
        vocal_audio_path=v_stem,
        inst_audio_path=i_stem,
        has_real_stems=has_real_stems,
        vocal_features=v_an["features"],
        inst_features=i_an["features"],
        out_wav=out_wav,
        vocal_start_sec=req.vocalStartSec,
        vocal_end_sec=req.vocalEndSec,
        inst_start_sec=req.instStartSec,
        inst_end_sec=req.instEndSec,
        duration_sec=req.durationSec,
        semitone_shift_override=shift_override,
        aligned_chords=aligned_chords,
        force_incompatible=req.forceIncompatible,
    )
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
