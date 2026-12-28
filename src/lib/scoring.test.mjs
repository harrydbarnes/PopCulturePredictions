import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseJoinInput,
  getVetoThreshold,
  isVetoWindowOpen,
  getVetoGraceInfo,
  getUsedCredits,
  get2027Countdown,
  lateEntrant, lateTimeLeft, timeLeft,
  copyable,
  calculateMemberScore,
} from './scoring.js';
import { highlights } from './highlights.js';
const jan = Date.UTC(2027, 0, 1),
  day = 86400000;
const call = { uid: 'a', tier: 'wildcard', createdAt: jan - 1000, status: 'pending' };
const veto = { ...call, id: 'v', vetoedAt: jan };
test('majorities and finality after replacement', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 10].map(getVetoThreshold), [Infinity, 1, 2, 2, 3, 5]);
  assert.equal(getUsedCredits([veto, call, call, call, { ...call, createdAt: jan + 1 }], 'a', 3), 12);
  assert.equal(isVetoWindowOpen(veto, new Date(jan + 1)), false);
});
test('UTC cutoffs, scored votes, late penalty', () => {
  assert.equal(get2027Countdown(new Date(jan - 1)).locked, false);
  assert.equal(get2027Countdown(new Date(jan)).locked, true);
  assert.equal(isVetoWindowOpen({ ...call, status: 'hit' }, new Date(jan + 5 * day - 1)), true);
  assert.equal(isVetoWindowOpen(call, new Date(jan + 5 * day)), false);
  assert.equal(lateEntrant({ joinedAt: jan - 1 }), false);
  const late = { uid: 'a', joinedAt: jan };
  assert.equal(lateEntrant(late, jan), true);
  assert.equal(lateEntrant(late, jan + 2 * day), true);
  assert.equal(lateEntrant(late, jan + 2 * day + 1), false);
  assert.equal(lateEntrant({ ...late, lockedInEarly: true }, jan), false);
  assert.equal(calculateMemberScore(late, [call, call], 3, -1).total, -1);
  for (const t of [Date.UTC(2027, 11, 1), Date.UTC(2028, 0, 1)])
    assert.equal(getVetoGraceInfo([veto], 'a', 3, t).active, false);
});
test('separate expiry, unused budget excluded, oldest credit first', () => {
  const one = { ...veto, tier: 'safe' };
  const grace = (list, t) => getVetoGraceInfo(list, 'a', 3, t);
  assert.equal(grace([one], jan).allowanceCredits, 1);
  assert.equal(grace([one, { ...call, tier: 'safe', createdAt: jan + 1 }], jan + 2).active, false);
  const two = [
    veto,
    { ...one, id: 'b', vetoedAt: jan + day },
    { ...call, tier: 'bold', createdAt: jan + day + 1 },
  ];
  assert.equal(grace(two, jan + 5 * day - 1).allowanceCredits, 2);
  assert.deepEqual(grace(two, jan + 5 * day).refunds, [{ id: 'b', slot: 0 }]);
  assert.equal(grace(two, jan + 6 * day).active, false);
});
test('copies start fresh, no premature awards', () => {
  const picks = copyable([veto, ...Array(5).fill({ ...call, loneWolf: true })], 'a', 3);
  assert.equal(picks.length, 4);
  assert.deepEqual(Object.keys(picks[0]), ['text', 'category', 'emoji', 'tier']);
  assert.deepEqual(highlights([{ uid: 'a' }], [], 0).awards, []);
  assert.ok(!highlights([{ uid: 'a' }], [call], 0).awards.some((a) => a.title === 'All Talk'));
});

test('pasted invite links and codes use the same six-character code', () => {
  assert.equal(parseJoinInput(' abc123 '), 'ABC123');
  assert.equal(parseJoinInput('https://example.org/?join=abc123'), 'ABC123');
  assert.equal(parseJoinInput('https://example.org/?from=chat&join=AbC123#top'), 'ABC123');
  assert.notEqual(parseJoinInput('https://example.org/?join=abc1234'), 'ABC123');
});

test('invite links tolerate chat punctuation without accepting longer codes', () => {
  for (const suffix of ['.', ',', ')', '!', '?', ').', '!”', ', see you there']) {
    assert.equal(parseJoinInput('https://example.org/?join=AB12CD' + suffix), 'AB12CD');
  }
  for (const suffix of ['7', 'X.', '.extra']) {
    assert.notEqual(parseJoinInput('https://example.org/?join=AB12CD' + suffix), 'AB12CD');
  }
});

test('late entry countdown reflects the remaining window and clamps at expiry', () => {
  const member = { joinedAt: jan };
  assert.equal(lateTimeLeft(member, jan + 90 * 60000), '46h 30m');
  assert.equal(lateTimeLeft(member, jan + 2 * day - 1), '1m');
  assert.equal(lateTimeLeft(member, jan + 2 * day + 1), '0m');
  assert.equal(timeLeft(3 * day), '3d 0h');
});

test('a replacement clears only the spent veto countdown', () => {
  const picks = ['first', 'second'].map((id, i) => ({
    ...call, id, tier: 'safe', vetoedAt: jan + i, vetoUids: ['b'],
  }));
  picks.push({ ...call, id: 'replacement', tier: 'safe', createdAt: jan + 2 });
  const grace = getVetoGraceInfo(picks, 'a', 2, jan + 3);
  assert.deepEqual(grace.refunds.map(r => r.id), ['second']);
});
