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
  LONE_WOLF: 1,
};

export const REACTION_TYPES = [
  { id: 'fire', emoji: '🔥', label: 'Fire' },
  { id: 'laugh', emoji: '😂', label: 'LOL' },
  { id: 'cap', emoji: '🧢', label: 'Cap' },
  { id: 'nocap', emoji: '🚫🧢', label: 'No Cap' },
];

const LOCK_DATE_2027 = new Date('2027-01-01T00:00:00Z');
// Temporary catch-up window through the end of 1 Jan 2027 UTC (closes 2 Jan 2027 00:00 UTC)
const CATCHUP_WINDOW_END_2027 = new Date('2027-01-02T00:00:00Z');
export const CATCHUP_MIN_PICKS = 4;
// Veto voting stays open through the first five days of 2027 (closes 6 Jan 2027 00:00 UTC)
const VETO_WINDOW_END_2027 = new Date('2027-01-06T00:00:00Z');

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

export function isVetoWindowOpen(prediction = null, now = new Date()) {
  if (now >= VETO_WINDOW_END_2027) return false;
  if (prediction && prediction.vetoedAt) return false;
  return true;
}

export const VETO_GRACE_MS = 5 * 24 * 60 * 60 * 1000; // 5 days

export const RECEIPT_THEMES = [
  {
    id: 'thermal',
    name: 'Classic Thermal',
    tagline: 'Corner shop slip',
    accent: '#ff3b6b',
  },
  {
    id: 'wrapped',
    name: 'Acid Lime',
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

export function formatPts(n) {
  return `${n} ${Math.abs(n) === 1 ? 'PT' : 'PTS'}`;
}

export function formatShortPts(n) {
  return `${n}${Math.abs(n) === 1 ? 'pt' : 'pts'}`;
}

export function formatPossessive(name) {
  const clean = (name || 'Player').trim();
  if (clean.toLowerCase() === 'you') return 'Your';
  return clean.endsWith('s') || clean.endsWith('S') ? `${clean}'` : `${clean}'s`;
}

export function timestampToMs(val) {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getLeagueLatePenalty(league) {
  if (typeof league?.latePenaltyOverride === 'number' && Number.isFinite(league.latePenaltyOverride)) {
    return Math.min(0, Math.max(-20, Math.trunc(league.latePenaltyOverride)));
  }
  return BONUS_POINTS.LATE_PENALTY;
}

export function getCategoryById(id) {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}

export function getVetoThreshold(memberCount = 1) {
  const otherMembers = Math.max(0, memberCount - 1);
  if (otherMembers === 0) return Infinity;
  return Math.floor(otherMembers / 2) + 1;
}

export function isPredictionVetoed(prediction, memberCount = 1) {
  // Keep vetoed picks sticky once vetoedAt is stamped so new players joining cannot silently resurrect them
  if (prediction?.vetoedAt) return true;
  const votes = Array.isArray(prediction?.vetoUids) ? prediction.vetoUids.length : 0;
  return votes >= getVetoThreshold(memberCount);
}

export function getVetoGraceInfo(predictions, uid, memberCount = 1, nowMs = Date.now()) {
  // Debit the oldest live refund first. Pre-lock spending also consumes refunds.
  const events = []
  for (const p of predictions.filter(p=>p.uid===uid)) {
    const cost = CONFIDENCE_TIERS[p.tier]?.cost || 1
    events.push({at:timestampToMs(p.createdAt), cost})
    if (isPredictionVetoed(p,memberCount) && p.vetoedAt)
      events.push({at:timestampToMs(p.vetoedAt), refund:cost,id:p.id})
  }
  let queue=[]
  for(const e of events.sort((a,b)=>a.at-b.at || (b.refund||0)-(a.refund||0))){
    if(e.at>nowMs) continue
    queue=queue.filter(q=>q.end>e.at && q.left)
    if(e.refund) queue.push({end:e.at+VETO_GRACE_MS,left:e.refund,id:e.id,total:e.refund})
    else for(const q of queue){
      const spend=Math.min(e.cost,q.left)
      q.left-=spend
      e.cost-=spend
    }
  }
  queue=queue.filter(q=>q.left && q.end>nowMs)
  const allowanceCredits=Math.max(0,Math.min(MAX_SLIP_CREDITS-getUsedCredits(predictions,uid,memberCount),queue.reduce((n,q)=>n+q.left,0)))
  const endsAtMs=queue[0]?.end||0
  const remainingMs=Math.max(0,endsAtMs-nowMs)
  return {refunds:queue.flatMap(q=>Array.from({length:q.left},(_,i)=>({id:q.id,slot:q.total-q.left+i}))),active:allowanceCredits>0,allowanceCredits,endsAtMs,days:Math.floor(remainingMs/86400000),hours:Math.floor(remainingMs/3600000)%24}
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
  if (prediction.status === 'missed') return 0;
  if (prediction.status === 'hit') return getPredictionPoints(prediction, memberCount);
  const tier = CONFIDENCE_TIERS[prediction.tier] || CONFIDENCE_TIERS.safe;
  return tier.points;
}

export function calculateMemberScore(member, predictions, memberCount = 1, latePenaltyValue = BONUS_POINTS.LATE_PENALTY) {
  const mine = predictions.filter((p) => p.uid === member.uid);
  const activeMine = mine.filter((p) => !isPredictionVetoed(p, memberCount));
  const hitPoints = activeMine.reduce((sum, p) => sum + getPredictionPoints(p, memberCount), 0);
  const latePenalty = activeMine.length > 0 && !member.lockedInEarly ? latePenaltyValue : 0;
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

export function matchesStatus(p,status,count){
 return status==='all'||(isPredictionVetoed(p,count)?'vetoed':p.status)===status
}
const LATE_WINDOW_MS = 48 * 60 * 60 * 1000;

export function timeLeft(ms) {
  if (ms <= 0) return '0m';
  const minutes = Math.ceil(ms / 60000);
  const hours = Math.floor(minutes / 60);
  return hours >= 48 ? Math.floor(hours / 24) + 'd ' + hours % 24 + 'h'
    : hours ? hours + 'h ' + minutes % 60 + 'm' : minutes + 'm';
}

export function lateTimeLeft(member, nowMs = Date.now()) {
  return timeLeft(timestampToMs(member?.joinedAt) + LATE_WINDOW_MS - nowMs);
}

export function lateEntrant(member, nowMs = Date.now()) {
  const joined = timestampToMs(member?.joinedAt);
  return !member?.lockedInEarly && joined >= LOCK_DATE_2027.getTime() &&
    joined <= nowMs && nowMs <= joined + LATE_WINDOW_MS;
}

export function isCatchUpWindowOpen(nowMs = Date.now()) {
  const ms = typeof nowMs === 'number' ? nowMs : nowMs.getTime();
  return ms >= LOCK_DATE_2027.getTime() && ms < CATCHUP_WINDOW_END_2027.getTime();
}

export function catchUpTimeLeft(nowMs = Date.now()) {
  const ms = typeof nowMs === 'number' ? nowMs : nowMs.getTime();
  return timeLeft(CATCHUP_WINDOW_END_2027.getTime() - ms);
}

// Players with fewer than 4 active pre-lock picks can top up to all 12 credits until 2 Jan 2027 00:00 UTC.
export function isCatchUpEligible(predictions, uid, memberCount = 1, nowMs = Date.now()) {
  if (!isCatchUpWindowOpen(nowMs)) return false;
  const preLockActiveCount = predictions.filter((p) => {
    if (p.uid !== uid) return false;
    if (isPredictionVetoed(p, memberCount)) return false;
    const createdMs = timestampToMs(p.createdAt);
    return createdMs > 0 && createdMs < LOCK_DATE_2027.getTime();
  }).length;
  return preLockActiveCount < CATCHUP_MIN_PICKS;
}
export function copyable(list,uid,count){
 let left=MAX_SLIP_CREDITS
 return list.filter(p=>{
   if(p.uid!==uid||isPredictionVetoed(p,count)||!CONFIDENCE_TIERS[p.tier]||CONFIDENCE_TIERS[p.tier].cost>left)return false
   left-=CONFIDENCE_TIERS[p.tier].cost
   return true
 }).map(({text,category,emoji,tier})=>({text,category,emoji,tier}))
}

// Extract only the code. Never follow a pasted URL.
export function parseJoinInput(value) {
  const input = value.trim();
  const match = input.match(/[?&]join=([a-z0-9]{6})(?=[&#\s]|[.,)!?;:'”’]+(?:\s|$)|$)/i);
  return (match?.[1] ?? input).toUpperCase().slice(0, 12);
}
