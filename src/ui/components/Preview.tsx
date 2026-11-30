import { useEffect, useRef } from 'react';
import { engine } from '../../engine/engine';

/** Mirrored camera preview with the detected face box drawn on top. */
export function Preview({ width = 280 }: { width?: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stream = engine.mediaStream;
  useEffect(() => {
    const v = video.current;
    if (v && stream && v.srcObject !== stream) { v.srcObject = stream; v.play().catch(() => {}); }
  }, [stream]);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const b = engine.live.box, el = box.current;
      if (el) {
        if (b && Date.now() - engine.live.frameAt < 700) {
          el.style.display = 'block';
          el.style.left = `${(1 - b[0] - b[2]) * 100}%`; el.style.top = `${b[1] * 100}%`;
          el.style.width = `${b[2] * 100}%`; el.style.height = `${b[3] * 100}%`;
        } else el.style.display = 'none';
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="relative overflow-hidden rounded-md border-2 border-ink bg-ink" style={{ width, aspectRatio: '4 / 3' }}>
      <video ref={video} muted playsInline className="h-full w-full object-cover" style={{ transform: 'scaleX(-1)' }} />
      <div ref={box} className="absolute border-2 border-fluid" style={{ display: 'none' }} />
    </div>
  );
}
