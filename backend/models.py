from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class TrackMetadataUpdate(BaseModel):
    title: Optional[str] = None
    artist: Optional[str] = None
    language: Optional[str] = None


class TrackRecord(BaseModel):
    trackId: str
    slot: Literal["A", "B", "C"] = "A"
    fileHash: str
    originalFilename: str
    format: str
    title: str
    artist: str
    language: str = "Unknown"
    durationSec: float
    sampleRate: int
    channels: int
    hasCover: bool
    coverUrl: Optional[str] = None
    coverPalette: List[str] = Field(default_factory=list)
    waveformPeaks: List[float] = Field(default_factory=list)
    availableStems: List[str] = Field(default_factory=lambda: ["original", "working"])
    stemsStatus: Literal["not_run", "running", "ready", "unavailable", "failed"] = "not_run"
    stemsMessage: Optional[str] = None


class AnalyzeRequest(BaseModel):
    trackIds: List[str]
    forceRecompute: bool = False
    runStems: bool = False


class DeepSeekSettingsRequest(BaseModel):
    apiKey: str
    baseUrl: Optional[str] = None
    model: Optional[str] = None


class LyricsUpdateRequest(BaseModel):
    mode: Literal["manual", "txt", "lrc", "auto_local_whisper", "auto_external_asr"]
    content: Optional[str] = None
    languageHint: Optional[str] = None
    consentExternalAsr: bool = False


class MelodyOverrideRequest(BaseModel):
    notes: List[Dict[str, Any]]


class HarmonyOverrideRequest(BaseModel):
    chords: List[Dict[str, Any]]


class AIInterpretRequest(BaseModel):
    jobId: Optional[str] = None
    trackAId: str
    trackBId: Optional[str] = None
    task: Literal["explain_features", "compare_songs", "translate_lyrics", "compare_themes", "research_questions"] = "compare_songs"
    targetLanguage: str = "en"
    customPrompt: Optional[str] = None


class RemixRequest(BaseModel):
    vocalTrackId: str
    instrumentalTrackId: str
    startSec: float = 0.0
    durationSec: float = 16.0
    forceIncompatible: bool = False
