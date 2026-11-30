import React, { useState } from 'react';
import { PianoRollNote, SongId } from '@/types/music';
import { useI18n } from '@/i18n/I18nContext';

interface Props {
  notes: PianoRollNote[];
  currentTime: number;
  duration: number;
  onSeek: (sec: number) => void;
}

const KEY_OFFSETS: Record<SongId, number> = {
  jp: 7, // G Major
  pc: 8, // Ab Major
  am: 5, // F Major
};

const SONG_COLORS: Record<SongId, string> = {
  jp: '#6189A8',
  pc: '#56927A',
  am: '#C8844B',
};

function midiToLabel(midi: number): string {
  const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const oct = Math.floor(midi / 12) - 1;
  return `${names[((midi % 12) + 12) % 12]}${oct}`;
}

export const PianoRollContour: React.FC<Props> = ({
  notes,
  currentTime,
  duration,
  onSeek,
}) => {
  const { lang } = useI18n();
  const [normalized, setNormalized] = useState(true);
  const [visibleSongs, setVisibleSongs] = useState<Record<SongId, boolean>>({
    jp: true,
    pc: true,
    am: true,
  });

  const width = 900;
  const height = 250;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const minMidi = normalized ? 60 : 60;
  const maxMidi = normalized ? 75 : 83;

  const xForTime = (t: number) => padLeft + (t / Math.max(1, duration)) * plotW;
  const yForMidi = (m: number) =>
    padTop + ((maxMidi - m) / Math.max(1, maxMidi - minMidi)) * plotH;

  const buildPolyline = (songId: SongId) => {
    const keyShift = normalized ? 0 : KEY_OFFSETS[songId];
    return notes
      .map((n) => {
        const offset =
          songId === 'jp' ? n.jpOffset : songId === 'pc' ? n.pcOffset : n.amOffset;
        const midi = n.cMidi + offset + keyShift;
        const x1 = xForTime(n.start);
        const x2 = xForTime(n.start + n.dur * 0.9);
        const y = yForMidi(midi);
        return `${x1},${y} ${x2},${y}`;
      })
      .join(' ');
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
    onSeek(ratio * duration);
  };

  return (
    <div className="bg-[#191C20] hairline-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 hairline-b">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNormalized(true)}
            className={`px-2.5 py-1 text-xs font-mono-tabular border ${
              normalized
                ? 'border-[#C2A478] text-[#C2A478] bg-[#C2A478]/10'
                : 'border-[#30353B] text-[#969DA5]'
            }`}
          >
            {lang === 'zh' ? '调性归一化 (C 大调)' : 'Key-Normalized (C Maj)'}
          </button>
          <button
            type="button"
            onClick={() => setNormalized(false)}
            className={`px-2.5 py-1 text-xs font-mono-tabular border ${
              !normalized
                ? 'border-[#C2A478] text-[#C2A478] bg-[#C2A478]/10'
                : 'border-[#30353B] text-[#969DA5]'
            }`}
          >
            {lang === 'zh' ? '各自原始音高 (G / A♭ / F)' : 'Native Keys (G / A♭ / F)'}
          </button>
        </div>

        <div className="flex items-center gap-3">
          {(['jp', 'pc', 'am'] as SongId[]).map((sid) => {
            const active = visibleSongs[sid];
            const label = sid === 'jp' ? 'JP · 夕焼けの歌' : sid === 'pc' ? 'PC · 千千闕歌' : 'AM · 夕陽之歌';
            return (
              <button
                key={sid}
                type="button"
                onClick={() => setVisibleSongs((prev) => ({ ...prev, [sid]: !prev[sid] }))}
                className={`flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono-tabular border transition-opacity ${
                  active ? 'border-[#454C55] text-[#F0EFEB]' : 'border-[#30353B] text-[#676E77] opacity-50'
                }`}
              >
                <span className="w-2.5 h-2.5" style={{ backgroundColor: SONG_COLORS[sid] }} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        onClick={handleSvgClick}
        className="w-full cursor-pointer select-none"
      >
        {/* Horizontal semitone grid lines */}
        {[60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 79, 81].map((midi) => {
          if (midi < minMidi || midi > maxMidi) return null;
          const y = yForMidi(midi);
          const isTonic = midi % 12 === 0;
          return (
            <g key={midi}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={isTonic ? '#3B4149' : '#23272D'}
                strokeWidth={1}
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill="#676E77"
                fontSize="9"
                fontFamily="var(--font-mono)"
              >
                {midiToLabel(midi)}
              </text>
            </g>
          );
        })}

        {/* Phrase / 4s bar dividers */}
        {[0, 4, 8, 12, 16].map((sec) => {
          const x = xForTime(sec);
          return (
            <g key={sec}>
              <line
                x1={x}
                y1={padTop}
                x2={x}
                y2={height - padBottom}
                stroke="#30353B"
                strokeDasharray="3,3"
              />
              <text
                x={x}
                y={height - 8}
                textAnchor="middle"
                fill="#676E77"
                fontSize="9"
                fontFamily="var(--font-mono)"
              >
                {sec}s
              </text>
            </g>
          );
        })}

        {/* Shared Piano Roll base blocks */}
        {normalized &&
          notes.map((n) => {
            const x = xForTime(n.start);
            const w = Math.max(4, xForTime(n.start + n.dur) - x - 2);
            const y = yForMidi(n.cMidi) - 5;
            return (
              <g key={n.id}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={10}
                  rx={1}
                  fill={n.shared ? 'rgba(194, 164, 120, 0.20)' : 'rgba(200, 132, 75, 0.25)'}
                  stroke={n.shared ? '#C2A478' : '#C8844B'}
                  strokeOpacity={0.65}
                  strokeWidth={0.8}
                />
                {n.tag && (
                  <text
                    x={x + w / 2}
                    y={y - 4}
                    textAnchor="middle"
                    fill={n.tag === 'divergence' ? '#C8844B' : '#C2A478'}
                    fontSize="8"
                    fontFamily="var(--font-mono)"
                  >
                    {n.tag}
                  </text>
                )}
              </g>
            );
          })}

        {/* Song F0 Contours */}
        {(['jp', 'pc', 'am'] as SongId[]).map((sid) =>
          visibleSongs[sid] ? (
            <polyline
              key={sid}
              fill="none"
              stroke={SONG_COLORS[sid]}
              strokeWidth={2}
              strokeOpacity={0.92}
              points={buildPolyline(sid)}
            />
          ) : null
        )}

        {/* Playhead */}
        <line
          x1={xForTime(currentTime)}
          y1={padTop}
          x2={xForTime(currentTime)}
          y2={height - padBottom}
          stroke="#F0EFEB"
          strokeWidth={1.5}
        />
      </svg>

      <div className="mt-2 flex flex-wrap justify-between text-[11px] text-[#969DA5]">
        <span>
          {lang === 'zh'
            ? '金色矩形：三版共享核心音符骨架 · 橙色标注：节奏/音高分化点（装饰音或微移调）'
            : 'Gold blocks: Shared melodic skeleton · Amber tags: ornamental/pitch divergence zones'}
        </span>
        <span className="font-mono-tabular">
          {lang === 'zh' ? '点击任意位置跳转播放' : 'Click timeline to audition'}
        </span>
      </div>
    </div>
  );
};
