import { useEffect, useState, useRef } from 'react';
import { highlights } from '../lib/highlights';
import { isPredictionVetoed } from '../lib/scoring';

export function Awards({ members, predictions, penalty }) {
  const { awards } = highlights(members, predictions, penalty);
  return awards.length ? (
    <details className="mt-4 border-t border-white/10 pt-4 text-sm">
      <summary className="cursor-pointer font-display text-[#c8ff00]">League awards</summary>
      {awards.map((a) => (
        <p key={a.title} className="mt-3">
          <b>{a.title}</b> · {a.value} {a.label}
          <br />
          <span className="text-slate-300">{a.winners.map((m) => m.displayName).join(', ')}</span>
        </p>
      ))}
    </details>
  ) : null;
}

export function Review({ members, predictions, penalty, uid }) {
  const { rows, awards } = highlights(members, predictions, penalty);
  const m = rows.find((x) => x.uid === uid);
  if (!m) return null;
  const rank = rows.findIndex((x) => x.total === m.total && x.hits === m.hits) + 1;
  const titles = awards.filter((a) => a.winners.includes(m)).map((a) => a.title);
  return (
    <div className="border-y border-dashed border-current py-3 my-3 text-sm break-words">
      <b>
        2027 /{' '}
        {rows.some((row) => row.pending) || Date.now() < Date.UTC(2028, 0, 1)
          ? 'YEAR SO FAR'
          : 'FINAL RESULTS'}
      </b>
      <p>
        #{rank} of {rows.length} · {m.total} pts
      </p>
      <p>
        {m.hits} hits · {m.missed} misses · {m.pending} pending
      </p>
      <p>
        Accuracy ·{' '}
        {m.hits + m.missed ? Math.round((100 * m.hits) / (m.hits + m.missed)) + '%' : 'Awaiting results'}
      </p>
      {Object.entries({
        'Best call': m.best,
        'Costliest miss': m.worst,
        'Top punt': m.punt,
        Awards: titles.join(', '),
      }).map(([label, value]) =>
        value ? (
          <p className="mt-2" key={label}>
            <b>{label}</b>
            <br />
            {value}
          </p>
        ) : null,
      )}
    </div>
  );
}

export function CatchUp({ members, predictions, penalty, uid, leagueId }) {
  const [items, setItems] = useState([]);
  const visited = useRef(false);
  useEffect(() => {
    if (!members.some((m) => m.uid === uid)) return;
    const key = 'pc27:visit:' + leagueId + ':' + uid;
    const timer = setTimeout(() => {
      try {
        const { rows } = highlights(members, predictions, penalty);
        const me = rows.find((m) => m.uid === uid);
        const snapshot = {
          ahead: rows.filter((m) => m.total > me.total).map((m) => m.uid),
          hits: me.hits,
          wolves: me.wolves,
          missed: me.missed,
          vetoed: me.vetoed,
          votes: predictions
            .filter((p) => p.uid === uid && !isPredictionVetoed(p, members.length))
            .reduce((n, p) => n + (p.vetoUids?.length || 0), 0),
          count: predictions.length,
        };
        const old = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify(snapshot));
        if (visited.current) return;
        visited.current = true;
        if (!old) return;
        const changes = rows
          .filter((m) => snapshot.ahead.includes(m.uid) && !old.ahead.includes(m.uid))
          .map((m) => m.displayName + ' overtook you by ' + (m.total - me.total) + ' pts.');
        for (const [k, label] of Object.entries({
          hits: 'new hits',
          missed: 'new misses',
          wolves: 'Lone Wolf bonuses',
          vetoed: 'vetoes with credits refunded',
          votes: 'additional Too Obvious votes',
          count: 'more league picks',
        })) {
          const diff = snapshot[k] - old[k];
          if (diff > 0) changes.push(label + ' · +' + diff);
        }
        if (Date.now() >= Date.UTC(2027, 11, 1) && me.pending)
          changes.push(me.pending + ' picks still need a verdict.');
        if (changes.length) setItems(changes);
      } catch {
        /* Storage is optional. */
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [leagueId, uid, members, predictions, penalty]);
  if (!items.length) return null;
  return (
    <details open className="rounded-xl bg-white/5 p-4 mb-4 text-sm">
      <summary className="font-bold cursor-pointer">Since your last visit</summary>
      {items.map((s, i) => (
        <p className="mt-1 text-slate-300" key={i}>
          {s}
        </p>
      ))}
    </details>
  );
}
