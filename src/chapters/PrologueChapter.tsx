import React, { useState } from 'react';
import { Play, Pause, ArrowRight, Disc3, HelpCircle } from 'lucide-react';
import songsData from '@data/songs/songs.json';
import phrasesData from '@data/alignment/phrases.json';
import { useAudio } from '@/audio/AudioContext';
import { useI18n } from '@/i18n/I18nContext';
import { ChapterId } from '@/types/music';
import { ProvenanceBadge } from '@/components/common/ProvenanceBadge';

interface Props {
  onNavigate: (c: ChapterId) => void;
}

type BlindChoice = 'japanese' | 'hongkong' | 'other' | 'undetermined';

export const PrologueChapter: React.FC<Props> = ({ onNavigate }) => {
  const { engine, state } = useAudio();
  const { lang, bi } = useI18n();
  const [choice, setChoice] = useState<BlindChoice | null>(null);

  const isPlayingBlindMelody =
    state.isPlaying && state.mode === 'single' && state.activeLayer === 'melody';

  const handlePlayBlind = () => {
    if (isPlayingBlindMelody) {
      engine.pause();
    } else {
      void engine.playSingle('shared', 'melody', 0, { alignedMode: true });
    }
  };

  const blindOptions: { id: BlindChoice; labelEn: string; labelZh: string }[] = [
    { id: 'japanese', labelEn: 'Japanese', labelZh: '日本音乐风格 (Japanese)' },
    { id: 'hongkong', labelEn: 'Hong Kong / Cantopop', labelZh: '香港粤语流行 (Hong Kong)' },
    { id: 'other', labelEn: 'Other Tradition', labelZh: '其他地区或风格 (Other)' },
    { id: 'undetermined', labelEn: 'Cannot Determine', labelZh: '无法仅凭旋律判断 (Cannot Determine)' },
  ];

  // Build SVG polyline for the continuous melody thread across the opening
  const melodyPoints = phrasesData.pianoRollNotes
    .map((n) => {
      const x = ((n.start + n.dur * 0.5) / 16.0) * 1000;
      const y = 110 - ((n.cMidi - 60) / 14) * 80;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <section className="space-y-12">
      {/* Asymmetric Editorial Opening */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-4 pb-10 hairline-b items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="flex items-center gap-3">
            <span className="font-mono-tabular text-[11px] uppercase tracking-[0.16em] text-[#C2A478]">
              01 · PROLOGUE / ARCHIVAL INQUIRY
            </span>
            <ProvenanceBadge status="synthesized_reference" />
          </div>

          <h1 className="font-editorial presentation-scale-title text-5xl sm:text-6xl lg:text-7xl text-[#F0EFEB] leading-[0.98] tracking-tight">
            {lang === 'zh' ? (
              <>
                旋律有国籍吗？
                <span className="block text-3xl sm:text-4xl text-[#969DA5] mt-3 italic">
                  一条旋律，三首歌曲，两种文化。
                </span>
              </>
            ) : (
              <>
                Does a Melody Have a Nationality?
                <span className="block text-2xl sm:text-3xl text-[#969DA5] mt-3 italic">
                  One Melody, Three Songs, Two Cultures.
                </span>
              </>
            )}
          </h1>

          <p className="text-sm sm:text-base text-[#969DA5] max-w-2xl leading-relaxed">
            {lang === 'zh'
              ? '1989年，一条诞生于东京录音室的流行旋律，在数月之内同时化身为香港乐坛的两首时代金曲。当歌词语言、配器织体与演唱声腔改变之后，听众听到的究竟是同一首日本歌曲，还是属于香港的本土作品？'
              : 'In 1989, a single ballad melody written in Tokyo crossed the East China Sea and became two iconic Hong Kong songs within months. When language, orchestration, and vocal grain shift, does a melody retain its original nationality—or acquire a new cultural identity?'}
          </p>

          <div className="grid grid-cols-3 gap-4 pt-2 max-w-xl font-mono-tabular text-xs">
            <div className="hairline-t pt-2">
              <div className="text-[#6189A8]">1989.02 · TOKYO</div>
              <div className="text-[#F0EFEB] mt-0.5">近藤真彦《夕焼けの歌》</div>
            </div>
            <div className="hairline-t pt-2">
              <div className="text-[#56927A]">1989.07 · HONG KONG</div>
              <div className="text-[#F0EFEB] mt-0.5">陳慧嫻《千千闕歌》</div>
            </div>
            <div className="hairline-t pt-2">
              <div className="text-[#C8844B]">1989.09 · HONG KONG</div>
              <div className="text-[#F0EFEB] mt-0.5">梅艷芳《夕陽之歌》</div>
            </div>
          </div>
        </div>

        {/* Right: Archival Vinyl Sleeve Stack Motif */}
        <div className="lg:col-span-5 bg-[#191C20] hairline-border p-5">
          <div className="flex items-center justify-between pb-3 mb-4 hairline-b font-mono-tabular text-[11px] text-[#969DA5]">
            <span className="flex items-center gap-2">
              <Disc3 className="w-3.5 h-3.5 text-[#C2A478]" />
              {lang === 'zh' ? '1989 档案唱片样本' : '1989 ARCHIVAL PRESSINGS'}
            </span>
            <span>3 VERSIONS · 1 MELODY</span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {songsData.songs.map((song) => (
              <div key={song.id} className="space-y-2">
                <div
                  className="aspect-square bg-[#101214] hairline-border overflow-hidden"
                  style={{ borderColor: choice ? song.color : undefined }}
                >
                  <img
                    src={song.artwork}
                    alt={song.titleOriginal}
                    className={`w-full h-full object-cover transition-all duration-500 ${
                      choice ? 'opacity-100 grayscale-0' : 'opacity-45 grayscale blur-[2px]'
                    }`}
                  />
                </div>
                <div className="font-mono-tabular text-[10px] text-[#969DA5] truncate">
                  {choice ? song.titleOriginal : 'UNLABELED PRESSING'}
                </div>
              </div>
            ))}
          </div>

          <p className="mt-4 text-xs text-[#676E77] leading-relaxed">
            {choice
              ? lang === 'zh'
                ? '唱片档案已解锁：三首作品共享马饲野康二创作的同一旋律，却呈现截然不同的文化身份。'
                : 'Pressing labels unlocked: all three releases share Kōji Makaino’s melody while forging distinct cultural lives.'
              : lang === 'zh'
                ? '完成下方盲听判断后，即可揭晓三张唱片的真实谱系与文化关联。'
                : 'Complete the blind listening prompt below to unlock the three archival sleeves.'}
          </p>
        </div>
      </div>

      {/* Continuous Melody Thread SVG */}
      <div className="bg-[#191C20] hairline-border px-4 py-3">
        <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#969DA5] mb-1">
          <span>SHARED CHORUS MELODIC THREAD · BARS 1–8 (KEY-NORMALIZED TO C4)</span>
          <span>TOKYO → HONG KONG</span>
        </div>
        <svg viewBox="0 0 1000 130" className="w-full h-24">
          <line x1="0" y1="65" x2="1000" y2="65" stroke="#30353B" strokeDasharray="2,4" />
          <polyline
            fill="none"
            stroke="#C2A478"
            strokeWidth="2"
            points={melodyPoints}
          />
          {phrasesData.pianoRollNotes.map((n) => {
            const cx = ((n.start + n.dur * 0.5) / 16.0) * 1000;
            const cy = 110 - ((n.cMidi - 60) / 14) * 80;
            const active =
              isPlayingBlindMelody &&
              state.currentTime >= n.start &&
              state.currentTime <= n.start + n.dur;
            return (
              <circle
                key={n.id}
                cx={cx}
                cy={cy}
                r={active ? 6 : 3.2}
                fill={active ? '#F0EFEB' : '#C2A478'}
              />
            );
          })}
        </svg>
      </div>

      {/* Blind Listening Experiment Entry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 bg-[#191C20] hairline-border p-6 space-y-5">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-[11px] uppercase tracking-[0.12em] text-[#C2A478]">
              {lang === 'zh' ? '盲听入口 · 第一步' : 'BLIND LISTENING ENTRY · STEP 01'}
            </span>
            <HelpCircle className="w-4 h-4 text-[#969DA5]" />
          </div>

          <h2 className="font-editorial text-2xl sm:text-3xl text-[#F0EFEB]">
            {lang === 'zh'
              ? '剥离歌词与编曲，这段旋律听起来属于哪里？'
              : 'Stripped of lyrics and arrangement, where does this melody sound like it belongs?'}
          </h2>

          <p className="text-xs text-[#969DA5] leading-relaxed">
            {lang === 'zh'
              ? '请先试听这段不包含歌名、歌手、伴奏或任何语言提示的纯净主旋律（16秒核心副歌），并作出您的直觉判断。'
              : 'Audition the isolated 16-second chorus melody—with zero song titles, singers, lyrics, or instrumentation—and record your intuitive judgment.'}
          </p>

          <button
            type="button"
            onClick={handlePlayBlind}
            className="w-full py-3 px-4 flex items-center justify-center gap-3 border border-[#C2A478] bg-[#C2A478]/12 hover:bg-[#C2A478]/22 text-[#F0EFEB] font-mono-tabular text-xs uppercase tracking-wider transition-colors"
          >
            {isPlayingBlindMelody ? (
              <>
                <Pause className="w-4 h-4 text-[#C2A478]" />
                <span>{lang === 'zh' ? '暂停盲听旋律' : 'Pause Blind Melody Stimulus'}</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 text-[#C2A478]" />
                <span>{lang === 'zh' ? '播放未标记旋律样本 (16s)' : 'Play Unlabeled Melody Stimulus (16s)'}</span>
              </>
            )}
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            {blindOptions.map((opt) => {
              const selected = choice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChoice(opt.id)}
                  className={`p-3 text-left text-xs border transition-colors ${
                    selected
                      ? 'border-[#C2A478] bg-[#C2A478]/15 text-[#F0EFEB]'
                      : 'border-[#30353B] bg-[#101214] text-[#969DA5] hover:border-[#454C55] hover:text-[#F0EFEB]'
                  }`}
                >
                  {lang === 'zh' ? opt.labelZh : opt.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Reveal & Core Research Question */}
        <div className="lg:col-span-7 space-y-6">
          {!choice ? (
            <div className="bg-[#191C20]/60 hairline-border p-8 flex flex-col justify-center min-h-[320px]">
              <div className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-[#676E77] mb-3">
                {lang === 'zh' ? '等待您的直觉判断' : 'AWAITING BLIND RESPONSE'}
              </div>
              <p className="font-editorial text-2xl text-[#969DA5] italic leading-snug">
                {lang === 'zh'
                  ? '在左侧聆听纯粹旋律并做出选择，即可揭示三首歌曲的跨文化关系，并进入核心研究问题。'
                  : 'Listen to the bare melody on the left and select an origin to reveal how three distinct songs emerged from these exact intervals.'}
              </p>
            </div>
          ) : (
            <div className="bg-[#191C20] hairline-border p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 hairline-b">
                <span className="font-mono-tabular text-[11px] uppercase tracking-[0.12em] text-[#C2A478]">
                  {lang === 'zh' ? '揭晓：一条旋律的三重生命' : 'REVEAL: THREE LIVES OF ONE MELODY'}
                </span>
                <span className="font-mono-tabular text-[11px] text-[#969DA5]">
                  {lang === 'zh'
                    ? `您的判断：${blindOptions.find((o) => o.id === choice)?.labelZh}`
                    : `Your response: ${blindOptions.find((o) => o.id === choice)?.labelEn}`}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {songsData.songs.map((song) => (
                  <div
                    key={song.id}
                    className="bg-[#101214] hairline-border p-3.5 space-y-2"
                    style={{ borderTopWidth: '3px', borderTopColor: song.color }}
                  >
                    <div className="font-mono-tabular text-[10px] text-[#969DA5]">
                      {song.releaseDate} · {bi(song.region)}
                    </div>
                    <div className="font-editorial text-xl text-[#F0EFEB]">
                      {song.titleOriginal}
                    </div>
                    <div className="text-xs text-[#969DA5]">{song.artistOriginal}</div>
                    <button
                      type="button"
                      onClick={() => void engine.playSingle(song.id as 'jp' | 'pc' | 'am', 'full', 0)}
                      className="mt-2 w-full py-1.5 px-2 text-[11px] font-mono-tabular border border-[#30353B] hover:border-[#C2A478] text-[#F0EFEB] flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3 h-3" style={{ color: song.color }} />
                      <span>{lang === 'zh' ? '试听此版本' : 'Audition Version'}</span>
                    </button>
                  </div>
                ))}
              </div>

              <div className="p-4 bg-[#101214] hairline-border border-l-2 border-l-[#C2A478] space-y-2">
                <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#C2A478]">
                  {lang === 'zh' ? '核心研究问题 · OPEN RESEARCH QUESTION' : 'CORE RESEARCH INQUIRY'}
                </div>
                <p className="text-sm text-[#F0EFEB] leading-relaxed">
                  {lang === 'zh'
                    ? '旋律的地理出身（Tokyo）、音乐本体编排与听众感知的文化归属（Hong Kong），三者是否必须一致？如果同一条旋律能同时承载昭和男儿的孤勇、留学惜别的温柔以及港产江湖的宿命，文化身份究竟附着在“音符”上，还是附着在“声音与语境”的再创造中？'
                    : 'Must melodic origin, musical expression, and cultural belonging align? Before jumping to conclusions, this laboratory invites you to dissect the historical archive, listen across isolated stems, inspect quantitative music forensics, and remix the tracks yourself.'}
                </p>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('genealogy')}
                  className="px-4 py-2 bg-[#C2A478] text-[#101214] font-mono-tabular text-xs font-medium flex items-center gap-2 hover:bg-[#d3b68b] transition-colors"
                >
                  <span>{lang === 'zh' ? '进入 02 音乐谱系档案' : 'Proceed to 02 · Music Genealogy'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('listening')}
                  className="px-4 py-2 border border-[#30353B] hover:border-[#C2A478] text-[#F0EFEB] font-mono-tabular text-xs flex items-center gap-2 transition-colors"
                >
                  <span>{lang === 'zh' ? '直接进入 03 对照聆听台' : 'Jump to 03 · Listening Lab'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
