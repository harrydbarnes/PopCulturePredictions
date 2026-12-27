import { useState } from 'react';
import ModernDialog from './ModernDialog';

const notice = 'popculture_2027_seen_self_score_notice';
export function StatusFilter({ value, onChange }) {
  return (
    <select
      aria-label="Filter by result"
      className="my-3 max-w-full rounded-xl bg-[#222230] p-2 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {Object.entries({
        all: 'All outcomes',
        pending: 'Pending',
        hit: 'Hits',
        missed: 'Missed',
        vetoed: 'Vetoed',
      }).map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </select>
  );
}
export function Outcomes({ pred, update, isHost = false }) {
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  async function apply(patch) {
    setConfirm(null);
    setBusy(true);
    try {
      await update(pred.id, patch);
    } finally {
      setBusy(false);
    }
  }
  function choose(id) {
    const patch = id === 'wolf' ? { loneWolf: !pred.loneWolf } : { status: id, loneWolf: false };
    let showHonour = !isHost;
    if (!isHost) {
      try { showHonour = !localStorage.getItem(notice); }
      catch { /* Restricted storage. Keep the prompt available. */ }
    }
    if (patch.loneWolf || showHonour) setConfirm(patch);
    else apply(patch);
  }
  return (
    <div className="flex flex-wrap gap-1 mt-2">
      {Object.entries({
        pending: 'Pending',
        hit: 'Hit',
        missed: 'Missed',
        ...(pred.status === 'hit' ? { wolf: 'Lone Wolf +1' } : {}),
      }).map(([id, label]) => (
        <button
          type="button"
          key={id}
          disabled={busy || pred.status === id}
          aria-pressed={id === 'wolf' ? !!pred.loneWolf : pred.status === id}
          className="px-2 py-2 rounded-lg bg-white/5 text-xs font-bold aria-pressed:bg-[#c8ff00] aria-pressed:text-black"
          onClick={() => choose(id)}
        >
          {label}
        </button>
      ))}
      {confirm && (
        <ModernDialog
          open
          onClose={() => setConfirm(null)}
          title={confirm.loneWolf ? 'Completely unique hit?' : 'Honour system'}
        >
          <p className="text-sm">
            {confirm.loneWolf
              ? 'Only claim +1 if nobody else called the same outcome. Extra details or different wording don’t count.'
              : 'Mark results honestly. Scores update for everyone and your host can settle disputes.'}
          </p>
          <div className="flex justify-between mt-4">
            <button type="button" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="bg-[#c8ff00] text-black font-bold rounded-xl p-3"
              onClick={() => {
                if (!confirm.loneWolf) {
                  try { localStorage.setItem(notice, '1'); }
                  catch { /* Scoring still works without storage. */ }
                }
                apply(confirm);
              }}
            >
              {confirm.loneWolf ? 'Claim +1' : 'Confirm result'}
            </button>
          </div>
        </ModernDialog>
      )}
    </div>
  );
}
