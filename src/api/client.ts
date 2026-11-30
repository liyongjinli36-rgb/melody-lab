import {
  AIInterpretResponse,
  AnalysisJob,
  BackendHealth,
  ExtractedChord,
  ExtractedNote,
  LyricsPayload,
  PairComparisonResult,
  RemixResponse,
  TrackHarmony,
  TrackMelody,
  TrackSlot,
  UploadedTrack,
} from '@/types/lab';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = String(err.detail);
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => jsonFetch<BackendHealth>('/api/health'),

  listWorkspaceTracks: () =>
    jsonFetch<{
      tracks: Partial<Record<TrackSlot, UploadedTrack>>;
      analyses: Record<string, import('@/types/lab').TrackAnalysisBundle>;
      lyrics: Record<string, LyricsPayload>;
      comparisons: Record<string, PairComparisonResult>;
    }>('/api/tracks'),

  saveDeepSeekSettings: (payload: { apiKey: string; baseUrl?: string; model?: string }) =>
    jsonFetch<{ configured: boolean; model: string; baseUrl: string }>('/api/settings/deepseek', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  uploadTrack: async (file: File, slot: TrackSlot): Promise<UploadedTrack> => {
    const form = new FormData();
    form.append('file', file);
    form.append('slot', slot);
    return jsonFetch<UploadedTrack>('/api/tracks/upload', {
      method: 'POST',
      body: form,
    });
  },

  updateMetadata: (trackId: string, patch: { title?: string; artist?: string; language?: string }) =>
    jsonFetch<UploadedTrack>(`/api/tracks/${trackId}/metadata`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deleteTrack: (trackId: string) =>
    jsonFetch<{ deleted: string }>(`/api/tracks/${trackId}`, { method: 'DELETE' }),

  startAnalysis: (trackIds: string[], opts?: { forceRecompute?: boolean; runStems?: boolean }) =>
    jsonFetch<AnalysisJob>('/api/jobs/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackIds,
        forceRecompute: opts?.forceRecompute ?? false,
        runStems: opts?.runStems ?? false,
      }),
    }),

  getJob: (jobId: string) => jsonFetch<AnalysisJob>(`/api/jobs/${jobId}`),

  cancelJob: (jobId: string) =>
    jsonFetch<{ cancelled: boolean }>(`/api/jobs/${jobId}/cancel`, { method: 'POST' }),

  runStems: (trackId: string) =>
    jsonFetch<{ track: UploadedTrack; result: Record<string, unknown> }>(
      `/api/tracks/${trackId}/stems`,
      { method: 'POST' }
    ),

  updateMelodyNotes: (trackId: string, notes: ExtractedNote[]) =>
    jsonFetch<TrackMelody>(`/api/tracks/${trackId}/melody`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes }),
    }),

  updateHarmonyChords: (trackId: string, chords: ExtractedChord[]) =>
    jsonFetch<TrackHarmony>(`/api/tracks/${trackId}/harmony`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chords }),
    }),

  saveOrTranscribeLyrics: (
    trackId: string,
    payload: {
      mode: 'manual' | 'txt' | 'lrc' | 'auto_local_whisper' | 'auto_external_asr';
      content?: string;
      languageHint?: string;
      consentExternalAsr?: boolean;
    }
  ) =>
    jsonFetch<LyricsPayload>(`/api/tracks/${trackId}/lyrics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  recomputeLyricSimilarity: (trackIds: string[]) =>
    jsonFetch<PairComparisonResult>('/api/tracks/compare-lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackIds }),
    }),

  aiInterpret: (payload: {
    trackAId: string;
    trackBId?: string;
    task: 'explain_features' | 'compare_songs' | 'translate_lyrics' | 'compare_themes' | 'research_questions';
    targetLanguage: string;
    customPrompt?: string;
  }) =>
    jsonFetch<AIInterpretResponse>('/api/ai/interpret', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  renderRemix: (payload: {
    vocalTrackId: string;
    instrumentalTrackId: string;
    startSec: number;
    durationSec: number;
    forceIncompatible?: boolean;
  }) =>
    jsonFetch<RemixResponse>('/api/remix/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  cleanupStorage: () =>
    jsonFetch<{ cleaned: boolean }>('/api/storage/cleanup', { method: 'DELETE' }),
};
