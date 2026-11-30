export type AppView = 'lab' | 'case_study';
export type LabTab = 'overview' | 'melody' | 'lyrics' | 'stems' | 'report';
export type TrackSlot = 'A' | 'B' | 'C';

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
}

export interface UploadedTrack {
  trackId: string;
  slot: TrackSlot;
  fileHash: string;
  originalFilename: string;
  format: string;
  title: string;
  artist: string;
  language: string;
  durationSec: number;
  sampleRate: number;
  channels: number;
  hasCover: boolean;
  coverUrl: string | null;
  waveformPeaks: number[];
  availableStems: string[];
  stemsStatus: 'not_run' | 'running' | 'ready' | 'unavailable' | 'failed';
  stemsMessage: string | null;
}

export interface TrackFeatures {
  durationSec: number;
  bpm: number;
  bpmConfidence: number;
  bpmConfidenceNote: string;
  beatTimestamps: number[];
  key: string;
  tonicSemitone: number;
  mode: string;
  keyConfidence: number;
  keyConfidenceNote: string;
  rmsDb: number;
  dynamicRangeDb: number;
  spectralCentroidHz: number;
  spectralRolloffHz: number;
  spectralBandwidthHz: number;
  mfccMean: number[];
  chromaMean: number[];
  sections: { index: number; label: string; startSec: number; endSec: number }[];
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
  quality: 'good' | 'insufficient_vocal_signal';
  voicedRatio: number;
  meanVoicedConfidence: number;
  pitchRange: string;
  midiRange: [number, number];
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
  chord: string;
  roman: string;
  confidence: number;
}

export interface TrackHarmony {
  pitchClasses: string[];
  normalizedChroma: number[];
  chords: ExtractedChord[];
  methodNote: string;
  manuallyEdited?: boolean;
}

export interface TrackAnalysisBundle {
  features?: TrackFeatures;
  melody?: TrackMelody;
  harmony?: TrackHarmony;
}

export interface PairSimilarityDimension {
  id: string;
  nameEn: string;
  nameZh: string;
  score: number | null;
  status: string;
  definition: string;
  method: string;
  scope: string;
  limitations: string;
}

export interface PairComparisonResult {
  policyNote: string;
  unrelatedWarning: boolean;
  unrelatedMessage: string | null;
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

export interface AIInterpretResponse {
  status: 'ok' | 'not_configured' | 'error';
  provider: string;
  model: string;
  content: string;
  message: string;
}

export interface RemixResponse {
  status: 'ready' | 'incompatible' | 'failed';
  compatible: boolean;
  semitoneShift: number;
  tempoRatio: number;
  warnings: string[];
  engine: string;
  durationSec?: number;
  usedSeparatedStems?: boolean;
  audioUrl?: string;
  message: string;
}
