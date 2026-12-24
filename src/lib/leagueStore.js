import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
} from 'firebase/firestore';
import { db, ensureSignedIn, isFirebaseConfigured } from './firebase';
import { generateLeagueCode, isBefore2027Lock } from './scoring';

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

export function subscribeUserLeagues(uid, callback) {
  if (!isFirebaseConfigured || !db || !uid) return () => {};
  const q = query(collection(db, 'leagues'), where('memberUids', 'array-contains', uid));
  return onSnapshot(q, (snap) => {
    const leagues = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(leagues);
  });
}

export function subscribeLeagueDetails(leagueId, onMembers, onPredictions) {
  if (!isFirebaseConfigured || !db || !leagueId) return () => {};
  const unsubMembers = onSnapshot(collection(db, 'leagues', leagueId, 'members'), (snap) => {
    onMembers(snap.docs.map((d) => ({ uid: d.id, ...d.data() })));
  });
  const unsubPreds = onSnapshot(collection(db, 'leagues', leagueId, 'predictions'), (snap) => {
    const list = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    onPredictions(list);
  });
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
    lockedInEarly: isBefore2027Lock(),
    receiptTheme: 'wrapped',
  });
  return { id: leagueRef.id, code };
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
  await setDoc(
    doc(db, 'leagues', leagueId, 'members', user.uid),
    {
      uid: user.uid,
      displayName: user.displayName,
      avatarEmoji: user.avatarEmoji,
      role: leagueDoc.data().createdBy === user.uid ? 'host' : 'member',
      joinedAt: serverTimestamp(),
      lockedInEarly: isBefore2027Lock(),
      receiptTheme: 'wrapped',
    },
    { merge: true }
  );
  return { id: leagueId, ...leagueDoc.data() };
}

export async function addFirestorePrediction(leagueId, prediction) {
  return addDoc(collection(db, 'leagues', leagueId, 'predictions'), {
    ...prediction,
    status: 'pending',
    loneWolf: false,
    vetoUids: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateFirestorePrediction(leagueId, predictionId, patch) {
  return updateDoc(doc(db, 'leagues', leagueId, 'predictions', predictionId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleFirestorePredictionVeto(leagueId, predictionId, uid, hasVoted) {
  return updateDoc(doc(db, 'leagues', leagueId, 'predictions', predictionId), {
    vetoUids: hasVoted ? arrayRemove(uid) : arrayUnion(uid),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteFirestorePrediction(leagueId, predictionId) {
  return deleteDoc(doc(db, 'leagues', leagueId, 'predictions', predictionId));
}

export async function updateFirestoreMember(leagueId, uid, patch) {
  return setDoc(doc(db, 'leagues', leagueId, 'members', uid), patch, { merge: true });
}
