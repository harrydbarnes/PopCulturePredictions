import { useId, useRef, useState } from 'react';

function feedSound() {
  try {
    const ctx = new AudioContext();
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.55), ctx.sampleRate);
    const samples = buf.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / ctx.sampleRate;
      samples[i] = 0.043 * (Math.random() - 0.5) * Math.exp(-130 * (t % 0.035));
    }
    const motor = ctx.createBufferSource();
    motor.buffer = buf;
    motor.connect(ctx.destination);
    motor.onended = () => ctx.close();
    motor.start();
  } catch {
    /* Audio is optional. */
  }
}

export default function Printer({ children, empty, onTear }) {
  const [sound, toggle] = useState(false);
  const [torn, setTorn] = useState(false);
  const soundId = useId();
  const paper = useRef(null);
  const start = useRef(null);
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tear() {
    if (torn || empty) return;
    setTorn(true);
    onTear();
    if (!reduced()) {
      paper.current.animate?.(
        [{ transform: 'none' }, { transform: 'translateX(7%) rotate(3deg)' }, { transform: 'none' }],
        { duration: 340 },
      );
      navigator.vibrate?.(18);
    }
  }
  function print() {
    setTorn(false);
    if (sound) feedSound();
    if (!reduced()) {
      paper.current.animate?.(
        [
          { clipPath: 'inset(0 0 100%)', transform: 'translateY(-24px)' },
          { clipPath: 'inset(0)', transform: 'none' },
        ],
        { duration: 680, easing: 'steps(23)' },
      );
      navigator.vibrate?.([12, 35, 12]);
    }
  }
  return (
    <div className="w-full max-w-[390px]">
      {!empty && (
        <details className="text-center text-sm mb-2"><summary className="cursor-pointer">More</summary><div className="flex flex-wrap items-center justify-center gap-3 text-xs mb-3">
          <button type="button" className="bg-white/10 py-3 px-4 rounded-full font-bold" onClick={print}>
            Replay printing
          </button>
          <label htmlFor={soundId} className="inline-flex min-h-[44px] items-center gap-1.5 px-1 cursor-pointer">
            <input id={soundId} type="checkbox" checked={sound} onChange={(e) => toggle(e.target.checked)} />
            <span>Sound</span>
          </label>
          <button type="button" className="py-3 underline" onClick={() => window.print()}>
            Print / PDF
          </button>
        </div></details>
      )}
      {!empty && (
        <button
          type="button"
          className="block w-full text-center text-xs text-slate-300 pb-2"
          onClick={tear}
          disabled={torn}
        >
          {torn ? 'Detached ✓ · Ready to share' : 'Swipe sideways or tap to tear off'}
        </button>
      )}
      {!empty && !torn && <div className="border-4 rounded-full border-[#353545] bg-black h-4" />}
      <div
        className={'receipt-sheet ' + (!reduced() ? 'feed-in' : '')}
        ref={paper}
        style={{ touchAction: 'pan-y pinch-zoom' }}
        onTouchStart={(e) => {
          start.current = e.touches[0];
        }}
        onTouchEnd={(e) => {
          const s = start.current,
            t = e.changedTouches[0];
          if (s && Math.abs(t.clientX - s.clientX) > Math.max(65, Math.abs(t.clientY - s.clientY) * 2))
            tear();
        }}
      >
        {children}
      </div>
    </div>
  );
}
