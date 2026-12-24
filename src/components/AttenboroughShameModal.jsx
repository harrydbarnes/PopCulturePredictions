import React, { useEffect, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';

const SHAME_STEPS = [
  {
    badge: 'RULE VIOLATION 1 OF 5',
    emoji: '🤨',
    title: 'Seriously? Sir David Attenborough?',
    body: 'Out of all 8 billion people on planet Earth, you sat down and typed a national treasure into the death pool. Truly bottom-of-the-barrel behaviour.',
    cta: 'I made a mistake...',
  },
  {
    badge: 'RULE VIOLATION 2 OF 5',
    emoji: '📉',
    title: 'Zero imagination. Zero class.',
    body: 'Did you think that was a "bold" call? Even a goldfish with a keyboard could come up with something more original — and with a functioning conscience.',
    cta: 'Okay, I hear you',
  },
  {
    badge: 'RULE VIOLATION 3 OF 5',
    emoji: '🌍',
    title: 'He narrated your entire childhood.',
    body: 'The man spent 70 years whispering gently about snow leopards and coral reefs so you could grow up and try to farm pop-culture points off him. Disgraceful.',
    cta: 'I am ashamed',
  },
  {
    badge: 'RULE VIOLATION 4 OF 5',
    emoji: '⚖️',
    title: 'The Council of 2027 has ruled.',
    body: 'Not only is this prediction permanently banned, your league-mates are silently judging you from afar. Consider picking literally anything else.',
    cta: 'I will do better',
  },
  {
    badge: 'FINAL WARNING · 5 OF 5',
    emoji: '🕊️',
    title: 'Long live Sir David.',
    body: 'Your shameful draft has been incinerated. Go think about what you did, and come back with an actual prediction.',
    cta: 'I apologize & promise not to try again',
  },
];

export function isAttenboroughDeathPick(text, categoryId) {
  const normalized = (text || '').toLowerCase();
  if (!/attenborough|attenboro|attenbrough/.test(normalized)) {
    return false;
  }
  if (categoryId === 'death') {
    return true;
  }
  return /\b(die|dies|died|dying|dead|death|pass\s+away|passes\s+away|passed\s+away|passing|rip|r\.i\.p|funeral|obituary|croak|perish)\b/.test(
    normalized
  );
}

export default function AttenboroughShameModal({ stepIndex, onNext }) {
  const dialogRef = useRef(null);
  const isOpen = stepIndex >= 0 && stepIndex < SHAME_STEPS.length;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const preventEscape = (e) => {
      e.preventDefault();
    };
    dialog.addEventListener('cancel', preventEscape);

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }

    return () => {
      dialog.removeEventListener('cancel', preventEscape);
    };
  }, [isOpen]);

  if (!isOpen) {
    return <dialog ref={dialogRef} className="modern-dialog" />;
  }

  const step = SHAME_STEPS[stepIndex];

  return (
    <dialog
      ref={dialogRef}
      className="modern-dialog"
      aria-labelledby="attenborough-shame-title"
      aria-describedby="attenborough-shame-body"
    >
      <div className="p-6 text-center space-y-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 font-mono-receipt text-[11px] font-bold uppercase tracking-widest">
          <ShieldAlert size={13} />
          {step.badge}
        </div>

        <div className="text-5xl leading-none select-none" aria-hidden="true">
          {step.emoji}
        </div>

        <h2
          id="attenborough-shame-title"
          className="font-display text-2xl font-extrabold text-white tracking-tight"
        >
          {step.title}
        </h2>

        <p
          id="attenborough-shame-body"
          className="text-sm text-slate-300 leading-relaxed max-w-sm mx-auto"
        >
          {step.body}
        </p>

        {/* Progress dots */}
        <div className="flex items-center justify-center gap-1.5 pt-1" aria-hidden="true">
          {SHAME_STEPS.map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-6 bg-rose-500'
                  : idx < stepIndex
                  ? 'w-2 bg-rose-500/50'
                  : 'w-2 bg-white/15'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={onNext}
          className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-display font-extrabold text-sm tracking-wide transition-colors"
        >
          {step.cta}
        </button>
      </div>
    </dialog>
  );
}
