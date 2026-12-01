export type ResearchMode = 'basic' | 'advanced';
export type StudioSectionId = 'overview' | 'evidence' | 'history' | 'studio';
export type TrackSlot = 'A' | 'B' | 'C';
export type EvidenceTier =
  | 'verified_historical_record'
  | 'music_database_record'
  | 'acoustic_analysis_finding'
  | 'unverified_hypothesis'
  | 'ai_interpretation';

export interface BackendHealth {
  status: string;
  analysisVersion: string;
  ffmpegAvailable: boolean;
  demucsAvailable: boolean;
  whisperAvailable: boolean;
  rubberbandAvailable: boolean;
  computeDevice: string;
  deepseekConfigured: boolean;
  deepseekModel: string;
  webSearchProvider?: string;
}

export interface UploadedTrack {
  trackId: string;
  slot: TrackSlot;
  fileHash: string;
  originalFilename: string;
  format: string;
  title: string;
  artist: string;
  album?: string;
  year?: string;
  language: string;
  durationSec: number;
  sampleRate: number;
  channels: number;
  hasCover: boolean;
  coverUrl: string | null;
  waveformPeaks: number[];
  availableStems: string[];
  stemsStatus: 'not_run' | 'running' | 'ready' | 'unavailable' | 'failed' | 'cancelled';
  stemsMessage: string | null;
}

export interface TrackFeatures {
  durationSec: number;
  bpm: number;
  rawBpm: number;
  tempoNote: string;
  tempoStability: number;
  tempoStabilityNote: string;
  beatTimestamps: number[];
  key: string;
  tonicSemitone: number;
  mode: string;
  keyProfileCorrelation: number;
  keyProfileNote: string;
  rmsDb: number;
  dynamicRangeDb: number;
  vocalToInstrumentalDb: number | null;
  stemEnergies?: { vocalsDb?: number; instrumentalDb?: number };
  sections: { index: number; label: string; startSec: number; endSec: number }[];
  advanced?: {
    spectralCentroidHz: number;
    spectralRolloffHz: number;
    spectralBandwidthHz: number;
    mfccMean: number[];
    chromaMean: number[];
  };
}

export interface ExtractedNote {
  id: string;
  startSec: number;
  durationSec: number;
  midi: number;
  noteName: string;
  normalizedMidi: number;
}

export interface TrackMelody {
  sourceStem: string;
  quality: 'good' | 'polyphonic_mix_caution' | 'insufficient_vocal_signal';
  voicedRatio: number;
  meanVoicedProbability: number;
  pitchRange: string;
  midiRange: [number, number];
  medianMidi?: number;
  noteCount: number;
  notes: ExtractedNote[];
  relativeIntervals: number[];
  f0Series: { t: number; midi: number | null; normMidi: number | null }[];
  qualityNote: string;
  manuallyEdited?: boolean;
}

export interface ExtractedChord {
  id: string;
  startSec: number;
  endSec: number;
  root?: number | null;
  quality?: string;
  chord: string;
  roman: string;
  templateMatch: number;
}

export interface TrackHarmony {
  sourceStem: string;
  pitchClasses: string[];
  normalizedChroma: number[];
  ncRatio: number;
  chords: ExtractedChord[];
  methodNote: string;
  manuallyEdited?: boolean;
}

export interface TrackAnalysisBundle {
  features?: TrackFeatures;
  melody?: TrackMelody;
  harmony?: TrackHarmony;
}

export interface PhraseWindow {
  id: string;
  label: string;
  startA: number;
  endA: number;
  startB: number;
  endB: number;
  durationA: number;
  durationB: number;
  chromaScore: number;
  manual: boolean;
}

export interface AlignmentResult {
  bestShiftSemitones: number;
  bestShiftNote: string;
  bestShiftScore: number;
  shiftMargin: number;
  shiftScores: { shiftSemitones: number; meanPathChroma: number; peakPathChroma: number; score: number }[];
  matchedSegments: PhraseWindow[];
  phraseWindows: PhraseWindow[];
  timeMap: { tA: number; tB: number }[];
  coverageA: number;
  coverageB: number;
  meanMatchedChroma: number;
  alignmentQuality: 'strong' | 'partial' | 'weak';
  limitations: string;
}

export interface AlignedChordPair {
  id: string;
  startA: number;
  endA: number;
  startB: number;
  endB: number;
  chordA: string;
  romanA: string;
  chordB: string;
  chordBTransposed: string;
  romanB: string;
  rootMatch: boolean;
  exactMatch: boolean;
}

export interface PairSimilarityDimension {
  id: string;
  nameEn: string;
  nameZh: string;
  score: number | null;
  rootMatchRate?: number | null;
  status: string;
  simpleConclusion: string;
  numericEvidence: string;
  musicalEvidence: string;
  method: string;
  limitations: string;
  details?: {
    noteMatchRate?: number | null;
    meanSemitoneError?: number | null;
    validVocalCoverage?: number | null;
    octaveFoldSemitones?: number | null;
    status?: string;
  };
}

export interface PairComparisonResult {
  policyNote: string;
  unrelatedWarning: boolean;
  unrelatedMessage: string | null;
  researchSynthesis: {
    whatIsPreserved: string;
    whatHasChanged: string;
    whatConnectsThem: string;
  };
  alignedChords: AlignedChordPair[];
  dimensions: PairSimilarityDimension[];
}

export interface JobStage {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'skipped' | 'failed';
}

export interface AnalysisJob {
  jobId: string;
  trackIds: string[];
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  currentStage: string;
  detail?: string;
  elapsedSec?: number;
  etaSec?: number | null;
  speedX?: number | null;
  device?: string;
  cacheHit: boolean;
  error: string | null;
  stages: JobStage[];
  results: {
    tracks: Record<string, TrackAnalysisBundle>;
    alignments: Record<string, AlignmentResult>;
    comparisons: Record<string, PairComparisonResult>;
  };
}

export interface LyricsPayload {
  sourceMode: string;
  needsReview: boolean;
  text: string;
  lines: { timeSec: number | null; text: string }[];
  status: string;
  note: string;
}

export interface MusicBrainzSearchResult {
  status: string;
  note: string;
  recordings: {
    mbid: string;
    title: string;
    artist: string;
    release: string;
    date: string;
    score: number;
    url: string | null;
    evidenceTier: EvidenceTier;
  }[];
  works: {
    mbid: string;
    title: string;
    url: string;
    creators: { role: string; name: string }[];
    relatedWorks: { relation: string; title: string; mbid: string; url: string }[];
    relatedRecordings: { title: string; mbid: string; url: string }[];
    evidenceTier: EvidenceTier;
  }[];
}

export interface AcademicPaper {
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string | null;
  url: string | null;
  abstract: string;
  openAccess: boolean;
  source: string;
  queryMatched: string;
  evidenceTier: EvidenceTier;
}

export interface DiscoveryResult {
  musicbrainz: {
    trackA: MusicBrainzSearchResult;
    trackB: MusicBrainzSearchResult | null;
    sharedWorkEvidence: string[];
  };
  academicPapers: AcademicPaper[];
  webSearch: {
    status: string;
    provider: string;
    results: { title: string; url: string; snippet: string; source: string; evidenceTier: EvidenceTier }[];
    note: string;
  };
  queriesUsed: { scholar: string[]; web: string[] };
}

export interface AIInterpretResponse {
  status: 'ok' | 'not_configured' | 'error';
  provider: string;
  model: string;
  content: string;
  message: string;
}

export interface RemixResponse {
  status: 'ready' | 'incompatible' | 'stems_required' | 'failed';
  compatible: boolean;
  semitoneShift: number;
  tempoRatio: number;
  localChordMatch?: number | null;
  vocalWindow?: [number, number];
  instWindow?: [number, number];
  warnings: string[];
  engine: string;
  durationSec?: number;
  usedSeparatedStems?: boolean;
  audioUrl?: string;
  message: string;
}
