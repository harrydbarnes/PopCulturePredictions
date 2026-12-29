import { highlights } from './highlights.js';
import { isPredictionVetoed } from './scoring.js';

// Never persist private prediction text, invite codes or display names in the visit cache.
export function snapshot(members, picks, penalty) {
  const { rows } = highlights(members, picks, penalty);
  const ranks = {};
  let rank = 1;
  rows.forEach((m, i) => {
    if (i && (m.total !== rows[i - 1].total || m.hits !== rows[i - 1].hits)) rank = i + 1;
    ranks[m.uid] = rank;
  });
  const calls = Object.fromEntries(
    picks.map((p) => [
      p.id,
      {
        result: isPredictionVetoed(p, members.length) ? 'vetoed' : p.status,
        wolf: !!p.loneWolf,
        votes: p.vetoUids?.length || 0,
      },
    ]),
  );
  return { ranks, calls };
}

export function changes(old, now, picks, uid) {
  if (!old?.calls || !old.ranks) return [];
  const items = [];
  const movement = old.ranks[uid] - now.ranks[uid];
  if (movement)
    items.push({
      label: (movement > 0 ? 'Up ' : 'Down ') + Math.abs(movement) + ' to #' + now.ranks[uid],
      target: 'standings',
    });
  const labels = {
    hit: 'Hit',
    missed: 'Missed',
    pending: 'Back to pending',
    vetoed: 'Vetoed · credits refunded',
  };
  for (const p of picks) {
    const before = old.calls[p.id],
      after = now.calls[p.id];
    let label;
    if (!before) label = after.result === 'pending' ? 'New pick' : labels[after.result];
    else if (before.result !== after.result) label = labels[after.result];
    else if (after.wolf !== before.wolf) label = after.wolf ? 'Lone Wolf +1' : 'Bonus removed';
    else if (p.uid === uid && before.votes < after.votes) label = 'New veto vote';
    if (label) items.push({ label, target: 'call-' + p.id, p });
  }
  if (Date.now() >= Date.UTC(2027, 11, 1)) {
    const pending = picks.find((p) => p.uid === uid && now.calls[p.id].result === 'pending');
    if (pending && !items.some((i) => i.p === pending))
      items.push({ target: 'call-' + pending.id, label: 'Still needs a verdict', p: pending });
  }
  return items;
}

// Keep the latest event separate so Firestore can stamp its time on the server.
export function recordChange(before, patch, by, at) {
  const history = before.history || [];
  return {
    ...patch,
    history: before.lastChange ? [...history, before.lastChange] : history,
    lastChange: {
      by,
      at,
      kind: patch.text !== undefined ? 'edit' : 'result',
      status: patch.status ?? before.status,
      loneWolf: patch.loneWolf ?? before.loneWolf,
    },
  };
}

export function mergeChanges(existing = [], incoming = []) {
  const byTarget = new Map(existing.map((item) => [item.target, item]));
  let changed = false;
  for (const item of incoming) {
    const prev = byTarget.get(item.target);
    if (!prev || prev.label !== item.label) {
      byTarget.set(item.target, item);
      changed = true;
    }
  }
  return { items: [...byTarget.values()], changed };
}

// Rank movement spans the whole visit, even when pick updates arrive in batches.
export function resumeItems(last, old, now, picks, uid) {
  const incoming = changes({ calls: old?.calls || now.calls, ranks: last.ranks }, now, picks, uid);
  const existing = incoming.some(item => item.target === 'standings')
    ? last.items
    : last.items.filter(item => item.target !== 'standings');
  return mergeChanges(existing, incoming).items;
}

// mergeChanges preserves the object for an unchanged event. A new verdict on
// the same pick gets a new object, so it remains visible after dismissal.
export function unreadItems(items, dismissed) {
  return items.filter(item => !dismissed.has(item));
}

// Keep other players' prediction text out of the pre-season recap.
export function preLockActivity(items, uid) {
  const counts = new Map();
  const alerts = [];
  const additions = [];
  for (const item of items) {
    if (!item.p) continue;
    if (item.label === 'New pick') {
      if (item.p.uid === uid) continue;
      additions.push(item);
      counts.set(item.p.uid, (counts.get(item.p.uid) || 0) + 1);
    } else if (item.label === 'New veto vote' || item.label === 'Vetoed · credits refunded') {
      alerts.push(item);
    }
  }
  return { counts, alerts, additions };
}
