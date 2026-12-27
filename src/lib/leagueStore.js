import {
  runTransaction, writeBatch,
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
} from 'firebase/firestore';
import { recordChange } from './activity';
import { db, ensureSignedIn, isFirebaseConfigured } from './firebase';
import { getVetoThreshold, generateLeagueCode, generateRecoveryCode, isBefore2027Lock } from './scoring';

const LOCAL_STORAGE_KEY = 'popculture_2027_state_v1';

function createInitialDemoState() {
  const myUid = 'local-you';
  const leagueId = 'demo-league-2027';
  const now = Date.now();

  return {
    currentUser: {
      uid: myUid,
      displayName: 'You',
      avatarEmoji: '⚡',
    },
    activeLeagueId: leagueId,
    leagues: [
      {
        id: leagueId,
        name: '2027 Pop Culture Chaos',
        code: 'POP27X',
        createdBy: myUid,
        lockDate: '2027-01-01',
        memberUids: [myUid, 'demo-maya', 'demo-theo', 'demo-jules'],
      },
    ],
    membersByLeague: {
      [leagueId]: [
        {
          uid: myUid,
          displayName: 'You',
          avatarEmoji: '⚡',
          role: 'host',
          lockedInEarly: true,
          receiptTheme: 'wrapped',
        },
        {
          uid: 'demo-maya',
          displayName: 'Maya',
          avatarEmoji: '🪩',
          role: 'member',
          lockedInEarly: true,
          receiptTheme: 'thermal',
        },
        {
          uid: 'demo-theo',
          displayName: 'Theo',
          avatarEmoji: '🎬',
          role: 'member',
          lockedInEarly: true,
          receiptTheme: 'holo',
        },
        {
          uid: 'demo-jules',
          displayName: 'Jules',
          avatarEmoji: '🔥',
          role: 'member',
          lockedInEarly: false,
          receiptTheme: 'noir',
        },
      ],
    },
    predictionsByLeague: {
      [leagueId]: [
        {
          id: 'p-1',
          uid: myUid,
          authorName: 'You',
          text: 'Frank Ocean drops a surprise visual album before July',
          category: 'music',
          emoji: '🎵',
          tier: 'wildcard',
          status: 'pending',
          loneWolf: false,
          createdAt: now - 3600000,
        },
        {
          id: 'p-2',
          uid: myUid,
          authorName: 'You',
          text: 'GTA VI wins Game of the Year in a landslide',
          category: 'gaming',
          emoji: '🎮',
          tier: 'safe',
          status: 'pending',
          loneWolf: false,
          createdAt: now - 3500000,
        },
        {
          id: 'p-3',
          uid: 'demo-maya',
          authorName: 'Maya',
          text: 'A24 announces a horror movie starring a major pop star',
          category: 'film',
          emoji: '🎬',
          tier: 'bold',
          status: 'hit',
          loneWolf: true,
          createdAt: now - 3400000,
        },
        {
          id: 'p-4',
          uid: 'demo-maya',
          authorName: 'Maya',
          text: 'Two massive 2010s indie bands reunite for Coachella',
          category: 'music',
          emoji: '🎵',
          tier: 'safe',
          status: 'pending',
          loneWolf: false,
          createdAt: now - 3300000,
        },
        {
          id: 'p-5',
          uid: 'demo-theo',
          authorName: 'Theo',
          text: 'An AI-generated song hits Top 10 on Billboard Hot 100',
          category: 'internet',
          emoji: '📱',
          tier: 'bold',
          status: 'pending',
          loneWolf: false,
          createdAt: now - 3200000,
        },
        {
          id: 'p-6',
          uid: 'demo-jules',
          authorName: 'Jules',
          text: 'Surprise Oscars Best Picture upset beats the frontrunner',
          category: 'awards',
          emoji: '🏆',
          tier: 'bold',
          status: 'hit',
          loneWolf: false,
          createdAt: now - 3100000,
        },
      ],
    },
  };
}

export function loadLocalState() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createInitialDemoState();
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.leagues || !parsed.leagues.length) {
      return createInitialDemoState();
    }
    return parsed;
  } catch {
    return createInitialDemoState();
  }
}

export function saveLocalState(state) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

// --- Firestore API (used when isFirebaseConfigured === true) ---

export async function initFirebaseUser(fallbackName = 'Player') {
  const user = await ensureSignedIn();
  if (!user) return null;
  const savedName = localStorage.getItem('popculture_2027_display_name') || fallbackName;
  const savedEmoji = localStorage.getItem('popculture_2027_avatar_emoji') || '⚡';
  return {
    uid: user.uid,
    displayName: savedName,
    avatarEmoji: savedEmoji,
  };
}

export function subscribeUserLeagues(uid, callback,onError) {
  if (!isFirebaseConfigured || !db || !uid) return () => {};
  const q = query(collection(db, 'leagues'), where('memberUids', 'array-contains', uid));
  return onSnapshot(q, {includeMetadataChanges:true}, (snap) => {
    if(snap.metadata.hasPendingWrites)return;
    const leagues = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(leagues);
  },onError);
}

export function subscribeLeagueDetails(leagueId, onMembers, onPredictions,onError) {
  if (!isFirebaseConfigured || !db || !leagueId) return () => {};
  const unsubMembers = onSnapshot(collection(db, 'leagues', leagueId, 'members'), (snap) => {
    onMembers(snap.docs.map((d) => ({ uid: d.id, ...d.data() })));
  },onError);
  const unsubPreds = onSnapshot(collection(db, 'leagues', leagueId, 'predictions'), (snap) => {
    const list = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    onPredictions(list);
  },onError);
  return () => {
    unsubMembers();
    unsubPreds();
  };
}

export async function createFirestoreLeague({ name, user }) {
  const code = generateLeagueCode();
  const leagueRef = await addDoc(collection(db, 'leagues'), {
    name: name.trim(),
    code,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    lockDate: '2027-01-01',
    memberUids: [user.uid],
  });
  await setDoc(doc(db, 'leagues', leagueRef.id, 'members', user.uid), {
    uid: user.uid,
    displayName: user.displayName,
    avatarEmoji: user.avatarEmoji,
    role: 'host',
    joinedAt: serverTimestamp(),
    lockedInEarly: false,
    receiptTheme: 'wrapped',
  });
  return { id: leagueRef.id, code };
}

export async function lookupFirestoreLeagueByCode(code) {
  const normalized = (code || '').trim().toUpperCase();
  if (!normalized || normalized.length < 4 || !db) return null;
  const q = query(collection(db, 'leagues'), where('code', '==', normalized));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const docSnap = snap.docs[0];
  return { id: docSnap.id, ...docSnap.data() };
}

export async function joinFirestoreLeagueByCode({ code, user }) {
  const normalized = code.trim().toUpperCase();
  const q = query(collection(db, 'leagues'), where('code', '==', normalized));
  const snap = await getDocs(q);
  if (snap.empty) {
    throw new Error('No league found with that invite code.');
  }
  const leagueDoc = snap.docs[0];
  const leagueId = leagueDoc.id;
  await updateDoc(doc(db, 'leagues', leagueId), {
    memberUids: arrayUnion(user.uid),
  });
  const memberRef = doc(db, 'leagues', leagueId, 'members', user.uid);
  const existingMember = await getDoc(memberRef);
  if (!existingMember.exists()) {
    await setDoc(memberRef, {
      uid: user.uid,
      displayName: user.displayName,
      avatarEmoji: user.avatarEmoji,
      role: leagueDoc.data().createdBy === user.uid ? 'host' : 'member',
      joinedAt: serverTimestamp(),
      lockedInEarly: false,
      receiptTheme: 'wrapped',
    });
  } else {
    await setDoc(
      memberRef,
      {
        displayName: user.displayName,
        avatarEmoji: user.avatarEmoji,
      },
      { merge: true }
    );
  }
  return { id: leagueId, ...leagueDoc.data() };
}

export async function updateFirestoreLeague(leagueId, patch) {
  return updateDoc(doc(db, 'leagues', leagueId), patch);
}

export async function leaveFirestoreLeague(leagueId, uid) {
  const predsQuery = query(
    collection(db, 'leagues', leagueId, 'predictions'),
    where('uid', '==', uid)
  );
  const predsSnap = await getDocs(predsQuery);
  await Promise.all(predsSnap.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(db, 'leagues', leagueId, 'members', uid));
  await updateDoc(doc(db, 'leagues', leagueId), {
    memberUids: arrayRemove(uid),
  });
}

export async function deleteFirestoreLeague(leagueId) {
  const [predsSnap, membersSnap] = await Promise.all([
    getDocs(collection(db, 'leagues', leagueId, 'predictions')),
    getDocs(collection(db, 'leagues', leagueId, 'members')),
  ]);
  await Promise.all([
    ...predsSnap.docs.map((d) => deleteDoc(d.ref)),
    ...membersSnap.docs.map((d) => deleteDoc(d.ref)),
  ]);
  await deleteDoc(doc(db, 'leagues', leagueId));
}

export async function addFirestorePrediction(leagueId, prediction, refunds=[]) {
  const batch=writeBatch(db)
  const ref=doc(collection(db,'leagues',leagueId,'predictions'))
  const tokens=refunds.map(({id,slot})=>id+'_'+slot)
  refunds.forEach(({id,slot},i)=>batch.set(doc(db,'leagues',leagueId,'refundUses',tokens[i]),{source:id,slot,pick:ref.id}))
  batch.set(ref, {
    ...(tokens.length?{refunds:tokens}:{}),
    ...prediction,
    status: 'pending',
    loneWolf: false,
    vetoUids: [],
    vetoedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  if(isBefore2027Lock())batch.update(doc(db,'leagues',leagueId,'members',prediction.uid),{lockedInEarly:true})
  await batch.commit()
  return ref
}

export async function updateFirestorePrediction(leagueId, predictionId, patch, uid) {
  const ref = doc(db, 'leagues', leagueId, 'predictions', predictionId);
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Pick no longer exists');
    const before = snap.data();
    if (Object.keys(patch).every(key => patch[key] === before[key])) return;
    tx.update(ref, {
      ...recordChange(before, patch, uid, serverTimestamp()),
      updatedAt: serverTimestamp(),
    });
  });
}

export async function toggleFirestorePredictionVeto(
  leagueId,
  predictionId,
  uid,
  hasVoted
) {
  const ref=doc(db,'leagues',leagueId,'predictions',predictionId)
  return runTransaction(db,async tx=>{
    const league=(await tx.get(doc(db,'leagues',leagueId))).data()
    const p=(await tx.get(ref)).data()
    const votes=p.vetoUids||[]
    const threshold=getVetoThreshold(league.memberUids.length)
    if(p.vetoedAt || votes.length>=threshold || votes.includes(uid)!==hasVoted)
      throw new Error('Vote changed. Check the current result.')
    const final=!hasVoted && votes.length+1>=threshold
    tx.update(ref,{vetoUids:hasVoted?arrayRemove(uid):arrayUnion(uid),updatedAt:serverTimestamp(),...(final?{vetoedAt:serverTimestamp()}:{})})
    return final
  })
}

export async function toggleFirestorePredictionReaction(leagueId, predictionId, reactionKey, uid, hasReacted) {
  return updateDoc(doc(db, 'leagues', leagueId, 'predictions', predictionId), {
    [`reactions.${reactionKey}`]: hasReacted ? arrayRemove(uid) : arrayUnion(uid),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteFirestorePrediction(leagueId, predictionId) {
  return deleteDoc(doc(db, 'leagues', leagueId, 'predictions', predictionId));
}

export async function updateFirestoreMember(leagueId, uid, patch) {
  return setDoc(doc(db, 'leagues', leagueId, 'members', uid), patch, { merge: true });
}

const RECOVERY_CODE_STORAGE_KEY = 'popculture_2027_recovery_code';

export function getSavedRecoveryCode() {
  try {
    return localStorage.getItem(RECOVERY_CODE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function setSavedRecoveryCode(code) {
  try {
    if (code) {
      localStorage.setItem(RECOVERY_CODE_STORAGE_KEY, code);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function ensureAndSyncRecoveryCode({ user, leagueIds = [] }) {
  if (!isFirebaseConfigured || !db || !user?.uid || user.uid === 'loading') return '';

  let code = getSavedRecoveryCode();
  if (!code) {
    code = generateRecoveryCode();
    setSavedRecoveryCode(code);
  }

  const ref = doc(db, 'recoveryCodes', code);
  const existing = await getDoc(ref);
  const cleanLeagueIds = Array.from(new Set(leagueIds.filter(Boolean))).slice(0, 50);

  if (!existing.exists()) {
    await setDoc(ref, {
      ownerUid: user.uid,
      displayName: user.displayName || 'Player',
      avatarEmoji: user.avatarEmoji || '⚡',
      leagueIds: cleanLeagueIds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else if (existing.data().ownerUid === user.uid) {
    await updateDoc(ref, {
      displayName: user.displayName || 'Player',
      avatarEmoji: user.avatarEmoji || '⚡',
      leagueIds: cleanLeagueIds,
      updatedAt: serverTimestamp(),
    });
  }

  return code;
}

export async function restoreFromRecoveryCode({ code, currentUser }) {
  if (!isFirebaseConfigured || !db || !currentUser?.uid || currentUser.uid === 'loading') {
    throw new Error('Firebase is not ready yet. Please try again in a moment.');
  }

  const normalized = code.trim().toUpperCase();
  if (!normalized || normalized.length < 8) {
    throw new Error('Please enter a valid recovery code (e.g. POP-7K4M-9X2Q).');
  }

  const codeRef = doc(db, 'recoveryCodes', normalized);
  const codeSnap = await getDoc(codeRef);
  if (!codeSnap.exists()) {
    throw new Error('No account found for that recovery code.');
  }

  const data = codeSnap.data();
  const oldUid = data.ownerUid;
  const restoredName = data.displayName || 'Player';
  const restoredEmoji = data.avatarEmoji || '⚡';
  const leagueIds = Array.isArray(data.leagueIds) ? data.leagueIds : [];

  if (oldUid === currentUser.uid) {
    localStorage.setItem('popculture_2027_display_name', restoredName);
    localStorage.setItem('popculture_2027_avatar_emoji', restoredEmoji);
    setSavedRecoveryCode(normalized);
    return {
      alreadyActive: true,
      displayName: restoredName,
      avatarEmoji: restoredEmoji,
      recoveryCode: normalized,
      restoredLeagues: leagueIds.length,
    };
  }

  // Step 1: Create cryptographic-style recovery claim verified by Firestore rules
  const claimRef = doc(db, 'recoveryClaims', oldUid);
  await setDoc(claimRef, {
    newUid: currentUser.uid,
    code: normalized,
    createdAt: serverTimestamp(),
  });

  let restoredLeagues = 0;

  try {
    // Step 2: Migrate each league membership, host ownership, and predictions
    for (const leagueId of leagueIds) {
      const leagueRef = doc(db, 'leagues', leagueId);
      const league=await runTransaction(db,async tx=>{
        const snap=await tx.get(leagueRef)
        if(!snap.exists())return null
        const data=snap.data()
        if(data.memberUids.includes(oldUid)){
          tx.update(leagueRef,{
            memberUids:[...new Set([...data.memberUids.filter(id=>id!==oldUid),currentUser.uid])],
            ...(data.createdBy===oldUid?{createdBy:currentUser.uid}:{})
          })
        }else if(!data.memberUids.includes(currentUser.uid))return null
        return data
      })
      if(!league)continue
      const wasHost=[oldUid,currentUser.uid].includes(league.createdBy)
      const newMemberRef=doc(db,'leagues',leagueId,'members',currentUser.uid)
      const existing=await getDoc(newMemberRef)
      const oldMemberRef = doc(db, 'leagues', leagueId, 'members', oldUid);
      const oldMemberSnap = await getDoc(oldMemberRef);
      const oldMember = oldMemberSnap.exists() ? oldMemberSnap.data() : existing.data();

      await setDoc(
        doc(db, 'leagues', leagueId, 'members', currentUser.uid),
        {
          uid: currentUser.uid,
          displayName: oldMember?.displayName || restoredName,
          avatarEmoji: oldMember?.avatarEmoji || restoredEmoji,
          role: wasHost ? 'host' : 'member',
          ...(existing.exists()?{}:{joinedAt:oldMember?.joinedAt||serverTimestamp()}),
          lockedInEarly: oldMember?.lockedInEarly ?? isBefore2027Lock(),
          receiptTheme: oldMember?.receiptTheme || 'wrapped',
        },
        { merge: true }
      );

      if (oldMemberSnap.exists()) {
        await deleteDoc(oldMemberRef);
      }

      const predsQuery = query(
        collection(db, 'leagues', leagueId, 'predictions'),
        where('uid', '==', oldUid)
      );
      const predsSnap = await getDocs(predsQuery);
      for (const predDoc of predsSnap.docs) {
        await updateDoc(predDoc.ref, {
          uid: currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      restoredLeagues += 1;
    }

    // Step 3: Transfer recovery code ownership to the new UID
    await updateDoc(codeRef, {
      ownerUid: currentUser.uid,
      updatedAt: serverTimestamp(),
    });
  } finally {
    // Clean up temporary claim
    try {
      await deleteDoc(claimRef);
    } catch {
      // Ignore cleanup error
    }
  }

  localStorage.setItem('popculture_2027_display_name', restoredName);
  localStorage.setItem('popculture_2027_avatar_emoji', restoredEmoji);
  setSavedRecoveryCode(normalized);

  return {
    alreadyActive: false,
    displayName: restoredName,
    avatarEmoji: restoredEmoji,
    recoveryCode: normalized,
    restoredLeagues,
  };
}

export async function copyIntoLeague(id,user,picks){
 if(!picks.length)return
 const batch=writeBatch(db)
 for(const pick of picks)batch.set(doc(collection(db,'leagues',id,'predictions')),{
 ...pick,uid:user.uid,authorName:user.displayName,status:'pending',loneWolf:false,vetoUids:[],vetoedAt:null,createdAt:serverTimestamp(),updatedAt:serverTimestamp()})
 if(isBefore2027Lock())batch.update(doc(db,'leagues',id,'members',user.uid),{lockedInEarly:true})
 await batch.commit()
}
