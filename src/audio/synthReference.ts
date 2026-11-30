import phrasesData from '@data/alignment/phrases.json';
import { SongId, StemName } from '@/types/music';

const SAMPLE_RATE = 44100;
const BASE_DURATION = 16.0;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const CHORD_PROGRESSION_C: number[][] = [
  [48, 60, 64, 67], // Bar 1: I (C)
  [47, 55, 62, 67], // Bar 2: V/vii (G/B)
  [45, 57, 60, 64], // Bar 3: vi (Am)
  [43, 52, 59, 64], // Bar 4: iii (Em)
  [41, 53, 57, 60], // Bar 5: IV (F)
  [40, 52, 55, 60], // Bar 6: I/iii (C/E)
  [41, 53, 56, 60], // Bar 7: ii7 / iv color (Fm/Dm7)
  [43, 55, 60, 62], // Bar 8: Vsus4 -> V (G)
];

const SONG_PARAMS: Record<SongId, { semitones: number; tempoRatio: number; vocalOctaveOffset: number }> = {
  jp: { semitones: 7, tempoRatio: 74 / 74, vocalOctaveOffset: -12 },   // G Major, 74 BPM, Male register
  pc: { semitones: 8, tempoRatio: 76 / 74, vocalOctaveOffset: 0 },     // Ab Major, 76 BPM, Soprano register
  am: { semitones: 5, tempoRatio: 72 / 74, vocalOctaveOffset: -5 },    // F Major, 72 BPM, Contralto register
};

function createNoiseBuffer(ctx: BaseAudioContext, duration: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic LCG PRNG so synthesized stems have identical reproducible waveforms
  let seed = 19890203;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

function scheduleVocals(
  ctx: OfflineAudioContext,
  master: GainNode,
  songId: SongId,
  semitoneShift: number,
  timeScale: number
) {
  const notes = phrasesData.pianoRollNotes;
  const octaveShift = SONG_PARAMS[songId].vocalOctaveOffset;

  for (const n of notes) {
    const start = n.start / timeScale;
    const dur = Math.max(0.15, (n.dur * 0.92) / timeScale);
    const offset =
      songId === 'jp' ? n.jpOffset : songId === 'pc' ? n.pcOffset : n.amOffset;
    const midi = n.cMidi + offset + semitoneShift + octaveShift;
    const freq = midiToFreq(midi);

    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    if (songId === 'jp') {
      osc.type = 'sawtooth';
      subOsc.type = 'triangle';
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 1.4;
    } else if (songId === 'pc') {
      osc.type = 'triangle';
      subOsc.type = 'sine';
      filter.type = 'lowpass';
      filter.frequency.value = 2600;
    } else {
      osc.type = 'sawtooth';
      subOsc.type = 'sine';
      filter.type = 'lowpass';
      filter.frequency.value = 1450;
    }

    osc.frequency.setValueAtTime(freq, start);
    subOsc.frequency.setValueAtTime(freq * (songId === 'pc' ? 2 : 1), start);

    // Subtle vibrato on sustained notes
    if (dur > 0.6) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = songId === 'am' ? 5.1 : songId === 'pc' ? 5.6 : 4.8;
      lfoGain.gain.value = songId === 'am' ? 5.5 : 3.2;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(start + 0.15);
      lfo.stop(start + dur);
    }

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(songId === 'pc' ? 0.28 : 0.25, start + 0.05);
    env.gain.setValueAtTime(songId === 'pc' ? 0.24 : 0.22, start + dur * 0.75);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.25;

    osc.connect(filter);
    subOsc.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(master);

    osc.start(start);
    subOsc.start(start);
    osc.stop(start + dur + 0.02);
    subOsc.stop(start + dur + 0.02);
  }
}

function scheduleDrums(
  ctx: OfflineAudioContext,
  master: GainNode,
  songId: SongId,
  timeScale: number
) {
  const noiseBuf = createNoiseBuffer(ctx, 0.35);
  const beatDur = 0.5 / timeScale; // 16s = 32 beats (2s per bar)
  const totalBeats = 32;

  for (let b = 0; b < totalBeats; b++) {
    const t = b * beatDur;
    const beatInBar = b % 4;

    // Kick on 1 & 3 (and syncopation in JP)
    if (beatInBar === 0 || beatInBar === 2 || (songId === 'jp' && b % 8 === 7)) {
      const kick = ctx.createOscillator();
      const kEnv = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(songId === 'am' ? 105 : 120, t);
      kick.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      kEnv.gain.setValueAtTime(0.45, t);
      kEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      kick.connect(kEnv);
      kEnv.connect(master);
      kick.start(t);
      kick.stop(t + 0.24);
    }

    // Snare on 2 & 4
    if (beatInBar === 1 || beatInBar === 3) {
      const snare = ctx.createBufferSource();
      snare.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = songId === 'jp' ? 1900 : songId === 'pc' ? 2400 : 1450;
      const sEnv = ctx.createGain();
      sEnv.gain.setValueAtTime(songId === 'jp' ? 0.24 : 0.17, t);
      sEnv.gain.exponentialRampToValueAtTime(0.001, t + (songId === 'jp' ? 0.22 : 0.14));
      snare.connect(bp);
      bp.connect(sEnv);
      sEnv.connect(master);
      snare.start(t);
      snare.stop(t + 0.24);
    }

    // Hi-hat / shaker pulse
    for (let sub = 0; sub < 2; sub++) {
      const ht = t + sub * (beatDur * 0.5);
      const hat = ctx.createBufferSource();
      hat.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const hEnv = ctx.createGain();
      hEnv.gain.setValueAtTime(songId === 'pc' ? 0.055 : 0.04, ht);
      hEnv.gain.exponentialRampToValueAtTime(0.001, ht + 0.045);
      hat.connect(hp);
      hp.connect(hEnv);
      hEnv.connect(master);
      hat.start(ht);
      hat.stop(ht + 0.05);
    }
  }
}

function scheduleBass(
  ctx: OfflineAudioContext,
  master: GainNode,
  songId: SongId,
  semitoneShift: number,
  timeScale: number
) {
  const barDur = 2.0 / timeScale;
  CHORD_PROGRESSION_C.forEach((chord, barIdx) => {
    const start = barIdx * barDur;
    const rootMidi = chord[0] - 12 + semitoneShift;
    const freq = midiToFreq(rootMidi);
    const pulses = songId === 'jp' ? 4 : 2;
    const pulseDur = barDur / pulses;

    for (let p = 0; p < pulses; p++) {
      const t = start + p * pulseDur;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const env = ctx.createGain();
      osc.type = songId === 'am' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      lp.type = 'lowpass';
      lp.frequency.value = songId === 'jp' ? 420 : 320;
      env.gain.setValueAtTime(0.001, t);
      env.gain.linearRampToValueAtTime(0.32, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, t + pulseDur * 0.92);
      osc.connect(lp);
      lp.connect(env);
      env.connect(master);
      osc.start(t);
      osc.stop(t + pulseDur);
    }
  });
}

function scheduleOther(
  ctx: OfflineAudioContext,
  master: GainNode,
  songId: SongId,
  semitoneShift: number,
  timeScale: number
) {
  const barDur = 2.0 / timeScale;
  CHORD_PROGRESSION_C.forEach((chord, barIdx) => {
    const start = barIdx * barDur;
    // Bar 7 color adjustment for AM (minor iv flavor)
    const tones =
      barIdx === 6 && songId !== 'am'
        ? [43, 53, 57, 60]
        : chord;

    // Sustained pad / strings / brass chord
    tones.slice(1).forEach((midi, voiceIdx) => {
      const freq = midiToFreq(midi + semitoneShift);
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const env = ctx.createGain();

      osc.type = songId === 'jp' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      lp.type = 'lowpass';
      lp.frequency.value = songId === 'jp' ? 1850 : songId === 'pc' ? 2300 : 1250;

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.065, start + (songId === 'jp' ? 0.04 : 0.25));
      env.gain.setValueAtTime(0.055, start + barDur * 0.8);
      env.gain.exponentialRampToValueAtTime(0.0001, start + barDur * 0.98);

      osc.connect(lp);
      lp.connect(env);
      env.connect(master);
      osc.start(start);
      osc.stop(start + barDur);

      // Clean arpeggiated guitar fill for Priscilla Chan version
      if (songId === 'pc') {
        const arpTime = start + voiceIdx * (barDur / 4);
        const arpOsc = ctx.createOscillator();
        const arpEnv = ctx.createGain();
        arpOsc.type = 'sine';
        arpOsc.frequency.setValueAtTime(freq * 2, arpTime);
        arpEnv.gain.setValueAtTime(0.001, arpTime);
        arpEnv.gain.linearRampToValueAtTime(0.06, arpTime + 0.01);
        arpEnv.gain.exponentialRampToValueAtTime(0.0001, arpTime + 0.45);
        arpOsc.connect(arpEnv);
        arpEnv.connect(master);
        arpOsc.start(arpTime);
        arpOsc.stop(arpTime + 0.48);
      }
    });
  });
}

function scheduleMelodyReference(ctx: OfflineAudioContext, master: GainNode) {
  for (const n of phrasesData.pianoRollNotes) {
    const start = n.start;
    const dur = Math.max(0.15, n.dur * 0.9);
    const freq = midiToFreq(n.cMidi);

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    overtone.frequency.setValueAtTime(freq * 2, start);

    const overGain = ctx.createGain();
    overGain.gain.value = 0.18;

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(0.24, start + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(env);
    overtone.connect(overGain);
    overGain.connect(env);
    env.connect(master);

    osc.start(start);
    overtone.start(start);
    osc.stop(start + dur + 0.02);
    overtone.stop(start + dur + 0.02);
  }
}

export async function renderSynthesizedBuffer(options: {
  songId: SongId | 'shared';
  stem: StemName | 'full' | 'instrumental';
  alignedMode: boolean;
}): Promise<AudioBuffer> {
  const { songId, stem, alignedMode } = options;

  if (songId === 'shared' || stem === 'melody_ref') {
    const ctx = new OfflineAudioContext(2, Math.floor(SAMPLE_RATE * BASE_DURATION), SAMPLE_RATE);
    const master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(ctx.destination);
    scheduleMelodyReference(ctx, master);
    return ctx.startRendering();
  }

  const params = SONG_PARAMS[songId];
  // In alignedMode, all versions lock to C Major (0 semitones) & 74 BPM (timeScale = 1)
  const semitoneShift = alignedMode ? 0 : params.semitones;
  const timeScale = alignedMode ? 1.0 : params.tempoRatio;
  const duration = BASE_DURATION / timeScale;

  const ctx = new OfflineAudioContext(2, Math.floor(SAMPLE_RATE * duration), SAMPLE_RATE);
  const master = ctx.createGain();
  master.gain.value = 0.88;
  master.connect(ctx.destination);

  if (stem === 'vocals' || stem === 'full') {
    scheduleVocals(ctx, master, songId, semitoneShift, timeScale);
  }
  if (stem === 'drums' || stem === 'instrumental' || stem === 'full') {
    scheduleDrums(ctx, master, songId, timeScale);
  }
  if (stem === 'bass' || stem === 'instrumental' || stem === 'full') {
    scheduleBass(ctx, master, songId, semitoneShift, timeScale);
  }
  if (stem === 'other' || stem === 'instrumental' || stem === 'full') {
    scheduleOther(ctx, master, songId, semitoneShift, timeScale);
  }

  return ctx.startRendering();
}
