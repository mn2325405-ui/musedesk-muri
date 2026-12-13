import React, { useEffect, useState } from 'react';
import type { SnipCapturePayload, SnipRect } from '../types';

export const SnipOverlay: React.FC = () => {
  const [capture, setCapture] = useState<SnipCapturePayload | null>(null);
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null);
  const [currPt, setCurrPt] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    void window.museDesk.getSnipCapture().then((data) => {
      if (!data) {
        window.museDesk.cancelSnip();
        return;
      }
      setCapture(data);
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        window.museDesk.cancelSnip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!capture) return null;

  const rect: SnipRect | null =
    startPt && currPt
      ? {
          x: Math.min(startPt.x, currPt.x),
          y: Math.min(startPt.y, currPt.y),
          width: Math.abs(currPt.x - startPt.x),
          height: Math.abs(currPt.y - startPt.y),
        }
      : null;

  return (
    <div
      className="fixed inset-0 select-none overflow-hidden cursor-crosshair"
      onContextMenu={(e) => {
        e.preventDefault();
        window.museDesk.cancelSnip();
      }}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        const pt = { x: e.clientX, y: e.clientY };
        setStartPt(pt);
        setCurrPt(pt);
      }}
      onMouseMove={(e) => {
        if (!startPt) return;
        setCurrPt({ x: e.clientX, y: e.clientY });
      }}
      onMouseUp={() => {
        if (!startPt || !currPt) {
          setStartPt(null);
          setCurrPt(null);
          return;
        }
        const finalRect: SnipRect = {
          x: Math.min(startPt.x, currPt.x),
          y: Math.min(startPt.y, currPt.y),
          width: Math.abs(currPt.x - startPt.x),
          height: Math.abs(currPt.y - startPt.y),
        };
        setStartPt(null);
        setCurrPt(null);
        if (finalRect.width < 8 || finalRect.height < 8) {
          window.museDesk.cancelSnip();
          return;
        }
        void window.museDesk.submitSnipRect(finalRect);
      }}
    >
      <img
        src={capture.imageDataUrl}
        alt="Screen Capture"
        draggable={false}
        className="w-full h-full object-fill pointer-events-none"
      />

      {!rect && <div className="fixed inset-0 bg-black/35 pointer-events-none" />}

      {rect && (
        <div
          className="fixed border-2 border-[#2E5242] pointer-events-none"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.42)',
          }}
        >
          <div className="absolute -top-6 left-0 px-2 py-0.5 rounded-full bg-[#1C1B18]/85 text-[#FAF7F0] text-[10.5px] font-medium tabular-nums whitespace-nowrap">
            {Math.round(rect.width)} × {Math.round(rect.height)} px
          </div>
        </div>
      )}

      <div className="fixed top-4 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-[#1C1B18]/85 text-[#FAF7F0] text-[12px] pointer-events-none shadow-lg">
        Arraste pra selecionar a região da tela e colar no MuseDesk (Esc ou botão direito cancela)
      </div>
    </div>
  );
};
