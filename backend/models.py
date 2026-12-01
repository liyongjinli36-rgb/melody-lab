from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class TrackMetadataUpdate(BaseModel):
    title: Optional[str] = None
    artist: Optional[str] = None
    language: Optional[str] = None
    album: Optional[str] = None
    year: Optional[str] = None


class AnalyzeRequest(BaseModel):
    trackIds: List[str]
    forceRecompute: bool = False
    runStems: bool = False


class DeepSeekSettingsRequest(BaseModel):
    apiKey: str
    baseUrl: Optional[str] = None
    model: Optional[str] = None


class SearchSettingsRequest(BaseModel):
    provider: Literal["tavily", "brave", ""] = ""
    apiKey: str = ""


class LyricsUpdateRequest(BaseModel):
    mode: Literal["manual", "txt", "lrc", "auto_local_whisper", "auto_external_asr"]
    content: Optional[str] = None
    languageHint: Optional[str] = None
    consentExternalAsr: bool = False


class LyricsCompareRequest(BaseModel):
    trackAId: str
    trackBId: str


class MelodyOverrideRequest(BaseModel):
    notes: List[Dict[str, Any]]


class HarmonyOverrideRequest(BaseModel):
    chords: List[Dict[str, Any]]


class AlignmentAnchorRequest(BaseModel):
    trackAId: str
    trackBId: str
    startA: float
    endA: float
    startB: float
    endB: float
    label: str = "Manual Anchor"


class DiscoveryRequest(BaseModel):
    trackAId: str
    trackBId: Optional[str] = None
    forceRefresh: bool = False


class AIInterpretRequest(BaseModel):
    jobId: Optional[str] = None
    trackAId: str
    trackBId: Optional[str] = None
    task: Literal[
        "explain_features",
        "compare_songs",
        "translate_lyrics",
        "compare_themes",
        "research_questions",
    ] = "compare_songs"
    targetLanguage: str = "en"
    audienceMode: Literal["general", "researcher"] = "general"
    customPrompt: Optional[str] = None


class RemixRequest(BaseModel):
    vocalTrackId: str
    instrumentalTrackId: str
    vocalStartSec: float = 0.0
    vocalEndSec: Optional[float] = None
    instStartSec: Optional[float] = None
    instEndSec: Optional[float] = None
    durationSec: float = 16.0
    semitoneShiftOverride: Optional[int] = None
    forceIncompatible: bool = False
