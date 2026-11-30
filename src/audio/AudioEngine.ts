import songsData from '@data/songs/songs.json';
import { AudioLayer, ProvenanceStatus, SongId, StemName } from '@/types/music';
import { renderSynthesizedBuffer } from './synthReference';

export interface StemMixerSettings {
  gain: number;
  muted: boolean;
  solo: boolean;
}

export interface UrlStemConfig extends StemMixerSettings {
  url: string;
}

export interface EngineSnapshot {
  mode: 'single' | 'daw' | 'reconstruction' | 'url' | 'url_stems';
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  activeSongId: SongId | 'shared';
  activeLayer: AudioLayer;
  alignedMode: boolean;
  loopEnabled: boolean;
  loopRange: [number, number] | null;
  currentTime: number;
  duration: number;
  masterVolume: number;
  sourceType: ProvenanceStatus;
  waveformPeaks: number[];
  customUrl: string | null;
  customLabel: string | null;
  customColor: string | null;
  customTrackId: string | null;
  customStems: Record<string, UrlStemConfig>;
  dawTracks: Record<StemName, StemMixerSettings>;
  reconConfig: {
    vocalSongId: SongId;
    instrumentalSongId: SongId;
    vocalGain: number;
    instrumentalGain: number;
    melodyGain: number;
    vocalMuted: boolean;
    instrumentalMuted: boolean;
    melodyMuted: boolean;
    abCompareOriginal: boolean;
  };
}

export function computeWaveformPeaks(buffer: AudioBuffer, targetBins = 180): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const blockSize = Math.max(1, Math.floor(ch0.length / targetBins));
  const peaks: number[] = [];

  let maxVal = 0.0001;
  for (let i = 0; i < targetBins; i++) {
    const start = i * blockSize;
    const end = Math.min(ch0.length, start + blockSize);
    let sumSq = 0;
    for (let j = start; j < end; j++) {
      const sample = 0.5 * (ch0[j] + ch1[j]);
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    peaks.push(rms);
    if (rms > maxVal) maxVal = rms;
  }

  return peaks.map((p) => Math.min(1, p / maxVal));
}

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private activeSources: { source: AudioBufferSourceNode; gainNode: GainNode; key: string }[] = [];
  private bufferCache = new Map<string, { buffer: AudioBuffer; sourceType: ProvenanceStatus }>();

  private playStartCtxTime = 0;
  private playStartOffset = 0;
  private rafId: number | null = null;
  private listeners = new Set<() => void>();

  public state: EngineSnapshot = {
    mode: 'single',
    isPlaying: false,
    isLoading: false,
    error: null,
    activeSongId: 'jp',
    activeLayer: 'full',
    alignedMode: true,
    loopEnabled: false,
    loopRange: null,
    currentTime: 0,
    duration: 16.0,
    masterVolume: 0.85,
    sourceType: 'synthesized_reference',
    waveformPeaks: [],
    customUrl: null,
    customLabel: null,
    customColor: null,
    customTrackId: null,
    customStems: {},
    dawTracks: {
      vocals: { gain: 0.92, muted: false, solo: false },
      drums: { gain: 0.8, muted: false, solo: false },
      bass: { gain: 0.82, muted: false, solo: false },
      other: { gain: 0.78, muted: false, solo: false },
      melody_ref: { gain: 0.55, muted: true, solo: false },
    },
    reconConfig: {
      vocalSongId: 'pc',
      instrumentalSongId: 'jp',
      vocalGain: 0.96,
      instrumentalGain: 0.78,
      melodyGain: 0.45,
      vocalMuted: false,
      instrumentalMuted: false,
      melodyMuted: true,
      abCompareOriginal: false,
    },
  };

  private ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.state.masterVolume;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private resolveLocalUrl(
    songId: SongId | 'shared',
    stem: StemName | 'full' | 'instrumental'
  ): string | undefined {
    if (songId === 'shared' || stem === 'melody_ref') {
      return songsData.sharedMelodyReference.sourceType === 'verified_local'
        ? songsData.sharedMelodyReference.url
        : undefined;
    }
    const song = songsData.songs.find((s) => s.id === songId);
    if (!song || song.audio.sourceType !== 'verified_local') return undefined;
    return song.audio.tracks[stem as keyof typeof song.audio.tracks];
  }

  private async getBuffer(
    songId: SongId | 'shared',
    stem: StemName | 'full' | 'instrumental',
    alignedMode: boolean,
    localUrl?: string
  ): Promise<{ buffer: AudioBuffer; sourceType: ProvenanceStatus }> {
    const resolvedUrl = localUrl ?? this.resolveLocalUrl(songId, stem);
    const key = `${songId}:${stem}:${alignedMode ? 'aligned' : 'orig'}:${resolvedUrl ?? ''}`;
    const cached = this.bufferCache.get(key);
    if (cached) return cached;

    if (resolvedUrl) {
      try {
        const res = await fetch(resolvedUrl, { method: 'GET' });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && !contentType.includes('text/html')) {
          this.ensureContext();
          const arr = await res.arrayBuffer();
          const decoded = await this.ctx!.decodeAudioData(arr);
          const entry = { buffer: decoded, sourceType: 'verified_local' as ProvenanceStatus };
          this.bufferCache.set(key, entry);
          return entry;
        }
      } catch {
        // Silently fall back to deterministic synthesized studio reference
      }
    }

    const buffer = await renderSynthesizedBuffer({ songId, stem, alignedMode });
    const entry = { buffer, sourceType: 'synthesized_reference' as ProvenanceStatus };
    this.bufferCache.set(key, entry);
    return entry;
  }

  private stopSources() {
    for (const item of this.activeSources) {
      try {
        item.source.onended = null;
        item.source.stop();
        item.source.disconnect();
        item.gainNode.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private async fetchAndDecodeUrl(url: string): Promise<AudioBuffer> {
    const cacheKey = `url:${url}`;
    const cached = this.bufferCache.get(cacheKey);
    if (cached) return cached.buffer;
    this.ensureContext();
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch audio (${res.status})`);
    }
    const arr = await res.arrayBuffer();
    const decoded = await this.ctx!.decodeAudioData(arr);
    this.bufferCache.set(cacheKey, { buffer: decoded, sourceType: 'verified_local' });
    return decoded;
  }

  private updateMultiTrackGains() {
    if (!this.ctx) return;
    if (this.state.mode === 'daw') {
      const tracks = this.state.dawTracks;
      const anySolo = Object.values(tracks).some((t) => t.solo);
      for (const item of this.activeSources) {
        const cfg = tracks[item.key as StemName];
        if (!cfg) continue;
        const active = anySolo ? cfg.solo && !cfg.muted : !cfg.muted;
        item.gainNode.gain.setTargetAtTime(active ? cfg.gain : 0, this.ctx.currentTime, 0.015);
      }
    } else if (this.state.mode === 'url_stems') {
      const stems = this.state.customStems;
      const anySolo = Object.values(stems).some((t) => t.solo);
      for (const item of this.activeSources) {
        const cfg = stems[item.key];
        if (!cfg) continue;
        const active = anySolo ? cfg.solo && !cfg.muted : !cfg.muted;
        item.gainNode.gain.setTargetAtTime(active ? cfg.gain : 0, this.ctx.currentTime, 0.015);
      }
    } else if (this.state.mode === 'reconstruction') {
      const r = this.state.reconConfig;
      for (const item of this.activeSources) {
        if (item.key === 'recon_vocal') {
          item.gainNode.gain.setTargetAtTime(r.vocalMuted ? 0 : r.vocalGain, this.ctx.currentTime, 0.015);
        } else if (item.key === 'recon_inst') {
          item.gainNode.gain.setTargetAtTime(r.instrumentalMuted ? 0 : r.instrumentalGain, this.ctx.currentTime, 0.015);
        } else if (item.key === 'recon_melody') {
          item.gainNode.gain.setTargetAtTime(r.melodyMuted ? 0 : r.melodyGain, this.ctx.currentTime, 0.015);
        }
      }
    }
  }

  private startTick() {
    const tick = () => {
      if (!this.state.isPlaying || !this.ctx) return;
      const elapsed = this.ctx.currentTime - this.playStartCtxTime;
      let pos = this.playStartOffset + elapsed;

      if (this.state.loopEnabled && this.state.loopRange) {
        const [ls, le] = this.state.loopRange;
        if (pos >= le) {
          this.seek(ls);
          return;
        }
      }

      if (pos >= this.state.duration) {
        if (this.state.loopEnabled) {
          this.seek(0);
          return;
        } else {
          this.stopSources();
          this.state = { ...this.state, isPlaying: false, currentTime: 0 };
          this.emit();
          return;
        }
      }

      this.state = { ...this.state, currentTime: pos };
      this.emit();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private async startPlaybackAt(offsetSec: number) {
    this.ensureContext();
    this.stopSources();
    this.state = { ...this.state, isLoading: true, error: null };
    this.emit();

    try {
      const entries: { key: string; buffer: AudioBuffer; gain: number; sourceType: ProvenanceStatus }[] = [];

      if (this.state.mode === 'url' && this.state.customUrl) {
        const buf = await this.fetchAndDecodeUrl(this.state.customUrl);
        entries.push({ key: 'url', buffer: buf, gain: 1.0, sourceType: 'verified_local' });
      } else if (this.state.mode === 'url_stems') {
        const stemEntries = Object.entries(this.state.customStems);
        if (stemEntries.length === 0) throw new Error('No separated stems loaded');
        const buffers = await Promise.all(stemEntries.map(([, cfg]) => this.fetchAndDecodeUrl(cfg.url)));
        const anySolo = stemEntries.some(([, cfg]) => cfg.solo);
        stemEntries.forEach(([name, cfg], idx) => {
          const active = anySolo ? cfg.solo && !cfg.muted : !cfg.muted;
          entries.push({
            key: name,
            buffer: buffers[idx],
            gain: active ? cfg.gain : 0,
            sourceType: 'verified_local',
          });
        });
      } else if (this.state.mode === 'single') {
        const stem: StemName | 'full' | 'instrumental' =
          this.state.activeLayer === 'melody' ? 'melody_ref' : this.state.activeLayer;
        const songId = this.state.activeLayer === 'melody' ? 'shared' : this.state.activeSongId;
        const res = await this.getBuffer(songId, stem, this.state.alignedMode);
        entries.push({ key: 'single', buffer: res.buffer, gain: 1.0, sourceType: res.sourceType });
      } else if (this.state.mode === 'daw') {
        const stems: StemName[] = ['vocals', 'drums', 'bass', 'other', 'melody_ref'];
        const results = await Promise.all(
          stems.map((s) =>
            this.getBuffer(
              s === 'melody_ref' ? 'shared' : this.state.activeSongId,
              s,
              this.state.alignedMode
            )
          )
        );
        const anySolo = Object.values(this.state.dawTracks).some((t) => t.solo);
        stems.forEach((s, idx) => {
          const cfg = this.state.dawTracks[s];
          const active = anySolo ? cfg.solo && !cfg.muted : !cfg.muted;
          entries.push({
            key: s,
            buffer: results[idx].buffer,
            gain: active ? cfg.gain : 0,
            sourceType: results[idx].sourceType,
          });
        });
      } else {
        // Reconstruction Lab — always aligned to shared C Major 74 BPM grid
        const r = this.state.reconConfig;
        const instSong = r.abCompareOriginal ? r.vocalSongId : r.instrumentalSongId;
        const [voxRes, instRes, melRes] = await Promise.all([
          this.getBuffer(r.vocalSongId, 'vocals', true),
          this.getBuffer(instSong, 'instrumental', true),
          this.getBuffer('shared', 'melody_ref', true),
        ]);
        entries.push(
          { key: 'recon_vocal', buffer: voxRes.buffer, gain: r.vocalMuted ? 0 : r.vocalGain, sourceType: voxRes.sourceType },
          { key: 'recon_inst', buffer: instRes.buffer, gain: r.instrumentalMuted ? 0 : r.instrumentalGain, sourceType: instRes.sourceType },
          { key: 'recon_melody', buffer: melRes.buffer, gain: r.melodyMuted ? 0 : r.melodyGain, sourceType: melRes.sourceType }
        );
      }

      const duration = entries[0].buffer.duration;
      const clampedOffset = Math.max(0, Math.min(offsetSec, duration - 0.05));
      const peaks = computeWaveformPeaks(entries[0].buffer);

      for (const e of entries) {
        const src = this.ctx!.createBufferSource();
        src.buffer = e.buffer;
        const g = this.ctx!.createGain();
        g.gain.value = e.gain;
        src.connect(g);
        g.connect(this.masterGain!);
        src.start(0, clampedOffset);
        this.activeSources.push({ source: src, gainNode: g, key: e.key });
      }

      this.playStartCtxTime = this.ctx!.currentTime;
      this.playStartOffset = clampedOffset;
      this.state = {
        ...this.state,
        isPlaying: true,
        isLoading: false,
        duration,
        currentTime: clampedOffset,
        sourceType: entries[0].sourceType,
        waveformPeaks: peaks,
      };
      this.emit();
      this.startTick();
    } catch (err) {
      this.state = {
        ...this.state,
        isPlaying: false,
        isLoading: false,
        error: err instanceof Error ? err.message : 'Audio playback initialization failed',
      };
      this.emit();
    }
  }

  public async preloadWaveform(
    songId: SongId | 'shared' = this.state.activeSongId,
    layer: AudioLayer = this.state.activeLayer,
    alignedMode = this.state.alignedMode
  ) {
    const stem: StemName | 'full' | 'instrumental' = layer === 'melody' ? 'melody_ref' : layer;
    const targetSong = layer === 'melody' ? 'shared' : songId;
    const res = await this.getBuffer(targetSong, stem, alignedMode);
    this.state = {
      ...this.state,
      duration: res.buffer.duration,
      sourceType: res.sourceType,
      waveformPeaks: computeWaveformPeaks(res.buffer),
    };
    this.emit();
  }

  public async playSingle(
    songId: SongId | 'shared',
    layer: AudioLayer,
    startSec = 0,
    options?: { alignedMode?: boolean; loopRange?: [number, number] | null }
  ) {
    const alignedMode = options?.alignedMode ?? this.state.alignedMode;
    this.state = {
      ...this.state,
      mode: 'single',
      activeSongId: songId,
      activeLayer: layer,
      alignedMode,
      loopRange: options?.loopRange ?? null,
      loopEnabled: options?.loopRange ? true : this.state.loopEnabled,
    };
    await this.startPlaybackAt(startSec);
  }

  public async playDaw(songId: SongId, startSec = this.state.currentTime) {
    this.state = {
      ...this.state,
      mode: 'daw',
      activeSongId: songId,
    };
    await this.startPlaybackAt(startSec);
  }

  public async playReconstruction(startSec = 0) {
    this.state = {
      ...this.state,
      mode: 'reconstruction',
    };
    await this.startPlaybackAt(startSec);
  }

  public async togglePlayPause() {
    if (this.state.isPlaying) {
      this.stopSources();
      this.state = { ...this.state, isPlaying: false };
      this.emit();
    } else {
      await this.startPlaybackAt(this.state.currentTime);
    }
  }

  public pause() {
    if (!this.state.isPlaying) return;
    this.stopSources();
    this.state = { ...this.state, isPlaying: false };
    this.emit();
  }

  public seek(sec: number) {
    const clamped = Math.max(0, Math.min(sec, this.state.duration));
    this.state = { ...this.state, currentTime: clamped };
    this.emit();
    if (this.state.isPlaying) {
      void this.startPlaybackAt(clamped);
    }
  }

  public setAlignedMode(aligned: boolean) {
    const wasPlaying = this.state.isPlaying;
    const pos = this.state.currentTime;
    this.state = { ...this.state, alignedMode: aligned };
    if (wasPlaying) {
      void this.startPlaybackAt(pos);
    } else {
      void this.preloadWaveform(this.state.activeSongId, this.state.activeLayer, aligned);
    }
  }

  public toggleLoop(range?: [number, number] | null) {
    if (range !== undefined) {
      this.state = { ...this.state, loopRange: range, loopEnabled: range !== null };
    } else {
      this.state = { ...this.state, loopEnabled: !this.state.loopEnabled };
    }
    this.emit();
  }

  public setMasterVolume(val: number) {
    const v = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.015);
    }
    this.state = { ...this.state, masterVolume: v };
    this.emit();
  }

  public updateDawTrack(stem: StemName, patch: Partial<StemMixerSettings>) {
    this.state = {
      ...this.state,
      dawTracks: {
        ...this.state.dawTracks,
        [stem]: { ...this.state.dawTracks[stem], ...patch },
      },
    };
    this.updateMultiTrackGains();
    this.emit();
  }

  public updateReconConfig(patch: Partial<EngineSnapshot['reconConfig']>) {
    const prev = this.state.reconConfig;
    const next = { ...prev, ...patch };
    const sourceChanged =
      prev.vocalSongId !== next.vocalSongId ||
      prev.instrumentalSongId !== next.instrumentalSongId ||
      prev.abCompareOriginal !== next.abCompareOriginal;

    this.state = { ...this.state, reconConfig: next };
    if (sourceChanged && this.state.isPlaying && this.state.mode === 'reconstruction') {
      void this.startPlaybackAt(this.state.currentTime);
    } else {
      this.updateMultiTrackGains();
      this.emit();
    }
  }

  public async playUrl(
    url: string,
    options?: {
      label?: string;
      color?: string;
      trackId?: string;
      startSec?: number;
      loopRange?: [number, number] | null;
    }
  ) {
    this.state = {
      ...this.state,
      mode: 'url',
      customUrl: url,
      customLabel: options?.label ?? 'Uploaded Track',
      customColor: options?.color ?? '#5D93C4',
      customTrackId: options?.trackId ?? null,
      loopRange: options?.loopRange ?? null,
      loopEnabled: options?.loopRange ? true : this.state.loopEnabled,
    };
    await this.startPlaybackAt(options?.startSec ?? 0);
  }

  public async playUrlStems(
    trackId: string,
    label: string,
    color: string,
    stemUrls: Record<string, string>,
    startSec = 0
  ) {
    const customStems: Record<string, UrlStemConfig> = {};
    for (const [k, u] of Object.entries(stemUrls)) {
      const prev = this.state.customStems[k];
      customStems[k] = {
        url: u,
        gain: prev?.gain ?? 0.9,
        muted: prev?.muted ?? false,
        solo: prev?.solo ?? false,
      };
    }
    this.state = {
      ...this.state,
      mode: 'url_stems',
      customTrackId: trackId,
      customLabel: label,
      customColor: color,
      customStems,
    };
    await this.startPlaybackAt(startSec);
  }

  public updateUrlStem(stemName: string, patch: Partial<StemMixerSettings>) {
    const cur = this.state.customStems[stemName];
    if (!cur) return;
    this.state = {
      ...this.state,
      customStems: {
        ...this.state.customStems,
        [stemName]: { ...cur, ...patch },
      },
    };
    this.updateMultiTrackGains();
    this.emit();
  }
}

export const audioEngine = new StudioAudioEngine();
