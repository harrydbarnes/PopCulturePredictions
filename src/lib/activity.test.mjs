import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preLockActivity, changes, mergeChanges, resumeItems, unreadItems, snapshot, recordChange } from './activity.js';
const members = ['a', 'b', 'c'].map((uid) => ({ uid, lockedInEarly: true }));
const pick = {
  id: 'p',
  uid: 'b',
  status: 'pending',
  tier: 'bold',
  text: 'private prediction',
  loneWolf: false,
};
test('ties share rank and a new result links to standings and the changed call', () => {
  const old = snapshot(members, [pick], 0);
  assert.deepEqual(old.ranks, { a: 1, b: 1, c: 1 });
  assert.ok(!JSON.stringify(old).includes(pick.text));
  const picks = [{ ...pick, status: 'hit' }];
  const next = snapshot(members, picks, 0);
  assert.deepEqual(next.ranks, { a: 2, b: 1, c: 2 });
  assert.deepEqual(
    changes(old, next, picks, 'a').map((i) => i.target),
    ['standings', 'call-p'],
  );
  assert.deepEqual(changes(null, next, picks, 'a'), []);
});
test('replacements are detected even if total pick count stays constant', () => {
  const old = snapshot(members, [pick], 0);
  const picks = [{ ...pick, id: 'new' }];
  assert.equal(changes(old, snapshot(members, picks, 0), picks, 'a')[0].target, 'call-new');
});
test('veto beats early score and reactions do not produce false alerts', () => {
  const old = snapshot(members, [pick], 0);
  const picks = [{ ...pick, vetoedAt: 100, status: 'hit' }];
  const next = snapshot(members, picks, 0);
  assert.match(changes(old, next, picks, 'b')[0].label, /Vetoed/);
  assert.deepEqual(changes(next, next, picks, 'b'), []);
});
test('edits and verdict reversals retain the actor and the previous event', () => {
  let p = { ...pick, ...recordChange(pick, { text: 'edited' }, 'b', 10) };
  p = { ...p, ...recordChange(p, { status: 'hit' }, 'b', 20) };
  p = { ...p, ...recordChange(p, { status: 'missed' }, 'a', 30) };
  assert.deepEqual(
    p.history.map((e) => [e.kind, e.at]),
    [
      ['edit', 10],
      ['result', 20],
    ],
  );
  assert.equal(p.lastChange.by, 'a');
  assert.equal(p.lastChange.status, 'missed');
});
test('mergeChanges keeps unread items and surfaces updates from brief background switches', () => {
  const first = [{ target: 'call-1', label: 'Hit' }];
  assert.equal(mergeChanges(first, []).changed, false);
  assert.equal(mergeChanges(first, [{ target: 'call-1', label: 'Hit' }]).changed, false);
  const added = mergeChanges(first, [{ target: 'call-2', label: 'Missed' }]);
  assert.equal(added.changed, true);
  assert.deepEqual(
    added.items.map((i) => [i.target, i.label]),
    [
      ['call-1', 'Hit'],
      ['call-2', 'Missed'],
    ],
  );
  const updated = mergeChanges(first, [{ target: 'call-1', label: 'Missed' }]);
  assert.equal(updated.changed, true);
  assert.deepEqual(updated.items, [{ target: 'call-1', label: 'Missed' }]);
});

test('quick returns compare with the original rank and remove net-zero movement', () => {
  const at = rank => ({ ranks: { a: rank }, calls: {} });
  const visit = { ranks: at(3).ranks, items: changes(at(3), at(1), [], 'a') };
  visit.items = resumeItems(visit, at(1), at(2), [], 'a');
  assert.equal(visit.items[0].label, 'Up 1 to #2');
  assert.deepEqual(resumeItems(visit, at(2), at(3), [], 'a'), []);
});

test('dismissed events stay hidden while new picks and changed verdicts appear', () => {
  const hit = { target: 'call-1', label: 'Hit' };
  const dismissed = new Set([hit]);
  const other = { target: 'call-2', label: 'Missed' };
  const merged = mergeChanges([hit], [{ ...hit }, other]).items;
  assert.deepEqual(unreadItems(merged, dismissed), [other]);
  const correction = { ...hit, label: 'Back to pending' };
  assert.deepEqual(unreadItems(mergeChanges(merged, [correction]).items, dismissed), [correction, other]);
});

test('pre-lock activity groups new picks by player and keeps veto alerts separate', () => {
  const picks = ['a','b','b','c'].map((uid, i) => ({ ...pick, id: String(i), uid }));
  const additions = changes(snapshot(members, [], 0), snapshot(members, picks, 0), picks, 'a')
    .filter(item => item.label === 'New pick');
  const alerts = [
    { label: 'New veto vote', p: picks[0] },
    { label: 'Vetoed · credits refunded', p: picks[1] },
  ];
  const items = [...additions, ...alerts, { target: 'standings' }];
  const summary = preLockActivity(items, 'a');
  assert.deepEqual([...summary.counts], [['b', 2], ['c', 1]]);
  assert.equal(summary.additions.length, 3);
  assert.deepEqual(summary.alerts, alerts);
  assert.equal(items.length, 7);
});
