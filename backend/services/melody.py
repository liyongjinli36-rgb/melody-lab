from __future__ import annotations

import struct
from pathlib import Path
from typing import Any, Dict, List

import librosa
import numpy as np

NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


def midi_to_name(midi: int) -> str:
    octave = (midi // 12) - 1
    return f"{NOTE_NAMES[midi % 12]}{octave}"


def write_standard_midi(notes: List[Dict[str, Any]], out_path: Path, bpm: float = 120.0) -> None:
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
    # Tempo meta event
    track_bytes += b"\x00\xFF\x51\x03" + us_per_beat.to_bytes(3, "big")

    prev_tick = 0
    for tick, status, note_num, vel in events:
        delta = max(0, tick - prev_tick)
        prev_tick = tick
        track_bytes += var_len(delta) + bytes([status, note_num, vel])

    # End of track
    track_bytes += b"\x00\xFF\x2F\x00"

    header = b"MThd" + struct.pack(">IHHH", 6, 0, 1, ticks_per_beat)
    track_chunk = b"MTrk" + struct.pack(">I", len(track_bytes)) + bytes(track_bytes)
    out_path.write_bytes(header + track_chunk)


def extract_melody(audio_path: Path, tonic_semitone: int, used_vocal_stem: bool) -> Dict[str, Any]:
    """
    Extracts F0 pitch contour using Librosa pYIN, segments into quantized MIDI notes,
    and computes relative intervals. Flags low-voiced recordings honestly.
    """
    y, sr = librosa.load(str(audio_path), sr=22050, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))

    hop_length = 512
    f0, voiced_flag, voiced_probs = librosa.pyin(
        y,
        fmin=librosa.note_to_hz("C2"),
        fmax=librosa.note_to_hz("C6"),
        sr=sr,
        hop_length=hop_length,
    )

    times = librosa.times_like(f0, sr=sr, hop_length=hop_length)
    midi_raw = librosa.hz_to_midi(f0)

    voiced_ratio = float(np.mean(voiced_flag)) if len(voiced_flag) > 0 else 0.0
    mean_prob = float(np.mean(voiced_probs[voiced_flag])) if np.any(voiced_flag) else 0.0

    # Downsampled F0 contour for visualization (max ~300 points)
    stride = max(1, len(times) // 300)
    f0_series: List[Dict[str, Any]] = []
    for i in range(0, len(times), stride):
        val = float(midi_raw[i]) if (voiced_flag[i] and np.isfinite(midi_raw[i])) else None
        f0_series.append(
            {
                "t": round(float(times[i]), 3),
                "midi": round(val, 2) if val is not None else None,
                "normMidi": round(val - tonic_semitone, 2) if val is not None else None,
            }
        )

    # Note segmentation: group consecutive voiced frames with same rounded MIDI pitch
    notes: List[Dict[str, Any]] = []
    cur_midi: int | None = None
    cur_start = 0.0
    frame_dur = hop_length / sr

    for idx, is_voiced in enumerate(voiced_flag):
        m = int(round(float(midi_raw[idx]))) if (is_voiced and np.isfinite(midi_raw[idx])) else None
        t = float(times[idx])
        if m == cur_midi:
            continue
        if cur_midi is not None:
            dur = t - cur_start
            if dur >= 0.09:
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
        if dur >= 0.09:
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

    # Merge tiny gaps or excessive fragments if > 260 notes for readable Piano Roll
    if len(notes) > 260:
        notes = notes[:260]

    intervals = [notes[i]["midi"] - notes[i - 1]["midi"] for i in range(1, len(notes))]
    voiced_midis = [n["midi"] for n in notes]
    if voiced_midis:
        low_m, high_m = min(voiced_midis), max(voiced_midis)
        pitch_range = f"{midi_to_name(low_m)} – {midi_to_name(high_m)}"
        midi_range = [low_m, high_m]
    else:
        pitch_range = "Unavailable"
        midi_range = [0, 0]

    quality = "good" if (voiced_ratio >= 0.14 and len(notes) >= 6) else "insufficient_vocal_signal"

    return {
        "sourceStem": "vocals" if used_vocal_stem else "working_mix",
        "quality": quality,
        "voicedRatio": round(voiced_ratio, 3),
        "meanVoicedConfidence": round(mean_prob, 3),
        "pitchRange": pitch_range,
        "midiRange": midi_range,
        "noteCount": len(notes),
        "notes": notes,
        "relativeIntervals": intervals[:250],
        "f0Series": f0_series,
        "qualityNote": (
            "Extracted from isolated Demucs vocal stem via pYIN."
            if used_vocal_stem
            else "Extracted from full mix via pYIN (polyphonic accompaniment may affect pitch tracking; run Demucs stem separation for cleaner vocal F0)."
        )
        if quality == "good"
        else "Insufficient clear monophonic lead melody detected; automatic note sequence may be unreliable.",
    }
