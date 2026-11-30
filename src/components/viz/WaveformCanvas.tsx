import React, { useEffect, useRef } from 'react';

interface Props {
  peaks: number[];
  progress: number; // 0..1
  color?: string;
  height?: number;
  loopRangeNorm?: [number, number] | null;
  markersNorm?: number[];
  onSeekRatio?: (ratio: number) => void;
}

export const WaveformCanvas: React.FC<Props> = ({
  peaks,
  progress,
  color = '#C2A478',
  height = 56,
  loopRangeNorm = null,
  markersNorm = [],
  onSeekRatio,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 600;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Loop highlight window
    if (loopRangeNorm) {
      const [ls, le] = loopRangeNorm;
      ctx.fillStyle = 'rgba(194, 164, 120, 0.10)';
      ctx.fillRect(ls * width, 0, (le - ls) * width, height);
    }

    // Center axis hairline
    ctx.strokeStyle = '#30353B';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    // Phrase anchor ticks
    for (const m of markersNorm) {
      const mx = m * width;
      ctx.strokeStyle = 'rgba(150, 157, 165, 0.25)';
      ctx.beginPath();
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx, height);
      ctx.stroke();
    }

    // Real computed waveform bars
    const count = peaks.length;
    if (count > 0) {
      const step = width / count;
      const barW = Math.max(1.5, step * 0.62);
      const midY = height / 2;

      for (let i = 0; i < count; i++) {
        const amp = Math.max(0.05, peaks[i]) * (height * 0.44);
        const x = i * step;
        const barRatio = i / count;
        ctx.fillStyle = barRatio <= progress ? color : '#3D434B';
        ctx.fillRect(x, midY - amp, barW, amp * 2);
      }
    }

    // Playhead line
    const px = Math.max(0, Math.min(width - 1, progress * width));
    ctx.strokeStyle = '#F0EFEB';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();
  }, [peaks, progress, color, height, loopRangeNorm, markersNorm]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSeekRatio || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeekRatio(ratio);
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ height: `${height}px` }}
      onClick={handleClick}
      className={`w-full block ${onSeekRatio ? 'cursor-pointer' : ''}`}
    />
  );
};
