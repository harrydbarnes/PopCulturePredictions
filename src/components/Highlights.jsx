import { highlights } from '../lib/highlights';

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
