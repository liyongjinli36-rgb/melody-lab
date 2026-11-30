export type SongId = 'jp' | 'pc' | 'am';
export type AudioLayer = 'full' | 'vocals' | 'instrumental' | 'melody';
export type StemName = 'vocals' | 'drums' | 'bass' | 'other' | 'melody_ref';

export type ProvenanceStatus =
  | 'verified'
  | 'verified_local'
  | 'demo'
  | 'synthesized_reference'
  | 'pending'
  | 'empty_waiting_collection';

export type ChapterId =
  | 'prologue'
  | 'genealogy'
  | 'listening'
  | 'forensics'
  | 'reconstruction'
  | 'research';

export interface BilingualText {
  en: string;
  zh: string;
}

export interface SongSource {
  label: string;
  type: string;
  url?: string;
}

export interface SongMetadata {
  id: SongId;
  code: 'A' | 'B' | 'C';
  color: string;
  colorName: string;
  artwork: string;
  titleOriginal: string;
  titleRomaji?: string;
  titleJyutping?: string;
  titleEn: string;
  titleZh: string;
  artistOriginal: string;
  artistEn: string;
  artistZh: string;
  releaseDate: string;
  region: BilingualText;
  album: string;
  label: string;
  composer: string;
  lyricist: string;
  arranger: string;
  historicalContext: BilingualText;
  adaptationNote: BilingualText;
  sources: SongSource[];
  metadataStatus: ProvenanceStatus;
  audio: {
    sourceType: ProvenanceStatus;
    durationSec: number;
    chorusOffsetSec: number;
    bpm: number;
    bpmStatus: ProvenanceStatus;
    key: string;
    keySemitonesFromC: number;
    keyStatus: ProvenanceStatus;
    tracks: {
      full: string;
      vocals: string;
      instrumental: string;
      drums: string;
      bass: string;
      other: string;
    };
  };
}

export interface PhraseAnchor {
  id: string;
  labelEn: string;
  labelZh: string;
  lyricCue: Record<SongId, string>;
  alignedStartSec: number;
  alignedEndSec: number;
  originalAnchorsSec: Record<SongId, [number, number]>;
  annotationEn: string;
  annotationZh: string;
}

export interface PianoRollNote {
  id: string;
  start: number;
  dur: number;
  cMidi: number;
  jpOffset: number;
  pcOffset: number;
  amOffset: number;
  shared: boolean;
  tag: string;
}

export interface SimilarityDimension {
  id: string;
  nameEn: string;
  nameZh: string;
  status: ProvenanceStatus;
  scores: Record<'jp-pc' | 'jp-am' | 'pc-am', number>;
  definition: BilingualText;
  method: BilingualText;
  source: string;
  scope: string;
  interpretation: BilingualText;
  limitations: BilingualText;
}

export interface ExperimentResponse {
  id: string;
  timestamp: string;
  stimulusOrder: string[];
  languageBg: string;
  familiarity: 'none' | 'heard' | 'familiar';
  ratings: {
    stimulusId: string;
    perceivedOrigin: 'jp' | 'hk' | 'other' | 'unsure';
    emotion: 'nostalgic' | 'tender' | 'tragic' | 'resilient';
    confidence: number;
  }[];
}
