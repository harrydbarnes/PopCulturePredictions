import { useState } from 'react';
import { timestampToMs } from '../lib/scoring';
import { unreadItems } from '../lib/activity';
export function LeagueActivity({ counts, members, onView, onDismiss }) {
  const [expanded, setExpanded] = useState(false);
  const groups = [...counts];
  return (
    <section className="rounded-2xl px-4 pb-2 bg-[#151520] border border-white/10 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-[#c8ff00]">League activity</h2>
        <button type="button" className="min-h-11 text-xs text-slate-300" onClick={onDismiss}>Dismiss</button>
      </div>
      {groups.slice(0, expanded ? groups.length : 2).map(([id, count]) => (
        <p key={id} className="break-words">
          {members.find(m => m.uid === id)?.displayName || 'A player'} added {count} {count === 1 ? 'prediction' : 'predictions'}.
        </p>
      ))}
      <div className="flex flex-wrap justify-between gap-x-3">
        <button type="button" className="min-h-11 font-bold text-[#c8ff00]" onClick={onView}>View league →</button>
        {groups.length > 2 && <button type="button" aria-expanded={expanded} className="min-h-11 text-slate-300" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show fewer' : 'Show ' + (groups.length - 2) + ' more'}
        </button>}
      </div>
    </section>
  );
}

export function CatchUp({ items: allItems, members, uid, onJump, hideOtherPicks }) {
  const [dismissed, dismiss] = useState(() => new Set());
  const items = unreadItems(allItems, dismissed);
  const [expanded, expand] = useState(false);
  if (!items.length) return null;
  return (
    <section className="mb-5 rounded-2xl p-4 bg-[#151520] border border-white/10">
      <div className="flex justify-between gap-2 items-center">
        <h2 className="font-display text-sm">Since your last visit</h2>
        <button type="button" className="text-slate-300 text-xs p-2" onClick={() => { dismiss(new Set(allItems)); expand(false); }}>
          Dismiss
        </button>
      </div>
      <div className="break-words">
        {(expanded ? items : items.slice(0, 3)).map(({ label, target, p }) => (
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
                {(!hideOtherPicks || p.uid === uid) && <>· {p.text}</>}
              </span>
            )}
          </button>
        ))}
      </div>
      {items.length > 3 && (
        <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}
          className="w-full border-t border-white/10 py-3 text-sm text-[#c8ff00]">
          {expanded ? 'Show fewer' : 'Show ' + (items.length - 3) + ' more'}
        </button>
      )}
    </section>
  );
}
export function History({ pred, members }) {
  if (pred.status === 'pending' && !pred.history?.length && !pred.lastChange && !pred.vetoedAt) return null;
  const eventTime = (at) => at == null ? Infinity : timestampToMs(at);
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
    const actor = members.find((m) => m.uid === e.by)?.displayName;
    events.push({ at: e.at, label: (e.kind === 'edit' ? 'Edited' : result) + (actor ? ' · ' + actor : '') });
  }
  if (pred.vetoedAt) events.push({ at: pred.vetoedAt, label: 'Vetoed · refunded' });
  return (
    <details className="mt-2 text-xs text-slate-400">
      <summary className="cursor-pointer py-2">Prediction history</summary>
      <ol className="border-l border-[#c8ff00]/40 pl-3 space-y-2">
        {events
          .sort((a, b) => eventTime(a.at) - eventTime(b.at))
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
