import {
  calculateMemberScore,
  getPredictionPoints,
  isPredictionVetoed,
  CONFIDENCE_TIERS,
} from './scoring.js';

export function highlights(members, picks, penalty) {
  const rows = members
    .map((m) => {
      const mine = picks.filter((p) => p.uid === m.uid && !isPredictionVetoed(p, members.length));
      const hits = mine
        .filter((p) => p.status === 'hit')
        .sort((a, b) => getPredictionPoints(b, members.length) - getPredictionPoints(a, members.length));
      const missed = mine
        .filter((p) => p.status === 'missed')
        .sort((a, b) => (CONFIDENCE_TIERS[b.tier]?.cost || 1) - (CONFIDENCE_TIERS[a.tier]?.cost || 1));
      const score = calculateMemberScore(m, picks, members.length, penalty);
      return {
        ...m,
        ...score,
        best: hits[0]?.text,
        worst: missed[0]?.text,
        punt: hits.find((p) => p.tier === 'wildcard')?.text,
        punts: mine.filter((p) => p.tier === 'wildcard').length,
        wolves: hits.filter((p) => p.loneWolf).length,
        unearned: score.potential - score.total,
      };
    })
    .sort((a, b) => b.total - a.total || b.hits - a.hits);
  const awards = [
    ['The Oracle', 'hits', 'hits'],
    ['The Gambler', 'punts', 'punts'],
    ['Captain Obvious', 'vetoed', 'vetoes'],
    ['The Lone Wolf', 'wolves', 'unique hits'],
    ['All Talk', 'unearned', 'points pending'],
  ].flatMap(([title, key, label]) => {
    if(key==='unearned'&&!rows.some(m=>m.hits||m.missed))return []
    const value = Math.max(0, ...rows.map((m) => m[key]));
    return value ? [{ title, label, value, winners: rows.filter((m) => m[key] === value) }] : [];
  });
  return { rows, awards };
}
