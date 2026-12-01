export type ResearchMode = 'basic' | 'advanced';
export type StudioSectionId = 'overview' | 'evidence' | 'history' | 'studio';
export type TrackSlot = 'A' | 'B' | 'C';
export type EvidenceTier =
  | 'verified_historical_record'
  | 'music_database_record'
  | 'acoustic_analysis_finding'
  | 'unverified_hypothesis'
  | 'ai_interpretation';

export const SONG_LANGUAGES: { code: string; en: string; zh: string }[] = [
  { code: 'unknown', en: 'Unknown', zh: '未知 / 未指定' },
  { code: 'en', en: 'English', zh: '英语 English' },
  { code: 'zh-Hans', en: 'Mandarin Chinese', zh: '普通话 Mandarin' },
  { code: 'yue', en: 'Cantonese', zh: '粤语 Cantonese' },
  { code: 'ja', en: 'Japanese', zh: '日语 Japanese' },
  { code: 'ko', en: 'Korean', zh: '韩语 Korean' },
  { code: 'es', en: 'Spanish', zh: '西班牙语 Spanish' },
  { code: 'fr', en: 'French', zh: '法语 French' },
  { code: 'de', en: 'German', zh: '德语 German' },
  { code: 'it', en: 'Italian', zh: '意大利语 Italian' },
  { code: 'pt', en: 'Portuguese', zh: '葡萄牙语 Portuguese' },
  { code: 'th', en: 'Thai', zh: '泰语 Thai' },
  { code: 'vi', en: 'Vietnamese', zh: '越南语 Vietnamese' },
  { code: 'id', en: 'Indonesian', zh: '印尼语 Indonesian' },
  { code: 'multilingual', en: 'Multilingual', zh: '多语种混合' },
  { code: 'instrumental', en: 'Instrumental (No Lyrics)', zh: '纯器乐（无歌词）' },
  { code: 'other', en: 'Other Language', zh: '其他语言' },
];

export interface SelectedWindow {
  id: string;
  label: string;
  startA: number;
  endA: number;
  startB: number;
  endB: number;
}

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

export interface TempoCandidate {
  level: 'half' | 'detected' | 'double';
  bpm: number;
  strength: number;
  relativeSupport: number;
}

export interface EnergyPoint {
  t: number;
  totalDb: number;
  vocalsDb?: number;
  instrumentalDb?: number;
  drumsDb?: number;
  bassDb?: number;
  otherDb?: number;
}

export interface TrackFeatures {
  durationSec: number;
  bpm: number;
  rawBpm: number;
  tempoNote: string;
  tempoCandidates?: TempoCandidate[];
  tempoCertainty?: 'clear' | 'ambiguous_octave' | 'uncertain';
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
  stemEnergies?: { vocalsDb?: number; instrumentalDb?: number; drumsDb?: number; bassDb?: number; otherDb?: number };
  energyTimeline?: EnergyPoint[];
  loudnessCurve?: { t: number; db: number }[];
  stemNote?: string;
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
  occurrenceIndex?: number;
  startA: number;
  endA: number;
  startB: number;
  endB: number;
  durationA: number;
  durationB: number;
  chromaScore: number;
  swScore?: number;
  fineDiagRatio?: number;
  fineTimeMap?: { tA: number; tB: number }[];
  manual: boolean;
}

export interface SimilarityMatrix {
  timesRow: number[];
  timesCol: number[];
  values: number[][];
}

export interface LocalSimPoint {
  tA: number;
  tB: number;
  chromaSim: number;
  pitchAgreement?: number | null;
  chordRootMatch?: number | null;
  vocalCoverage?: number;
  inMatchedSegment?: boolean;
  lowQuality?: boolean;
}

export interface AlignmentResult {
  bestShiftSemitones: number;
  bestShiftNote: string;
  bestShiftScore: number;
  shiftMargin: number;
  shiftScores: {
    shiftSemitones: number;
    meanPathChroma?: number;
    peakPathChroma?: number;
    qmax?: number;
    qmaxNorm?: number;
    score: number;
  }[];
  csiSummary?: {
    method: string;
    otiShift: number;
    qmax: number;
    qmaxNorm: number;
    shiftZScore: number;
    csiStatus: 'strong_shared_material' | 'partial_shared_material' | 'no_reliable_shared_material';
  };
  pathDiagnostics?: {
    coarseDiag11Steps: number;
    coarseStep21Steps: number;
    coarseStep12Steps: number;
    coarseDiagRatio: number;
    fineDiag11Steps: number;
    fineStep21Steps: number;
    fineStep12Steps: number;
    fineDiagRatio: number;
  };
  matchedSegments: PhraseWindow[];
  phraseWindows: PhraseWindow[];
  unmatchedSegmentsA?: { startSec: number; endSec: number }[];
  unmatchedSegmentsB?: { startSec: number; endSec: number }[];
  timeMap: { tA: number; tB: number }[];
  localSimilarityCurve?: LocalSimPoint[];
  crossSimilarityMatrix?: SimilarityMatrix;
  selfSimilarityA?: SimilarityMatrix;
  selfSimilarityB?: SimilarityMatrix;
  matchedDurationA?: number;
  matchedDurationB?: number;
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
    rawPitchAgreement?: number | null;
    pitchAgreement?: number | null;
    noteMatchRate?: number | null;
    noteEventMatchRate?: number | null;
    intervalMatchRate?: number | null;
    noteDurationRatioMean?: number | null;
    meanSemitoneError?: number | null;
    validVocalCoverage?: number | null;
    reliableSegmentCount?: number;
    octaveFoldSemitones?: number | null;
    evaluatedFrames?: number;
    evaluatedNotePairs?: number;
    status?: string;
  };
  coverageA?: number;
  coverageB?: number;
  csiQmaxNorm?: number | null;
  csiZScore?: number | null;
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
  localSimilarityCurve?: LocalSimPoint[];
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

export interface LyricsSemanticResult {
  status: 'computed' | 'embedding_model_not_installed' | 'missing_lyrics';
  semanticSimilarity: number | null;
  modelUsed: string | null;
  languagesCompared?: string[];
  phrasePairs: {
    index: number;
    timeA: number | null;
    textA: string;
    timeB: number | null;
    textB: string;
    semanticCosine: number | null;
  }[];
  note: string;
  disclaimer: string;
}

export type PaperCategory =
  | 'direct_evidence'
  | 'musical_research'
  | 'cultural_context'
  | 'industry_context'
  | 'related_reading';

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
  category?: PaperCategory;
  sourceExists?: boolean;
  directlyMentionsTrack?: boolean;
  providesGeneralContext?: boolean;
  fullTextRead?: boolean;
  needsVerification?: boolean;
}

export interface GenealogyNode {
  id: string;
  label: string;
  kind: 'track' | 'work' | 'creator';
  url?: string | null;
  verified: boolean;
}

export interface GenealogyEdge {
  source: string;
  target: string;
  relation: string;
  verified: boolean;
}

export interface DiscoveryResult {
  musicbrainz: {
    trackA: MusicBrainzSearchResult;
    trackB: MusicBrainzSearchResult | null;
    sharedWorkEvidence: string[];
  };
  genealogyGraph?: {
    nodes: GenealogyNode[];
    edges: GenealogyEdge[];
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

export interface ValidatedCitation {
  id: string;
  type: string;
  label: string;
  doi?: string | null;
  url?: string | null;
  startA?: number;
  endA?: number;
  startB?: number;
  endB?: number;
}

export interface AIInterpretResponse {
  status: 'ok' | 'not_configured' | 'error';
  provider: string;
  model: string;
  content: string;
  validatedCitations?: ValidatedCitation[];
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
