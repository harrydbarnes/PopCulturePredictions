import { arrayUnion, doc, runTransaction, serverTimestamp } from 'firebase/firestore';

export function joinLeague(db, leagueId, code, user) {
  const league = doc(db, 'leagues', leagueId);
  const profile = doc(league, 'members', user.uid);
  return runTransaction(db, async (tx) => {
    const current = await tx.get(league);
    if (!current.exists() || current.data().code !== code) {
      throw new Error('No league found with that invite code.');
    }
    const existing = await tx.get(profile);
    const data = current.data();
    const memberUids = [...data.memberUids];
    if (!memberUids.includes(user.uid)) {
      tx.update(league, { memberUids: arrayUnion(user.uid) });
      memberUids.push(user.uid);
    }
    const identity = { displayName: user.displayName, avatarEmoji: user.avatarEmoji };
    if (existing.exists()) {
      tx.update(profile, identity);
    } else {
      tx.set(profile, {
        ...identity,
        uid: user.uid,
        role: data.createdBy === user.uid ? 'host' : 'member',
        joinedAt: serverTimestamp(),
        lockedInEarly: false,
        receiptTheme: 'wrapped',
      });
    }
    return { id: leagueId, ...data, memberUids };
  });
}
