import assert from 'node:assert/strict';
import { joinLeague } from '../src/lib/joinLeague.js';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import {
  getDoc,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
const rules = readFileSync('firestore.rules', 'utf8');
for (const locked of [false, true]) {
  const env = await initializeTestEnvironment({
    projectId: 'demo-pc-' + (locked ? 'locked' : 'open'),
    firestore: {
      host: '127.0.0.1',
      port: 8117,
      rules: rules
        .replaceAll(
          /timestamp.date\(2027,\s*1,\s*1\)/g,
          locked ? 'timestamp.date(2020,1,1)' : 'timestamp.date(2090,1,1)',
        )
        .replaceAll(
          /timestamp.date\(2027,\s*1,\s*2\)/g,
          locked ? 'timestamp.date(2020,1,2)' : 'timestamp.date(2090,1,2)',
        )
        .replaceAll('timestamp.date(2027, 1, 6)', 'timestamp.date(2090,1,6)'),
    },
  });
  try {
    await env.clearFirestore();
    const league = 'leagues/x',
      m = league + '/members/',
      p = league + '/predictions/',
      now = new Date();
    const member = {
      uid: 'a',
      displayName: 'A',
      avatarEmoji: 'A',
      joinedAt: new Date('2019-01-01'),
      lockedInEarly: true,
      receiptTheme: 'wrapped',
      role: 'member',
    };
    const pick = {
      uid: 'a',
      authorName: 'A',
      category: 'music',
      emoji: 'A',
      text: 'Test',
      status: 'hit',
      tier: 'safe',
      loneWolf: false,
      vetoUids: [],
      createdAt: now,
      updatedAt: now,
    };
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const [key, value] of Object.entries({
        [league]: {
          name: 'Demo',
          code: 'ABC123',
          createdBy: 'b',
          lockDate: '2027-01-01',
          createdAt: now,
          memberUids: ['a', 'b', 'c'],
        },
        [m + 'a']: member,
        [m + 'b']: { ...member, uid: 'b', joinedAt: now, lockedInEarly: false },
        [m + 'c']: {
          ...member,
          uid: 'c',
          joinedAt: new Date(now.getTime() - 49 * 3600000),
          lockedInEarly: false,
        },
        [p + '1']: pick,
        [p + '2']: pick,
        'recoveryClaims/c': { newUid: 'a' },
      }))
        await setDoc(doc(db, key), value);
    });
    const [a, b, c] = ['a', 'b', 'c'].map((id) => env.authenticatedContext(id).firestore());
    const guest = env.authenticatedContext('guest').firestore();
    const user = { uid: 'guest', displayName: 'Guest', avatarEmoji: 'A' };
    const target = doc(b, 'leagues/join');
    await setDoc(target, { ...(await getDoc(doc(b, league))).data(), memberUids: ['b'] });
    const profile = doc(guest, 'leagues/join/members/guest');
    const join = (details) => joinLeague(guest, 'join', 'ABC123', details);
    await assertFails(join({ ...user, displayName: 'X'.repeat(500) }));
    assert.deepEqual((await getDoc(target)).data().memberUids, ['b']);
    assert.equal((await getDoc(profile)).exists(), false);
    await assertSucceeds(join(user));
    const original = (await getDoc(profile)).data();
    await assertSucceeds(join({ ...user, displayName: 'Again' }));
    assert.deepEqual((await getDoc(target)).data().memberUids, ['b', 'guest']);
    assert.deepEqual((await getDoc(profile)).data(), { ...original, displayName: 'Again' });

    const vote = (db, ids, final = false) =>
      updateDoc(doc(db, p + '1'), {
        vetoUids: ids,
        updatedAt: serverTimestamp(),
        ...(final ? { vetoedAt: serverTimestamp() } : {}),
      });
    const change = (by, status, history = []) => ({
      status,
      history,
      updatedAt: serverTimestamp(),
      lastChange: { by, status, kind: 'result', loneWolf: false, at: serverTimestamp() },
    });
    await assertFails(updateDoc(doc(a, p + '2'), change('b', 'missed')));
    await assertFails(updateDoc(doc(c, p + '2'), change('c', 'missed')));
    await assertSucceeds(updateDoc(doc(a, p + '2'), change('a', 'missed')));
    await assertFails(updateDoc(doc(b, p + '2'), change('b', 'hit')));
    const prior = (await getDoc(doc(b, p + '2'))).data().lastChange;
    await assertSucceeds(updateDoc(doc(b, p + '2'), change('b', 'hit', [prior])));
    const second = (await getDoc(doc(a, p + '2'))).data().lastChange;
    const edit = {
      text: 'Updated prediction',
      history: [prior, second],
      lastChange: { by: 'a', kind: 'edit', status: 'hit', loneWolf: false, at: serverTimestamp() },
      updatedAt: serverTimestamp(),
    };
    await (locked ? assertFails : assertSucceeds)(updateDoc(doc(a, p + '2'), edit));
    await assertFails(updateDoc(doc(a, p + '2'), {history: []}));
    await assertFails(setDoc(doc(a, p + 'fake'), {...pick,status:'pending',history:[prior]}));
    await assertSucceeds(vote(b, ['b']));
    await assertSucceeds(vote(b, []));
    await assertSucceeds(vote(b, ['b']));
    await assertSucceeds(vote(c, ['b', 'c'], true));
    await assertFails(vote(b, ['c']));
    await assertSucceeds(updateDoc(doc(a, m + 'a'), { displayName: 'New' }));
    await assertFails(updateDoc(doc(a, m + 'a'), { joinedAt: serverTimestamp() }));
    if (locked) {
      await assertSucceeds(setDoc(doc(b, p + 'within48'), { ...pick, status: 'pending', uid: 'b' }));
      await assertFails(setDoc(doc(c, p + 'expired'), { ...pick, status: 'pending', uid: 'c' }));
    }
    await assertSucceeds(updateDoc(doc(a, league), { memberUids: ['a', 'b'] }));
    await (locked ? assertFails : assertSucceeds)(deleteDoc(doc(a, p + '2')));
    const fresh = { ...pick, status: 'pending' };
    await (locked ? assertFails : assertSucceeds)(setDoc(doc(a, p + '3'), fresh));
    await assertSucceeds(setDoc(doc(b, p + 'late'), { ...fresh, uid: 'b' }));
    const replace = (id) => {
      const batch = writeBatch(a);
      batch.set(doc(a, league + '/refundUses/1_0'), { source: '1', slot: 0, pick: id });
      batch.set(doc(a, p + id), { ...fresh, refunds: ['1_0'] });
      return batch.commit();
    };
    await assertSucceeds(replace('4'));
    await assertFails(replace('5'));
    console.log('PASS', locked ? 'locked' : 'open');
  } finally {
    await env.cleanup();
  }
}
