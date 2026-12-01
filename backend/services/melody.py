from __future__ import annotations

import struct
from pathlib import Path
from typing import Any, Dict, List

import librosa
import numpy as np
from scipy.ndimage import median_filter

NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


def midi_to_name(midi: int) -> str:
    octave = (midi // 12) - 1
    return f"{NOTE_NAMES[midi % 12]}{octave}"


def write_standard_midi(notes: List[Dict[str, Any]], out_path: Path, bpm: float = 74.0) -> None:
    """Pure-Python single-track Standard MIDI File (Format 0) writer."""
    ticks_per_beat = 480
    us_per_beat = int(60_000_000 / max(30.0, bpm))

    def var_len(val: int) -> bytes:
        buf = [val & 0x7F]
        val >>= 7
        while val:
            buf.append((val & 0x7F) | 0x80)
            val >>= 7
        return bytes(reversed(buf))

    events = []
    for n in notes:
        start_tick = max(0, int(round(n["startSec"] * (bpm / 60.0) * ticks_per_beat)))
        end_tick = max(start_tick + 20, int(round((n["startSec"] + n["durationSec"]) * (bpm / 60.0) * ticks_per_beat)))
        midi_num = max(21, min(108, int(n["midi"])))
        events.append((start_tick, 0x90, midi_num, 88))
        events.append((end_tick, 0x80, midi_num, 0))

    events.sort(key=lambda x: x[0])

    track_bytes = bytearray()
    track_bytes += b"\x00\xFF\x51\x03" + us_per_beat.to_bytes(3, "big")

    prev_tick = 0
    for tick, status, note_num, vel in events:
        delta = max(0, tick - prev_tick)
        prev_tick = tick
        track_bytes += var_len(delta) + bytes([status, note_num, vel])

    track_bytes += b"\x00\xFF\x2F\x00"

    header = b"MThd" + struct.pack(">IHHH", 6, 0, 1, ticks_per_beat)
    track_chunk = b"MTrk" + struct.pack(">I", len(track_bytes)) + bytes(track_bytes)
    out_path.write_bytes(header + track_chunk)


def extract_melody(audio_path: Path, tonic_semitone: int, used_vocal_stem: bool) -> Dict[str, Any]:
    """
    Extracts singing-voice F0 pitch contour using pYIN constrained to human vocal range (E2-A5),
    filters low-probability frames & isolated octave jumps via 5-frame median filtering,
    and transcribes all voiced segments into MIDI notes without truncating long songs.
    """
    sr = 16000
    y, _ = librosa.load(str(audio_path), sr=sr, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    hop_length = 512  # 31.25 Hz frame rate
    f0, voiced_flag, voiced_probs = librosa.pyin(
        y,
        fmin=librosa.note_to_hz("E2"),
        fmax=librosa.note_to_hz("A5"),
        sr=sr,
        hop_length=hop_length,
    )

    times = librosa.times_like(f0, sr=sr, hop_length=hop_length)
    midi_raw = librosa.hz_to_midi(f0)

    # Energy gate + probability gate to avoid silent/breathy rumble false detections
    rms = librosa.feature.rms(y=y, hop_length=hop_length)[0]
    n_len = min(len(times), len(rms), len(voiced_flag))
    times = times[:n_len]
    midi_raw = midi_raw[:n_len]
    voiced_flag = voiced_flag[:n_len]
    voiced_probs = voiced_probs[:n_len]
    rms = rms[:n_len]

    med_rms = float(np.median(rms[rms > 1e-5])) if np.any(rms > 1e-5) else 0.0
    valid_voiced = voiced_flag & np.isfinite(midi_raw) & (voiced_probs >= 0.16) & (rms >= 0.05 * med_rms)

    # 5-frame median filter on voiced frames to suppress single-frame octave glitches
    midi_clean = np.full(n_len, np.nan, dtype=float)
    if np.any(valid_voiced):
        voiced_vals = midi_raw[valid_voiced]
        smoothed = median_filter(voiced_vals, size=5, mode="nearest")
        midi_clean[valid_voiced] = smoothed

    voiced_ratio = round(float(np.mean(valid_voiced)) if n_len > 0 else 0.0, 3)
    mean_prob = round(float(np.mean(voiced_probs[valid_voiced])) if np.any(valid_voiced) else 0.0, 3)

    # Fine F0 series (~4 Hz -> max ~1200 pts for 5 min song) for accurate aligned comparison
    target_pts = min(1400, max(200, int(duration * 4)))
    stride = max(1, n_len // target_pts)
    f0_series: List[Dict[str, Any]] = []
    for i in range(0, n_len, stride):
        val = float(midi_clean[i]) if np.isfinite(midi_clean[i]) else None
        f0_series.append(
            {
                "t": round(float(times[i]), 3),
                "midi": round(val, 2) if val is not None else None,
                "normMidi": round(val - tonic_semitone, 2) if val is not None else None,
            }
        )

    # Quantized MIDI note segmentation (no arbitrary truncation!)
    notes: List[Dict[str, Any]] = []
    cur_midi: int | None = None
    cur_start = 0.0

    for idx in range(n_len):
        m = int(round(float(midi_clean[idx]))) if np.isfinite(midi_clean[idx]) else None
        t = float(times[idx])
        if m == cur_midi:
            continue
        if cur_midi is not None:
            dur = t - cur_start
            if dur >= 0.10:
                notes.append(
                    {
                        "id": f"n{len(notes) + 1}",
                        "startSec": round(cur_start, 3),
                        "durationSec": round(dur, 3),
                        "midi": cur_midi,
                        "noteName": midi_to_name(cur_midi),
                        "normalizedMidi": 60 + ((cur_midi - tonic_semitone) % 24),
                    }
                )
        cur_midi = m
        cur_start = t

    if cur_midi is not None:
        dur = duration - cur_start
        if dur >= 0.10:
            notes.append(
                {
                    "id": f"n{len(notes) + 1}",
                    "startSec": round(cur_start, 3),
                    "durationSec": round(dur, 3),
                    "midi": cur_midi,
                    "noteName": midi_to_name(cur_midi),
                    "normalizedMidi": 60 + ((cur_midi - tonic_semitone) % 24),
                }
            )

    intervals = [notes[i]["midi"] - notes[i - 1]["midi"] for i in range(1, len(notes))]
    voiced_midis = np.array([float(midi_clean[i]) for i in range(n_len) if np.isfinite(midi_clean[i])])

    if len(voiced_midis) >= 10:
        # 5th-95th percentile eliminates stray harmonic spikes
        low_m = int(round(float(np.percentile(voiced_midis, 5))))
        high_m = int(round(float(np.percentile(voiced_midis, 95))))
        med_m = round(float(np.median(voiced_midis)), 1)
        pitch_range = f"{midi_to_name(low_m)} – {midi_to_name(high_m)}"
        midi_range = [low_m, high_m]
    else:
        med_m = 0.0
        pitch_range = "Unavailable"
        midi_range = [0, 0]

    # Vocal quality status (honest applicability flag)
    if not used_vocal_stem and (voiced_ratio < 0.06 or len(notes) < 12):
        quality = "insufficient_vocal_signal"
    elif (voiced_ratio < 0.08 and len(notes) < 20) or len(notes) < 8:
        quality = "insufficient_vocal_signal"
    elif not used_vocal_stem:
        quality = "polyphonic_mix_caution"
    else:
        quality = "good"

    if quality == "good":
        quality_note = f"Extracted from isolated Demucs vocal stem via pYIN (E2–A5, {voiced_ratio*100:.1f}% voiced coverage)."
    elif quality == "polyphonic_mix_caution":
        quality_note = f"Extracted from unseparated mix ({voiced_ratio*100:.1f}% voiced); accompaniment harmonics may affect pitch accuracy. Separate vocals via Demucs for reliable melody comparison."
    else:
        quality_note = f"Insufficient clear vocal melody detected ({voiced_ratio*100:.1f}% voiced coverage). Track may be instrumental or non-pitched; automatic melody similarity is suppressed."

    return {
        "sourceStem": "vocals" if used_vocal_stem else "working_mix",
        "quality": quality,
        "voicedRatio": voiced_ratio,
        "meanVoicedProbability": mean_prob,
        "pitchRange": pitch_range,
        "midiRange": midi_range,
        "medianMidi": med_m,
        "noteCount": len(notes),
        "notes": notes,
        "relativeIntervals": intervals,
        "f0Series": f0_series,
        "qualityNote": quality_note,
    }
