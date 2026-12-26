export const CATEGORIES = [
  { id: 'death', emoji: '💀', label: 'Death', color: '#f43f5e' },
  { id: 'music', emoji: '🎵', label: 'Music', color: '#a855f7' },
  { id: 'film', emoji: '🎬', label: 'Film & TV', color: '#3b82f6' },
  { id: 'drama', emoji: '💔', label: 'Drama', color: '#ec4899' },
  { id: 'couples', emoji: '💍', label: 'Couples', color: '#f472b6' },
  { id: 'awards', emoji: '🏆', label: 'Awards', color: '#eab308' },
  { id: 'sport', emoji: '⚽', label: 'Sport', color: '#22c55e' },
  { id: 'gaming', emoji: '🎮', label: 'Gaming', color: '#10b981' },
  { id: 'internet', emoji: '📱', label: 'Internet', color: '#06b6d4' },
  { id: 'tech', emoji: '🤖', label: 'Tech & AI', color: '#6366f1' },
  { id: 'world', emoji: '🌍', label: 'World', color: '#14b8a6' },
  { id: 'wildcard', emoji: '🔮', label: 'Wildcard', color: '#f97316' },
];

export const MAX_SLIP_CREDITS = 12;

export const CONFIDENCE_TIERS = {
  safe: {
    id: 'safe',
    label: 'Safe',
    points: 1,
    cost: 1,
    badge: '+1 PT',
    description: 'Likely to happen in 2027',
  },
  bold: {
    id: 'bold',
    label: 'Bold',
    points: 3,
    cost: 2,
    badge: '+3 PTS',
    description: 'Spicy take with real upside',
  },
  wildcard: {
    id: 'wildcard',
    label: 'Punt',
    points: 5,
    cost: 3,
    badge: '+5 PTS',
    description: 'Big-swing chaos call',
  },
};

export const BONUS_POINTS = {
  LATE_PENALTY: -1,
  LONE_WOLF: 2,
};

export const REACTION_TYPES = [
  { id: 'fire', emoji: '🔥', label: 'Fire' },
  { id: 'laugh', emoji: '😂', label: 'LOL' },
  { id: 'cap', emoji: '🧢', label: 'Cap' },
  { id: 'nocap', emoji: '🚫🧢', label: 'No Cap' },
];

export const LOCK_DATE_2027 = new Date('2027-01-01T00:00:00Z');

export function get2027Countdown(now = new Date()) {
  const diffMs = LOCK_DATE_2027.getTime() - now.getTime();
  if (diffMs <= 0) {
    return { locked: true, days: 0, hours: 0, minutes: 0 };
  }
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return { locked: false, days, hours, minutes };
}

export const RECEIPT_THEMES = [
  {
    id: 'thermal',
    name: 'Classic Thermal',
    tagline: 'Crisp bodega receipt',
    accent: '#ff3b6b',
  },
  {
    id: 'wrapped',
    name: 'Wrapped Acid',
    tagline: 'Lime & electric ink',
    accent: '#c8ff00',
  },
  {
    id: 'holo',
    name: 'Holo Chrome',
    tagline: 'Iridescent foil slip',
    accent: '#38bdf8',
  },
  {
    id: 'noir',
    name: 'Midnight Club',
    tagline: 'Velvet dark ticket',
    accent: '#f472b6',
  },
];

export function getCategoryById(id) {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}

export function getVetoThreshold(memberCount = 1) {
  const otherMembers = Math.max(0, memberCount - 1);
  if (otherMembers === 0) return Infinity;
  return Math.floor(otherMembers / 2) + 1;
}

export function isPredictionVetoed(prediction, memberCount = 1) {
  const votes = Array.isArray(prediction?.vetoUids) ? prediction.vetoUids.length : 0;
  return votes >= getVetoThreshold(memberCount);
}

export function getUsedCredits(predictions, uid, memberCount = 1) {
  return predictions
    .filter((p) => p.uid === uid && !isPredictionVetoed(p, memberCount))
    .reduce((sum, p) => {
      const tier = CONFIDENCE_TIERS[p.tier] || CONFIDENCE_TIERS.safe;
      return sum + (tier.cost || 1);
    }, 0);
}

export function getPredictionPoints(prediction, memberCount = 1) {
  if (isPredictionVetoed(prediction, memberCount)) return 0;
  if (prediction.status !== 'hit') return 0;
  const tier = CONFIDENCE_TIERS[prediction.tier] || CONFIDENCE_TIERS.safe;
  const loneWolfBonus = prediction.loneWolf ? BONUS_POINTS.LONE_WOLF : 0;
  return tier.points + loneWolfBonus;
}

export function getPotentialPoints(prediction, memberCount = 1) {
  if (isPredictionVetoed(prediction, memberCount)) return 0;
  const tier = CONFIDENCE_TIERS[prediction.tier] || CONFIDENCE_TIERS.safe;
  return tier.points;
}

export function calculateMemberScore(member, predictions, memberCount = 1) {
  const mine = predictions.filter((p) => p.uid === member.uid);
  const activeMine = mine.filter((p) => !isPredictionVetoed(p, memberCount));
  const hitPoints = activeMine.reduce((sum, p) => sum + getPredictionPoints(p, memberCount), 0);
  const latePenalty = activeMine.length > 0 && !member.lockedInEarly ? BONUS_POINTS.LATE_PENALTY : 0;
  const hits = activeMine.filter((p) => p.status === 'hit').length;
  const missed = activeMine.filter((p) => p.status === 'missed').length;
  const pending = activeMine.filter((p) => p.status === 'pending').length;
  const vetoed = mine.length - activeMine.length;
  const potential = activeMine.reduce((sum, p) => sum + getPotentialPoints(p, memberCount), 0);

  return {
    total: hitPoints + latePenalty,
    hitPoints,
    latePenalty,
    hits,
    missed,
    pending,
    vetoed,
    count: activeMine.length,
    potential: potential + latePenalty,
  };
}

export function isBefore2027Lock() {
  return new Date() < new Date('2027-01-01T00:00:00Z');
}

export function generateLeagueCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function generateRecoveryCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rand = (len) => {
    let out = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(len);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < len; i += 1) {
        out += chars[bytes[i] % chars.length];
      }
      return out;
    }
    for (let i = 0; i < len; i += 1) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  };
  return `POP-${rand(4)}-${rand(4)}`;
}
