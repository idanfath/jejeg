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
      const b = engine.live.box, el = box.current, v = video.current;
      if (el && v) {
        const vw = v.videoWidth, vh = v.videoHeight, cw = v.clientWidth, ch = v.clientHeight;
        if (b && vw && cw && Date.now() - engine.live.frameAt < 700) {
          // The box is normalised to the camera frame, but object-cover crops that frame to the 4:3 container.
          // Phones (iOS especially) hand over a portrait stream, so map through the crop instead of using %.
          const s = Math.max(cw / vw, ch / vh), dw = vw * s, dh = vh * s;
          const ox = (cw - dw) / 2, oy = (ch - dh) / 2;
          el.style.display = 'block';
          el.style.left = `${ox + (1 - b[0] - b[2]) * dw}px`; el.style.top = `${oy + b[1] * dh}px`;
          el.style.width = `${b[2] * dw}px`; el.style.height = `${b[3] * dh}px`;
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
