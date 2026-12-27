import { useState } from 'react';
import { timestampToMs } from '../lib/scoring';
export function CatchUp({ items, members, uid, onJump }) {
  const [closed, close] = useState(false);
  if (!items.length || closed) return null;
  return (
    <section className="mb-5 rounded-2xl p-4 bg-[#151520] border border-white/10">
      <div className="flex justify-between gap-2 items-center">
        <h2 className="font-display text-sm">Since your last visit</h2>
        <button type="button" className="text-slate-300 text-xs p-2" onClick={() => close(true)}>
          Dismiss
        </button>
      </div>
      <div className="max-h-48 overflow-auto">
        {items.map(({ label, target, p }) => (
          <button
            key={target}
            type="button"
            onClick={() => onJump(target)}
            className="border-t border-white/10 py-3 text-left text-sm w-full block"
          >
            <span className="float-right text-[#c8ff00]">↗</span>
            <b className="text-[#c8ff00]">{label}</b>
            {p && (
              <span className="block truncate">
                {p.uid === uid
                  ? 'You'
                  : members.find((m) => m.uid === p.uid)?.displayName || p.authorName}{' '}
                · {p.text}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
export function History({ pred, members }) {
  const events = [{ at: pred.createdAt, label: 'Submitted' }];
  for (const e of [...(pred.history || []), pred.lastChange].filter(Boolean)) {
    const result =
      e.status === 'hit'
        ? e.loneWolf
          ? 'Hit · Lone Wolf +1'
          : 'Hit'
        : e.status === 'missed'
          ? 'Missed'
          : 'Pending';
    const actor = members.find((m) => m.uid === e.by)?.displayName || 'Former player';
    events.push({ at: e.at, label: (e.kind === 'edit' ? 'Edited' : result) + ' · ' + actor });
  }
  if (pred.vetoedAt) events.push({ at: pred.vetoedAt, label: 'Vetoed · refunded' });
  return (
    <details className="mt-2 text-xs text-slate-400">
      <summary className="cursor-pointer py-2">Prediction history</summary>
      <ol className="border-l border-[#c8ff00]/40 pl-3 space-y-2">
        {events
          .sort((a, b) => timestampToMs(a.at) - timestampToMs(b.at))
          .map(({ at, label }, i) => (
            <li key={i}>
              <b className="block text-slate-200">{label}</b>
              {at
                ? new Date(timestampToMs(at)).toLocaleString('en-GB', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                : 'Saving…'}
            </li>
          ))}
      </ol>
      {!pred.lastChange && pred.status !== 'pending' && (
        <p className="mt-2">Earlier result time unavailable.</p>
      )}
    </details>
  );
}
export function HitStamp({ tier }) {
  const punt = tier.points === 5;
  return (
    <span className={'hit-burst ' + (punt ? 'punt' : '')}>
      {Array.from({ length: punt ? 18 : 10 }, (_, i) => (
        <i key={i} aria-hidden="true" style={{ '--a': (360 * i) / (punt ? 18 : 10) + 'deg' }} />
      ))}
      <span className="ink-mark">
        {punt ? 'PUNT LANDED' : 'CALLED IT'} · +{tier.points}
      </span>
    </span>
  );
}
