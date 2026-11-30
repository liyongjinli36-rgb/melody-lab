import React, { useEffect, useRef } from 'react';
import { useAudio } from '@/audio/AudioContext';

export const VUMeter: React.FC<{ bars?: number; height?: number }> = ({
  bars = 14,
  height = 20,
}) => {
  const { engine, state } = useAudio();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf: number;
    const dataArray = new Uint8Array(128);

    const draw = () => {
      const analyser = engine.getAnalyser();
      let rms = 0;
      if (analyser && state.isPlaying) {
        analyser.getByteTimeDomainData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const v = (dataArray[i] - 128) / 128;
          sum += v * v;
        }
        rms = Math.sqrt(sum / dataArray.length);
      }
      // Convert RMS to perceptual studio meter level (0..1)
      const level = state.isPlaying ? Math.min(1, Math.pow(rms * 3.1, 0.72)) : 0;
      const litBars = Math.round(level * bars);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const segW = Math.floor((canvas.width - (bars - 1) * 2) / bars);
      for (let i = 0; i < bars; i++) {
        const x = i * (segW + 2);
        const lit = i < litBars;
        if (!lit) {
          ctx.fillStyle = '#242930';
        } else if (i >= bars - 2) {
          ctx.fillStyle = '#C8844B';
        } else if (i >= bars - 5) {
          ctx.fillStyle = '#C2A478';
        } else {
          ctx.fillStyle = '#56927A';
        }
        ctx.fillRect(x, 2, segW, canvas.height - 4);
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [engine, state.isPlaying, bars]);

  return (
    <canvas
      ref={canvasRef}
      width={bars * 6}
      height={height}
      aria-label="Real-time audio output level meter"
      className="block"
    />
  );
};
