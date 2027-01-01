import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy,
  Loader2,
  Info,
  Receipt,
  ListChecks,
  User,
  PlusCircle,
  LogIn,
  KeyRound,
  Copy,
  Check,
  Hourglass,
  Lock,
  Unlock,
} from 'lucide-react';
import {copyIntoLeague} from './lib/leagueStore'
import {parseJoinInput,copyable,lateEntrant,CONFIDENCE_TIERS,getUsedCredits} from './lib/scoring'
import {CatchUp, HitStamp, LeagueActivity} from './components/Activity'
import {useVisit} from './components/useVisit'
import {recordChange, preLockActivity} from './lib/activity'
import PredictionBuilder from './components/PredictionBuilder';
import ModernDialog from './components/ModernDialog';
import { isFirebaseConfigured } from './lib/firebase';
import {
  addFirestorePrediction,
  createFirestoreLeague,
  deleteFirestoreLeague,
  deleteFirestorePrediction,
  ensureAndSyncRecoveryCode,
  getSavedRecoveryCode,
  initFirebaseUser,
  joinFirestoreLeagueByCode,
  leaveFirestoreLeague,
  loadLocalState,
  lookupFirestoreLeagueByCode,
  restoreFromRecoveryCode,
  saveLocalState,
  subscribeLeagueDetails,
  subscribeUserLeagues,
  toggleFirestorePredictionReaction,
  toggleFirestorePredictionVeto,
  updateFirestoreLeague,
  updateFirestoreMember,
  updateFirestorePrediction,
} from './lib/leagueStore';
import {
  MAX_SLIP_CREDITS,
  catchUpTimeLeft,
  formatPossessive,
  generateLeagueCode,
  get2027Countdown, lateTimeLeft, timeLeft,
  getLeagueLatePenalty,
  getVetoGraceInfo,
  getVetoThreshold,
  isBefore2027Lock,
  isCatchUpEligible,
  isVetoWindowOpen,
} from './lib/scoring';

const LeagueBoard = lazy(() => import('./components/LeagueBoard'));
const ReceiptShareCard = lazy(() => import('./components/ReceiptShareCard'));
const loadStory = () => import('./components/OnboardingStoryModal');
const OnboardingStoryModal = lazy(loadStory);

function ProgressCircle({ label }) {
  return (
    <span role="progressbar" aria-label={label} className="block mx-auto text-[#c8ff00]">
      <svg className="progress-circle" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </svg>
    </span>
  );
}

function LeagueSkeleton() {
  return (
    <div role="status" className="squircle border border-white/10 bg-[#12121d] p-5">
      <span className="sr-only">Loading league</span>
      <div aria-hidden="true" className="space-y-5">
        <div className="skeleton h-5 w-2/5 rounded-full" />
        {[1, 2, 3].map(row => (
          <div key={row} className="flex items-center gap-3">
            <span className="skeleton size-9 rounded-full" />
            <span className="skeleton h-3 w-1/3 rounded-full" />
            <span className="skeleton h-4 w-10 rounded-full ml-auto" />
          </div>
        ))}
      </div>
    </div>
  );
}

function LeagueSubmit({ busy, ready, pending, label }) {
  return (
    <div>
      <button type="submit" disabled={busy || !ready} aria-busy={busy} aria-label={label}
        className="w-full py-3 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm">
        {busy ? (
          <span aria-hidden="true" className="inline-flex items-center gap-2">
            <Loader2 size={16} className="motion-safe:animate-spin" />{pending}
          </span>
        ) : label}
      </button>
      <span className="sr-only" role="status">{busy ? pending : ''}</span>
    </div>
  );
}

const welcomeKey = (uid, id) => 'pc27:welcome:' + uid + ':' + id;

function finishWelcome(uid, id) {
  try { localStorage.removeItem(welcomeKey(uid, id)); } catch { /* Optional storage */ }
}

function FirstPickWelcome({ member, league, count }) {
  const key = welcomeKey(member.uid, league.id);
  const [show] = useState(() => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  });
  if (!show) return null;
  return (
    <section className="mb-4 squircle border border-[#c8ff00]/25 bg-[#c8ff00]/5 p-4 break-words">
      <h2 className="font-display font-extrabold text-lg">You’re in, {member.displayName}!</h2>
      <p className="flex items-center gap-2 text-[#c8ff00] text-sm font-bold my-1">
        <Trophy size={15} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0">{league.name} · {count} {count === 1 ? 'player' : 'players'}</span>
      </p>
      <p className="text-sm text-slate-300">You’ve got {MAX_SLIP_CREDITS} credits. Make them count.</p>
    </section>
  );
}

function InviteLoading() {
  return (
    <div className="min-h-dvh grid place-content-center gap-5 text-center text-white">
      <span className="font-display font-extrabold tracking-tight text-[15px] sm:text-lg">PopCulture 2027</span>
      <ProgressCircle label="Opening your invite" />
    </div>
  );
}

const RECOVERY_NUDGE_KEY = 'pc27:saved-code:v2:';
const ONBOARDING_SEEN_KEY = 'popculture_2027_seen_onboarding_v1';

const AVATAR_CHOICES = [
  '⚡', '🪩', '🎬', '🔥', '💀', '🎵', '🏆', '🔮',
  '🎮', '🍿', '👑', '👽', '🦊', '🦄', '🐸', '😈',
  '🤡', '💅', '🥂', '🚀', '🌈', '🧠', '🦝', '🧿',
];

const AVATAR_LABELS = {
  '⚡': 'Lightning bolt',
  '🪩': 'Mirror ball',
  '🎬': 'Clapper board',
  '🔥': 'Fire',
  '💀': 'Skull',
  '🎵': 'Musical note',
  '🏆': 'Trophy',
  '🔮': 'Crystal ball',
  '🎮': 'Video game',
  '🍿': 'Popcorn',
  '👑': 'Crown',
  '👽': 'Alien',
  '🦊': 'Fox',
  '🦄': 'Unicorn',
  '🐸': 'Frog',
  '😈': 'Smiling devil',
  '🤡': 'Clown',
  '💅': 'Nail polish',
  '🥂': 'Clinking glasses',
  '🚀': 'Rocket',
  '🌈': 'Rainbow',
  '🧠': 'Brain',
  '🦝': 'Raccoon',
  '🧿': 'Nazar amulet',
};

function AvatarGrid({ selected, onSelect }) {
  return (
    <div>
      <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
        Avatar Emoji
      </span>
      <div role="group" aria-label="Avatar" className="grid grid-cols-6 sm:grid-cols-8 gap-1 sm:gap-2">
        {AVATAR_CHOICES.map((em) => (
          <button
            key={em}
            type="button"
            aria-label={AVATAR_LABELS[em] || em}
            aria-pressed={selected === em}
            onClick={() => onSelect(em)}
            className={`relative w-full h-11 rounded-xl text-lg flex items-center justify-center border transition-colors ${
              selected === em
                ? 'bg-[#c8ff00]/20 border-[#c8ff00]'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <span aria-hidden="true">{em}</span>
            {selected === em && <Check size={14} strokeWidth={3} aria-hidden="true" className="absolute -top-1 -right-1 rounded-full bg-[#c8ff00] text-black p-0.5" />}
          </button>
        ))}
      </div>
    </div>
  );
}

const TAB_TITLES = {
  picks: 'My Picks | PopCulture 2027',
  league: 'Leagues | PopCulture 2027',
  receipt: 'Receipt | PopCulture 2027',
};

function inviteCode(){
 return new URLSearchParams(window.location.search).get('join') || sessionStorage.getItem('pc27:pending_join_code') || ''
}
function clearInvite(){
 sessionStorage.removeItem('pc27:pending_join_code')
 const url=new URL(location.href)
 url.searchParams.delete('join')
 history.replaceState(history.state,'',url)
}
export default function App() {
 const [leaguesReady,setLeaguesReady]=useState(!isFirebaseConfigured)
 const [loadError,setLoadError]=useState(false)
 const [failedImports, setFailedImports] = useState({})
 const [penaltyOpen, setPenaltyOpen] = useState(false);
 const [busy,setBusy]=useState(false)
 const [copy,setCopy]=useState(true)
 const [avatar,setAvatar]=useState('')
 const [hosting,setHosting]=useState(null)
 const [editCode,setEditCode]=useState(false)
 const [clock,tick]=useState(Date.now)
 useEffect(() => {
   const refresh = () => tick(Date.now());
   const timer = setInterval(refresh, 30000);
   const midnight = Date.UTC(2027, 0, 1) - Date.now();
   const lockTimer = midnight > 0 && midnight < 2147483647 ? setTimeout(refresh, midnight) : null;
   document.addEventListener('visibilitychange', refresh);
   window.addEventListener('pageshow', refresh);
   window.addEventListener('focus', refresh);
   return () => {
     clearInterval(timer);
     clearTimeout(lockTimer);
     document.removeEventListener('visibilitychange', refresh);
     window.removeEventListener('pageshow', refresh);
     window.removeEventListener('focus', refresh);
   };
 }, []);

  const [activeTab, setActiveTab] = useState('picks');
  useEffect(() => {
    document.title = TAB_TITLES[activeTab] || 'PopCulture 2027';
  }, [activeTab]);
  const [localState, setLocalState] = useState(() => loadLocalState());

  // Firebase state
  const [fbUser, setFbUser] = useState(null);
  const [fbLeagues, setFbLeagues] = useState([]);
  const [fbActiveLeagueId, setFbActiveLeagueId] = useState(null);
  const [fbMembers, setFbMembers] = useState([]);
  const [fbPredictions, setFbPredictions] = useState([]);
  const [recoveryCode, setRecoveryCode] = useState(() => getSavedRecoveryCode());
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [savedFor,setSavedFor]=useState(null)
  const countdown = get2027Countdown(new Date(clock));
  const [headerHidden, setHeaderHidden] = useState(false);
  const headerRef = useRef(null);
  const ignoreScrollUntilRef = useRef(0);
  const lastRecoverySyncKeyRef = useRef('');
  const navRef = useRef(null);
  const tabRefs = useRef({});
  const tabIndicatorRef = useRef(null);
  const indicatorReadyRef = useRef(false);

  const activeTabRef = useRef(activeTab);

  const syncIndicator = useCallback((tabKey, instant = false) => {
    const nav = navRef.current;
    const btn = tabRefs.current[tabKey];
    const indicator = tabIndicatorRef.current;
    if (!nav || !btn || !indicator) return;

    if (instant) {
      indicator.style.transition = 'none';
    }
    indicator.style.width = `${btn.offsetWidth}px`;
    indicator.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
    indicator.style.opacity = '1';
    if (instant) {
      indicator.getBoundingClientRect();
      indicator.style.transition = '';
    }
  }, []);

  useLayoutEffect(() => {
    activeTabRef.current = activeTab;
    syncIndicator(activeTab, !indicatorReadyRef.current);
    indicatorReadyRef.current = true;
  }, [activeTab, syncIndicator]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return undefined;
    let lastWidth = nav.offsetWidth;
    const ro = new ResizeObserver(() => {
      const nextWidth = nav.offsetWidth;
      if (nextWidth === lastWidth) return;
      lastWidth = nextWidth;
      syncIndicator(activeTabRef.current, true);
    });
    ro.observe(nav);
    return () => ro.disconnect();
  }, [syncIndicator]);


  // Hide mobile header smoothly on scroll down; require deliberate upward scroll to reveal
  useEffect(() => {
    let lastY = Math.max(0, window.scrollY || 0);
    let lastDir = 0; // 1 = down, -1 = up
    let accumulated = 0;
    let ticking = false;

    const handleScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const y = Math.max(0, Math.min(window.scrollY || 0, maxScroll));
        const headerHeight = headerRef.current?.offsetHeight || 120;

        if (Date.now() < ignoreScrollUntilRef.current) {
          lastY = y;
          accumulated = 0;
          lastDir = 0;
          ticking = false;
          return;
        }

        if (y <= headerHeight) {
          setHeaderHidden(false);
          accumulated = 0;
          lastDir = 0;
          lastY = y;
          ticking = false;
          return;
        }

        const delta = y - lastY;
        if (Math.abs(delta) > 2) {
          const dir = delta > 0 ? 1 : -1;
          if (dir !== lastDir) {
            accumulated = Math.abs(delta);
            lastDir = dir;
          } else {
            accumulated += Math.abs(delta);
          }

          if (dir === 1 && accumulated >= 32) {
            setHeaderHidden(true);
            accumulated = 0;
          } else if (dir === -1 && accumulated >= 84) {
            setHeaderHidden(false);
            accumulated = 0;
          }
          lastY = y;
        }
        ticking = false;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Dialogs & Toast
  const [createLeagueOpen, setCreateLeagueOpen] = useState(false);
  const [joinLeagueOpen, setJoinLeagueOpen] = useState(() =>
    Boolean(inviteCode())
  );
  const [inviteStep,setInviteStep] = useState(() => inviteCode() ? 'welcome' : 'form');
  const pendingInviteRef = useRef(
    Boolean(inviteCode())
  );
  const [introSeen, setIntroSeen] = useState(() => {
    try {
      return localStorage.getItem(ONBOARDING_SEEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [onboardingOpen, setOnboardingOpen] = useState(() => !inviteCode() && !introSeen);
  const inviteFlow = joinLeagueOpen && inviteStep !== 'form';
  useEffect(() => {
    // Fetch the story while Firebase checks membership, before the first tap.
    if (inviteFlow && !introSeen) loadStory().catch(() => {});
  }, [inviteFlow, introSeen]);
  const inviteStory = joinLeagueOpen && inviteStep === 'story';
  const [onboardingKey, setOnboardingKey] = useState(0);
  const [inviteAttempt, retryInvite] = useState(0);
  const [joinPreview, setJoinPreview] = useState({ status: 'idle', league: null });
  const [readyLeague,setReadyLeague] = useState(null)
  const [profileOpen, setProfileOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [receiptMember, setReceiptMember] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3200);
  }, []);

  const markOnboardingSeen = useCallback(() => {
    setOnboardingOpen(false);
    setIntroSeen(true);
    setInviteStep(step => step === 'story' ? 'profile' : step);
    try {
      localStorage.setItem(ONBOARDING_SEEN_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const openOnboarding = useCallback(() => {
    setOnboardingKey((k) => k + 1);
    setOnboardingOpen(true);
  }, []);

  // Form states for dialogs
  const [newLeagueName, setNewLeagueName] = useState('');
  const [leagueDisplayName, setLeagueDisplayName] = useState(() => {
    const saved = localStorage.getItem('popculture_2027_display_name') || '';
    return saved && saved !== 'Player' ? saved : '';
  });
  const [joinCode, setJoinCode] = useState(
    () => inviteCode()?.toUpperCase() || ''
  );
  useEffect(()=>{if(!joinLeagueOpen&&!createLeagueOpen){setInviteStep('form');setCopy(true);setEditCode(false)}},[joinLeagueOpen,createLeagueOpen])
  const [restoreCodeInput, setRestoreCodeInput] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [profileName, setProfileName] = useState('');
  const [profileEmoji, setProfileEmoji] = useState('⚡');

  // Persist local state when in local mode
  useEffect(() => {
    if (!isFirebaseConfigured) {
      saveLocalState(localState);
    }
  }, [localState]);

  // Initialize Firebase auth & subscriptions when configured
  useEffect(() => {
    if (!isFirebaseConfigured) return undefined;
    let active = true;
    initFirebaseUser('Player').then((u) => {
      if (active && u) setFbUser(u); else if(active)setLoadError(true);
    }).catch(e=>{console.warn(e.message);setLoadError(true)});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !fbUser?.uid) return undefined;
    return subscribeUserLeagues(fbUser.uid, (leagues) => {
      setLeaguesReady(true);setFbLeagues(leagues);
      setFbActiveLeagueId((prev) => {
        if (prev && leagues.some((l) => l.id === prev)) return prev;
        return leagues.find(l=>l.id===localStorage.getItem('pc27:last:'+fbUser.uid))?.id || leagues[0]?.id || null;
      });
    },e=>{console.warn(e.message);setLoadError(true)});
  }, [fbUser?.uid]);

  useEffect(() => {
    if (!isFirebaseConfigured || !fbActiveLeagueId) return undefined;
    setFbMembers([]);setFbPredictions([]);setReadyLeague(null)
    let gotMembers=false, gotPicks=false
    return subscribeLeagueDetails(fbActiveLeagueId, list=>{setFbMembers(list);gotMembers=true;if(gotPicks)setReadyLeague(fbActiveLeagueId)}, list=>{setFbPredictions(list);gotPicks=true;if(gotMembers)setReadyLeague(fbActiveLeagueId)},e=>{console.warn(e.message);setLoadError(true)});
  }, [fbActiveLeagueId]);

  // Keep Recovery Code synced in Firestore only when profile or league membership actually changes
  useEffect(() => {
    if (!isFirebaseConfigured || !leaguesReady || !fbUser?.uid || fbUser.uid === 'loading') return undefined;
    const sortedLeagueIds = Array.from(new Set(fbLeagues.map((l) => l.id).filter(Boolean))).sort();
    const syncKey = `${fbUser.uid}|${fbUser.displayName || ''}|${fbUser.avatarEmoji || ''}|${sortedLeagueIds.join(',')}`;
    if (syncKey === lastRecoverySyncKeyRef.current) return undefined;

    let cancelled = false;
    ensureAndSyncRecoveryCode({
      user: fbUser,
      leagueIds: sortedLeagueIds,
    })
      .then((code) => {
        if (!cancelled) {
          lastRecoverySyncKeyRef.current = syncKey;
          if (code) setRecoveryCode(code);
        }
      })
      .catch(() => {
        // Silently ignore if rules aren't deployed yet
      });
    return () => {
      cancelled = true;
    };
  }, [fbUser, fbLeagues,leaguesReady]);

  useEffect(()=>{
    if(joinLeagueOpen && pendingInviteRef.current && joinCode)sessionStorage.setItem('pc27:pending_join_code',joinCode)
    if(joinPreview.status==='not-found' && joinCode.length>=6 && pendingInviteRef.current){
      pendingInviteRef.current=false
      clearInvite()
    }
  },[joinLeagueOpen,joinCode,joinPreview.status])

  // If a returning member opens an invite link for a league they're already in, take them straight to it
  useEffect(() => {
    if (!joinLeagueOpen || busy) return;
    const clean = joinCode.trim().toUpperCase();
    if (clean.length < 4) return;
    const myLeagues = isFirebaseConfigured ? fbLeagues : localState.leagues;
    const alreadyIn = myLeagues.find((l) => (l.code || '').toUpperCase() === clean);
    if (!alreadyIn) return;
    if (isFirebaseConfigured) {
      setFbActiveLeagueId(alreadyIn.id);
    } else {
      setLocalState((prev) => ({ ...prev, activeLeagueId: alreadyIn.id }));
    }
    clearInvite(); pendingInviteRef.current = false;
    setJoinLeagueOpen(false);
    setJoinCode('');
    setActiveTab('league');
    showToast(`Welcome back to ${alreadyIn.name}!`);
  }, [joinLeagueOpen, joinCode, fbLeagues, localState.leagues, showToast,busy]);

  // Look up league details when Join dialog is open so invite links feel personal
  useEffect(() => {
    if (!joinLeagueOpen) {
      setJoinPreview({ status: 'idle', league: null });
      return undefined;
    }
    const clean = joinCode.trim().toUpperCase();
    if (clean.length < 4) {
      setJoinPreview({ status: 'idle', league: null });
      return undefined;
    }
    if (!isFirebaseConfigured) {
      const match = localState.leagues.find((l) => l.code.toUpperCase() === clean);
      setJoinPreview(
        match
          ? { status: 'found', league: match }
          : { status: 'not-found', league: null }
      );
      return undefined;
    }
    if (!fbUser?.uid || fbUser.uid === 'loading') {
      setJoinPreview({ status: 'loading', league: null });
      return undefined;
    }
    let cancelled = false;
    setJoinPreview({ status: 'loading', league: null });
    const timer = setTimeout(() => {
      lookupFirestoreLeagueByCode(clean)
        .then((found) => {
          if (cancelled) return;
          setJoinPreview(
            found
              ? { status: 'found', league: found }
              : { status: 'not-found', league: null }
          );
        })
        .catch(() => {
          if (!cancelled) setJoinPreview({ status: 'error', league: null });
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [joinLeagueOpen, joinCode, fbUser?.uid, localState.leagues, inviteAttempt]);

  // Unified data selectors
  const currentUser = useMemo(
    () =>
      isFirebaseConfigured
        ? fbUser || { uid: 'loading', displayName: 'Player', avatarEmoji: '⚡' }
        : localState.currentUser,
    [fbUser, localState.currentUser]
  );
  const leagues = isFirebaseConfigured ? fbLeagues : localState.leagues;
  const activeLeagueId = isFirebaseConfigured ? fbActiveLeagueId : localState.activeLeagueId;

  const activeLeague = useMemo(
    () => leagues.find((l) => l.id === activeLeagueId) || leagues[0] || null,
    [leagues, activeLeagueId]
  );

  const stagingKey='pc27:staging_picks_v1:'+currentUser.uid
  const [stage,setStage]=useState(null)
  const ready=leaguesReady && (!isFirebaseConfigured|| (!!fbUser && (!activeLeague || readyLeague===activeLeague.id)))
  useEffect(()=>{if(ready && activeLeague)localStorage.setItem('pc27:last:'+currentUser.uid,activeLeague.id)},[ready,currentUser.uid,activeLeague])
  const members = useMemo(() => {
    if (isFirebaseConfigured) return ready ? fbMembers : [];
    return localState.membersByLeague[activeLeague?.id] || [];
  }, [fbMembers, localState.membersByLeague, activeLeague?.id,ready]);

  const predictions = useMemo(() => {
    if (isFirebaseConfigured && !activeLeague?.id) {
      if(stage?.key===stagingKey)return stage.list
      try {return JSON.parse(localStorage.getItem(stagingKey)||'[]')}catch{return []}
    }
    if (isFirebaseConfigured) return ready ? fbPredictions : [];
    return localState.predictionsByLeague[activeLeague?.id] || [];
  }, [fbPredictions, localState.predictionsByLeague, activeLeague?.id,stagingKey,stage,ready]);
  const saveStage=list=>{localStorage.setItem(stagingKey,JSON.stringify(list));setStage({key:stagingKey,list})}
  const source=copyable(predictions,currentUser.uid,members.length)
  const copyChoice=!!source.length && ready && isFirebaseConfigured && <label className="block text-sm"><input type="checkbox" checked={copy} onChange={e=>setCopy(e.target.checked)}/> Copy my {source.length} predictions from {activeLeague?.name||'this device'}<span className="block text-xs text-slate-300">{copy?'Independent copies. Scores and votes start fresh.':'Start fresh in this league.'}</span></label>
  // The active league changes after joining. Retry the original selection, never the destination's picks.
  const importFailed = failedImports[activeLeague?.id]?.uid === currentUser.uid && !!activeLeague;
  async function importPicks(id, user) {
    const previous = failedImports[id];
    const job = previous?.uid === user.uid ? previous : {
      uid: user.uid, picks: copy ? source : [], staged: !activeLeague,
    };
    if (!job.picks.length) return true;
    try {
      await copyIntoLeague(id, user, job.picks);
      finishWelcome(user.uid, id);
    } catch {
      setFailedImports(old => ({ ...old, [id]: job }));
      return false;
    }
    // Storage cleanup must never cause a second successful Firestore import.
    if (job.staged) {
      try { saveStage([]); }
      catch { setStage({ key: stagingKey, list: [] }); }
    }
    setFailedImports(old => {
      const next = { ...old };
      delete next[id];
      return next;
    });
    setHosting(old => old?.id === id ? { ...old, failed: false } : old);
    return true;
  }

  async function retryImport() {
    if (!importFailed || busy || !ready) return;
    setBusy(true);
    try { await importPicks(activeLeague.id, currentUser); }
    finally { setBusy(false); }
  }
  const retryButton = (
    <button type="button" disabled={busy || !ready || !importFailed} onClick={retryImport}
      className="mt-2 block rounded-xl bg-[#c8ff00] px-4 py-3 text-black font-bold disabled:opacity-50">
      Retry copying picks
    </button>
  );

  const myMemberRecord = useMemo(
    () =>
      members.find((m) => m.uid === currentUser.uid) || {
        uid: currentUser.uid,
        displayName: currentUser.displayName,
        avatarEmoji: currentUser.avatarEmoji,
        lockedInEarly: isBefore2027Lock(),
        receiptTheme: 'wrapped',
      },
    [members, currentUser]
  );

  const liveReceiptMember = receiptMember
    ? members.find((m) => m.uid === receiptMember.uid) || receiptMember
    : null;

  const latePenaltyValue = getLeagueLatePenalty(activeLeague);
  const visit = useVisit(activeLeague?.id,currentUser.uid,members,predictions,latePenaltyValue,ready && !joinLeagueOpen);
  const visitItems = visit.items.filter(item => !item.p || predictions.some(p => p.id === item.p.id));
  const activity = countdown.locked ? null : preLockActivity(visitItems, currentUser.uid);
  const [jump,setJump] = useState(null);
  const welcome = inviteStep === 'welcome' && joinPreview.status !== 'not-found';
  const checkingMembership = welcome && !loadError && (!leaguesReady ||
    leagues.some(l => l.code?.toUpperCase() === joinCode.trim().toUpperCase()));
  const inviteFailed = joinPreview.status === 'error' || Boolean(loadError);
  const matched = joinPreview.status === 'found' && joinPreview.league;
  const nowMs = Math.max(clock, Date.now());
  const isEffectivelyLocked = countdown.locked && !activeLeague?.unlocked;
  const vetoGrace=getVetoGraceInfo(predictions,currentUser.uid,members.length,nowMs)
  const late=isEffectivelyLocked && lateEntrant(myMemberRecord, nowMs)
  const lateRemaining = late ? lateTimeLeft(myMemberRecord, nowMs) : '';
  const catchUp = Boolean(
    activeLeague &&
    isEffectivelyLocked &&
    !late &&
    isCatchUpEligible(predictions, currentUser.uid, members.length, nowMs)
  );
  const catchUpRemaining = catchUp ? catchUpTimeLeft(nowMs) : '';
  const routed=useRef(false)
  useEffect(()=>{
    if(!ready||routed.current||joinLeagueOpen||!activeLeague)return
    routed.current=true
    if(isEffectivelyLocked&&!vetoGrace.active&&!late&&!catchUp)setActiveTab('league')
  },[ready,activeLeague,joinLeagueOpen,isEffectivelyLocked,vetoGrace.active,late,catchUp])

  const handleDismissRecoveryNudge = useCallback(() => {
    setSavedFor(currentUser.uid);
    try {
      localStorage.setItem(RECOVERY_NUDGE_KEY+currentUser.uid, '1');
    } catch {
      // Ignore storage errors
    }
  }, [currentUser.uid]);
  const savedCode = useMemo(()=>{
    if(savedFor===currentUser.uid)return true
    try{return localStorage.getItem(RECOVERY_NUDGE_KEY+currentUser.uid)==='1'}catch{return false}
  },[savedFor,currentUser.uid])

  const switchTab = (nextTab, options = {}) => {
    if (nextTab === activeTab && !options.scrollTargetSelector) return;
    ignoreScrollUntilRef.current = Date.now() + 750;

    const focusHeading = () => {
      requestAnimationFrame(() => {
        document.querySelector('#view-heading')?.focus({ preventScroll: true });
      });
    };

    if (options.scrollTargetSelector) {
      setActiveTab(nextTab);
      focusHeading();
      setTimeout(() => {
        requestAnimationFrame(() => {
          const target = document.querySelector(options.scrollTargetSelector);
          const headerHeight = headerRef.current?.offsetHeight || 120;
          if (!target) {
            setHeaderHidden(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }
          const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          const rawTop = window.scrollY + target.getBoundingClientRect().top - headerHeight - 12;
          const finalY = Math.max(0, Math.min(rawTop, maxScroll));
          setHeaderHidden(false);
          window.scrollTo({ top: finalY, behavior: 'smooth' });
        });
      }, 60);
      return;
    }

    setHeaderHidden(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    setActiveTab(nextTab);
    focusHeading();
  };

  // --- Actions ---

  const handleAddPrediction = async ({ text, category, emoji, tier }) => {
    try {
      if (isFirebaseConfigured) {
        if(!ready||currentUser.uid==='loading') return false
        const cost=CONFIDENCE_TIERS[tier].cost
        if(cost>12-getUsedCredits(predictions,currentUser.uid,members.length))return false
        if(!activeLeague){
          saveStage([{text,category,emoji,tier,uid:currentUser.uid,id:crypto.randomUUID(),status:'pending',createdAt:Date.now()},...predictions])
          showToast('Saved on this device. Join a league to submit.')
          return true
        }
        const isCatchUp = !isBefore2027Lock() && !activeLeague.unlocked && !lateEntrant(myMemberRecord) && isCatchUpEligible(predictions, currentUser.uid, members.length);
        const restricted = !isBefore2027Lock() && !activeLeague.unlocked && !lateEntrant(myMemberRecord) && !isCatchUp;
        const grace=getVetoGraceInfo(predictions,currentUser.uid,members.length)
        if(restricted&&cost>grace.allowanceCredits)throw Error('Replacement allowance expired.')
        const targetLeagueId=activeLeague.id
        const refunds=restricted?grace.refunds.slice(0,cost):[]
        await addFirestorePrediction(targetLeagueId, {
          uid: currentUser.uid,
          authorName: currentUser.displayName,
          text,
          category,
          emoji,
          tier,
        },refunds);
        finishWelcome(currentUser.uid, targetLeagueId);

        showToast(<span className="ink-mark">{{safe:'SAFE',bold:'BOLD',wildcard:'BIG PUNT'}[tier]} · Added to receipt</span>, 'stamp');
        return true;
      }

      if (!activeLeague) return;
      const newPred = {
        id: `p-${Date.now()}`,
        uid: currentUser.uid,
        authorName: currentUser.displayName,
        text,
        category,
        emoji,
        tier,
        status: 'pending',
        loneWolf: false,
        createdAt: Date.now(),
      };
      const markEarly = isBefore2027Lock() && !myMemberRecord?.lockedInEarly;

      setLocalState((prev) => ({
        ...prev,
        membersByLeague: markEarly
          ? {
              ...prev.membersByLeague,
              [activeLeague.id]: (prev.membersByLeague[activeLeague.id] || []).map((m) =>
                m.uid === currentUser.uid ? { ...m, lockedInEarly: true } : m
              ),
            }
          : prev.membersByLeague,
        predictionsByLeague: {
          ...prev.predictionsByLeague,
          [activeLeague.id]: [newPred, ...(prev.predictionsByLeague[activeLeague.id] || [])],
        },
      }));
      showToast(<span className="ink-mark">{{safe:'SAFE',bold:'BOLD',wildcard:'BIG PUNT'}[tier]} · Added to receipt</span>, 'stamp');
    return true;
    } catch (err) {
      showToast(err?.message || 'Could not save prediction. Please try again.', 'error');return false;
    }
  };

  const handleUpdatePrediction = async (predictionId, patch) => {
    if (!activeLeague){saveStage(predictions.map(p=>p.id===predictionId?{...p,...patch}:p));return true}
    const stamp = () => {
      const pick=predictions.find(p=>p.id===predictionId)
      if(patch.status==='hit' && pick && pick.status!=='hit'){
        showToast(<HitStamp tier={CONFIDENCE_TIERS[pick.tier] || CONFIDENCE_TIERS.safe}/>, 'stamp')
        return
      }
      const label=patch.status==='missed'?'AGED BADLY':patch.loneWolf?'LONE WOLF +1':''
      if(label)showToast(<span className="ink-mark">{label}</span>, 'stamp')
    }
    if (isFirebaseConfigured) {
      try{await updateFirestorePrediction(activeLeague.id, predictionId, patch,currentUser.uid)}catch{showToast('Save failed. Please retry.','error');return false}
      stamp();
      return;
    }

    stamp()
    setLocalState((prev) => ({
      ...prev,
      predictionsByLeague: {
        ...prev.predictionsByLeague,
        [activeLeague.id]: (prev.predictionsByLeague[activeLeague.id] || []).map((p) =>
          p.id === predictionId ? { ...p, ...recordChange(p,patch,currentUser.uid,Date.now()) } : p
        ),
      },
    }));
  };

  const handleToggleVeto = async (prediction) => {
    if (!activeLeague || !prediction || prediction.uid === currentUser.uid) return;
    if (!isVetoWindowOpen(prediction)) {
      showToast('Veto voting is closed for this pick (closes after 5 Jan 2027 UTC).', 'error');
      return;
    }
    const existing = Array.isArray(prediction.vetoUids) ? prediction.vetoUids : [];
    const hasVoted = existing.includes(currentUser.uid);
    const threshold = getVetoThreshold(members.length);
    const wasVetoed = Boolean(prediction.vetoedAt) || existing.length >= threshold;
    if(wasVetoed)return;
    const nextVetoUids = hasVoted
      ? existing.filter((uid) => uid !== currentUser.uid)
      : [...existing, currentUser.uid];
    let willBeVetoed = hasVoted
      ? nextVetoUids.length >= threshold
      : wasVetoed || nextVetoUids.length >= threshold;

    try {
      if (isFirebaseConfigured) {
        willBeVetoed=await toggleFirestorePredictionVeto(
          activeLeague.id,
          prediction.id,
          currentUser.uid,
          hasVoted,

        );
      } else {
        setLocalState((prev) => ({
          ...prev,
          predictionsByLeague: {
            ...prev.predictionsByLeague,
            [activeLeague.id]: (prev.predictionsByLeague[activeLeague.id] || []).map((p) => {
              if (p.id !== prediction.id) return p;
              const nextVetoedAt =
                willBeVetoed && !wasVetoed
                  ? Date.now()
                  : !willBeVetoed && wasVetoed
                  ? null
                  : p.vetoedAt ?? null;
              return { ...p, vetoUids: nextVetoUids, vetoedAt: nextVetoedAt };
            }),
          },
        }));
      }
      if (hasVoted) {
        showToast('Removed your veto vote.');
      } else if (willBeVetoed && !wasVetoed) {
        showToast(<span className="ink-mark">TOO OBVIOUS · Credits refunded</span>, 'stamp');
      } else {
        showToast('Voted to veto as too obvious.');
      }
    } catch (err) {
      showToast(err?.message || 'Could not update veto vote.', 'error');
    }
  };

  const handleUpdateLeague = async (patch) => {
    if (!activeLeague) return;
    try {
      if (isFirebaseConfigured) {
        await updateFirestoreLeague(activeLeague.id, patch);
      } else {
        setLocalState((prev) => ({
          ...prev,
          leagues: prev.leagues.map((l) =>
            l.id === activeLeague.id ? { ...l, ...patch } : l
          ),
        }));
      }
      showToast('League settings updated!');
    } catch (err) {
      showToast(err?.message || 'Could not update league settings.', 'error');
      throw err;
    }
  };

  const handleLeaveLeague = async (leagueId) => {
    if (!leagueId) return;
    try {
      if (isFirebaseConfigured) {
        await leaveFirestoreLeague(leagueId, currentUser.uid);
        setFbActiveLeagueId((prev) => (prev === leagueId ? null : prev));
      } else {
        setLocalState((prev) => {
          const nextLeagues = prev.leagues.filter((l) => l.id !== leagueId);
          return {
            ...prev,
            leagues: nextLeagues,
            activeLeagueId: prev.activeLeagueId === leagueId ? nextLeagues[0]?.id || null : prev.activeLeagueId,
          };
        });
      }
      showToast('You left the league.');
    } catch (err) {
      showToast(err?.message || 'Could not leave league.', 'error');
      throw err;
    }
  };

  const handleDeleteLeague = async (leagueId) => {
    if (!leagueId) return;
    try {
      if (isFirebaseConfigured) {
        await deleteFirestoreLeague(leagueId);
        setFbActiveLeagueId((prev) => (prev === leagueId ? null : prev));
      } else {
        setLocalState((prev) => {
          const nextLeagues = prev.leagues.filter((l) => l.id !== leagueId);
          const nextMembers = { ...prev.membersByLeague };
          const nextPreds = { ...prev.predictionsByLeague };
          delete nextMembers[leagueId];
          delete nextPreds[leagueId];
          return {
            ...prev,
            leagues: nextLeagues,
            membersByLeague: nextMembers,
            predictionsByLeague: nextPreds,
            activeLeagueId: prev.activeLeagueId === leagueId ? nextLeagues[0]?.id || null : prev.activeLeagueId,
          };
        });
      }
      showToast('League deleted.');
    } catch (err) {
      showToast(err?.message || 'Could not delete league.', 'error');
      throw err;
    }
  };

  const handleSaveReceiptTheme = async (nextThemeId) => {
    if (!activeLeague || !nextThemeId) return;
    try {
      if (isFirebaseConfigured) {
        await updateFirestoreMember(activeLeague.id, currentUser.uid, {
          receiptTheme: nextThemeId,
        });
      } else {
        setLocalState((prev) => ({
          ...prev,
          membersByLeague: {
            ...prev.membersByLeague,
            [activeLeague.id]: (prev.membersByLeague[activeLeague.id] || []).map((m) =>
              m.uid === currentUser.uid ? { ...m, receiptTheme: nextThemeId } : m
            ),
          },
        }));
      }
    } catch {
      // Non-fatal: theme still switches locally
    }
  };

  const handleToggleReaction = async (prediction, reactionKey) => {
    if (!activeLeague || !prediction || !reactionKey) return;
    const existing = Array.isArray(prediction.reactions?.[reactionKey])
      ? prediction.reactions[reactionKey]
      : [];
    const hasReacted = existing.includes(currentUser.uid);

    try {
      if (isFirebaseConfigured) {
        await toggleFirestorePredictionReaction(
          activeLeague.id,
          prediction.id,
          reactionKey,
          currentUser.uid,
          hasReacted
        );
      } else {
        const nextList = hasReacted
          ? existing.filter((uid) => uid !== currentUser.uid)
          : [...existing, currentUser.uid];
        setLocalState((prev) => ({
          ...prev,
          predictionsByLeague: {
            ...prev.predictionsByLeague,
            [activeLeague.id]: (prev.predictionsByLeague[activeLeague.id] || []).map((p) =>
              p.id === prediction.id
                ? { ...p, reactions: { ...(p.reactions || {}), [reactionKey]: nextList } }
                : p
            ),
          },
        }));
      }
    } catch (err) {
      showToast(err?.message || 'Could not update reaction.', 'error');
    }
  };

  const handleDeletePrediction = async (predictionId) => {
    if (!activeLeague){saveStage(predictions.filter(p=>p.id!==predictionId));return}
    if (isFirebaseConfigured) {
      await deleteFirestorePrediction(activeLeague.id, predictionId);
      return;
    }

    setLocalState((prev) => ({
      ...prev,
      predictionsByLeague: {
        ...prev.predictionsByLeague,
        [activeLeague.id]: (prev.predictionsByLeague[activeLeague.id] || []).filter(
          (p) => p.id !== predictionId
        ),
      },
    }));
  };

  const handleClearPredictions = async () => {
    if(!activeLeague){saveStage([]);return} if(isEffectivelyLocked)return;
    const mine = predictions.filter((p) => p.uid === currentUser.uid);
    if (mine.length === 0) return;

    try {
      if (isFirebaseConfigured) {
        await Promise.all(mine.map((p) => deleteFirestorePrediction(activeLeague.id, p.id)));
        updateFirestoreMember(activeLeague.id, currentUser.uid, { lockedInEarly: false }).catch(() => {});
      } else {
        setLocalState((prev) => ({
          ...prev,
          membersByLeague: {
            ...prev.membersByLeague,
            [activeLeague.id]: (prev.membersByLeague[activeLeague.id] || []).map((m) =>
              m.uid === currentUser.uid ? { ...m, lockedInEarly: false } : m
            ),
          },
          predictionsByLeague: {
            ...prev.predictionsByLeague,
            [activeLeague.id]: (prev.predictionsByLeague[activeLeague.id] || []).filter(
              (p) => p.uid !== currentUser.uid
            ),
          },
        }));
      }
      showToast(`Cleared your picks — ${MAX_SLIP_CREDITS} credits refunded!`);
    } catch (err) {
      showToast(err?.message || 'Could not clear picks. Please try again.', 'error');
      throw err;
    }
  };

  const resolveUserWithDisplayName = async (inputName) => {
    const cleanName = (inputName || '').trim() || currentUser.displayName || 'Player';
    if (isFirebaseConfigured) {
      let baseUser = fbUser;
      if (!baseUser || baseUser.uid === 'loading') {
        baseUser = await initFirebaseUser(cleanName);
      }
      if (!baseUser) throw new Error('Could not connect to Firebase. Please refresh and try again.');
      localStorage.setItem('popculture_2027_display_name', cleanName);
      const updated = { ...baseUser, displayName: cleanName };
      setFbUser(updated);
      setLeagueDisplayName(cleanName !== 'Player' ? cleanName : '');
      return updated;
    }

    const updated = { ...currentUser, displayName: cleanName };
    setLocalState((prev) => ({ ...prev, currentUser: updated }));
    setLeagueDisplayName(cleanName !== 'Player' ? cleanName : '');
    return updated;
  };

  const handleSelectLeague = (leagueId) => {
    if (!leagueId) return;
    if (isFirebaseConfigured) {
      setFbActiveLeagueId(leagueId);
    } else {
      setLocalState((prev) => ({ ...prev, activeLeagueId: leagueId }));
    }
  };

  const handleCreateLeague = async (e) => {
    e.preventDefault();
    const name = newLeagueName.trim();
    if (!name) return;
    setDialogError('');

    try {
      if(busy||!ready)return
      setBusy(true)
      const user = await resolveUserWithDisplayName(leagueDisplayName);
      if (isFirebaseConfigured) {
        const created = await createFirestoreLeague({ name, user });
        setFbActiveLeagueId(created.id);
        const ok=await importPicks(created.id,user)
        setHosting({...created,name,failed:ok===false})
      } else {
        const id = `league-${Date.now()}`;
        const code = generateLeagueCode();
        const newLeague = {
          id,
          name,
          code,
          createdBy: user.uid,
          lockDate: '2027-01-01',
          memberUids: [user.uid],
        };
        setLocalState((prev) => ({
          ...prev,
          activeLeagueId: id,
          leagues: [newLeague, ...prev.leagues],
          membersByLeague: {
            ...prev.membersByLeague,
            [id]: [
              {
                uid: user.uid,
                displayName: user.displayName,
                avatarEmoji: user.avatarEmoji,
                role: 'host',
                lockedInEarly: false,
                receiptTheme: 'wrapped',
              },
            ],
          },
          predictionsByLeague: {
            ...prev.predictionsByLeague,
            [id]: [],
          },
        }));
      }
      setNewLeagueName('');
      setCreateLeagueOpen(false);
      if(!isFirebaseConfigured)showToast('League created! Share the invite link with friends.');
    } catch (err) {
      setDialogError(err.message || 'Could not create league.');
    }finally{setBusy(false)}
  };

  const handleJoinLeague = async (e) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      setDialogError('Enter your six-character invite code or paste the invite link.');
      return;
    }
    setDialogError('');

    try {
      if(busy||!ready)return
      setBusy(true)
      const user = await resolveUserWithDisplayName(leagueDisplayName);
      let joinedLeagueName = '';
      if (isFirebaseConfigured) {
        if(avatar){user.avatarEmoji=avatar;localStorage.setItem('popculture_2027_avatar_emoji',avatar);setFbUser({...user})}
        const joined = await joinFirestoreLeagueByCode({ code, user });
        if (!leagues.some(l => l.id === joined.id)) {
          try { localStorage.setItem(welcomeKey(user.uid, joined.id), '1'); } catch { /* Optional storage */ }
          await importPicks(joined.id, user);
        }
        setFbActiveLeagueId(joined.id);
        joinedLeagueName = joined.name || '';
      } else {
        const match = localState.leagues.find((l) => l.code.toUpperCase() === code);
        if (!match) {
          setDialogError('Code not found locally. Try POP27X or connect Firebase for live invites.');
          return;
        }
        setLocalState((prev) => ({ ...prev, activeLeagueId: match.id }));
        joinedLeagueName = match.name || '';
      }
      clearInvite(); pendingInviteRef.current = false;
      setJoinCode('');
      setJoinLeagueOpen(false);
      setAvatar('');
      showToast(<span className="ink-mark max-w-full break-words">{joinedLeagueName ? `YOU’RE IN · ${joinedLeagueName}` : 'YOU’RE IN'}</span>, 'stamp');
      routed.current = true;
      switchTab('picks');
    } catch (err) {
      setDialogError(err.message || 'Could not join league.');
    }finally{setBusy(false)}
  };

  const handleJoinDialogClose = useCallback(() => {
    setJoinLeagueOpen(false);
    setAvatar('');
    if (pendingInviteRef.current) {
      clearInvite(); pendingInviteRef.current = false;
      showToast(
        countdown.locked
          ? "No rush. Tap your invite link again whenever you're ready."
          : 'No rush. Tap your invite link again to join before 1 Jan.'
      );
    }
  }, [countdown.locked, showToast]);

  const handleCopyRecoveryCode = async () => {
    if (!recoveryCode) return;
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setCopiedRecovery(true);
      showToast('Recovery code copied! Keep it somewhere safe.');
      setTimeout(() => setCopiedRecovery(false), 2000);
    } catch {
      showToast('Could not copy automatically — select and copy the code.', 'error');
    }
  };

  const handleRestoreAccount = async (e) => {
    e.preventDefault();
    if (!restoreCodeInput.trim() || restoring) return;
    setDialogError('');
    setRestoring(true);

    try {
      let baseUser = fbUser;
      if (isFirebaseConfigured && (!baseUser || baseUser.uid === 'loading')) {
        baseUser = await initFirebaseUser('Player');
        if (baseUser) setFbUser(baseUser);
      }
      const result = await restoreFromRecoveryCode({
        code: restoreCodeInput,
        currentUser: baseUser || currentUser,
      });
      setFbUser((prev) => ({
        ...(prev || baseUser),
        displayName: result.displayName,
        avatarEmoji: result.avatarEmoji,
      }));
      setRecoveryCode(result.recoveryCode);
      setLeagueDisplayName(result.displayName !== 'Player' ? result.displayName : '');
      setRestoreCodeInput('');
      setRestoreOpen(false);
      showToast(
        result.alreadyActive
          ? 'This device is already using that account!'
          : `Welcome back, ${result.displayName}! Restored ${result.restoredLeagues} league${result.restoredLeagues === 1 ? '' : 's'}.`
      );
    } catch (err) {
      setDialogError(err?.message || 'Could not restore account.');
    } finally {
      setRestoring(false);
    }
  };

  const openProfileDialog = () => {
    setProfileName(currentUser.displayName);
    setProfileEmoji(currentUser.avatarEmoji || '⚡');
    setProfileOpen(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const cleanName = profileName.trim() || 'Player';
    try {
      if (isFirebaseConfigured) {
        localStorage.setItem('popculture_2027_display_name', cleanName);
        localStorage.setItem('popculture_2027_avatar_emoji', profileEmoji);
        setFbUser((prev) => ({ ...prev, displayName: cleanName, avatarEmoji: profileEmoji }));
        const targetLeagueIds = Array.from(
          new Set([...fbLeagues.map((l) => l.id), activeLeague?.id].filter(Boolean))
        );
        if (targetLeagueIds.length > 0) {
          await Promise.all(
            targetLeagueIds.map((lid) =>
              updateFirestoreMember(lid, currentUser.uid, {
                displayName: cleanName,
                avatarEmoji: profileEmoji,
              })
            )
          );
        }
      } else {
        setLocalState((prev) => {
          const updatedMembers = {};
          for (const [lid, list] of Object.entries(prev.membersByLeague)) {
            updatedMembers[lid] = list.map((m) =>
              m.uid === currentUser.uid
                ? { ...m, displayName: cleanName, avatarEmoji: profileEmoji }
                : m
            );
          }
          const updatedPreds = {};
          for (const [lid, list] of Object.entries(prev.predictionsByLeague)) {
            updatedPreds[lid] = list.map((p) =>
              p.uid === currentUser.uid ? { ...p, authorName: cleanName } : p
            );
          }
          return {
            ...prev,
            currentUser: { ...prev.currentUser, displayName: cleanName, avatarEmoji: profileEmoji },
            membersByLeague: updatedMembers,
            predictionsByLeague: updatedPreds,
          };
        });
      }
      setProfileOpen(false);
      showToast('Profile saved!');
    } catch (err) {
      showToast(err?.message || 'Could not save profile.', 'error');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col">
      {inviteFlow ? (checkingMembership && <InviteLoading />) : <>
      {/* Top Navigation */}
      <header
        ref={headerRef}
        className={`site-header ${
          headerHidden ? 'is-hidden' : ''
        } sticky top-0 z-30 backdrop-blur-md bg-[#09090f]/90 border-b border-white/10`}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-2.5 sm:gap-3">
          <div className="w-full flex items-center justify-between gap-2 sm:w-auto sm:contents">
            <div className="flex items-center gap-2.5 shrink-0 sm:order-1">
              <picture className="shrink-0">
                <source srcSet={`${import.meta.env.BASE_URL}icon-27-sm.webp`} type="image/webp" />
                <img
                  src={`${import.meta.env.BASE_URL}icon-27.jpg`}
                  alt="PopCulture 2027 logo"
                  width="40"
                  height="40"
                  decoding="async"
                  fetchpriority="high"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border border-white/10 shadow-md"
                />
              </picture>
              <h1 className="font-display text-[15px] sm:text-lg font-extrabold tracking-tight text-white leading-none whitespace-nowrap">
                PopCulture<span className="hidden min-[380px]:inline"> 2027</span>
              </h1>
            </div>

            {/* Right Profile Trigger (emoji + first name on mobile, full name on sm+) */}
            <div className="flex items-center min-w-0 sm:order-3 sm:shrink-0">
              {currentUser.uid === 'loading' && !loadError ? (
                <span className="skeleton rounded-full h-[38px] w-20 sm:w-28" role="status">
                  <span className="sr-only">Loading profile</span>
                </span>
              ) : (
              <button
                type="button"
                onClick={openProfileDialog}
                aria-label={`Profile: ${currentUser.displayName}`}
                title={currentUser.displayName}
                className="inline-flex items-center gap-1.5 sm:gap-2 max-w-full min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white transition-colors overflow-hidden"
              >
                <span aria-hidden="true" className="shrink-0">{currentUser.avatarEmoji}</span>
                <span className="sm:hidden min-w-0 max-w-[100px] truncate">
                  {(currentUser.displayName || 'Player').trim().split(/\s+/)[0] || 'Player'}
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate">{currentUser.displayName}</span>
                <User size={13} className="hidden sm:inline text-slate-400 shrink-0" />
              </button>
              )}
            </div>
          </div>

          {/* Center Tabs */}
          <nav
            ref={navRef}
            aria-label="Primary"
            className="relative w-full sm:w-auto sm:order-2 flex items-center justify-center gap-1 p-1 rounded-full bg-white/5 border border-white/10"
          >
            <span
              ref={tabIndicatorRef}
              aria-hidden="true"
              className="tab-indicator pointer-events-none absolute top-1 bottom-1 left-0 rounded-full opacity-0"
            />
            <button
              ref={(el) => {
                tabRefs.current.picks = el;
              }}
              type="button"
              onClick={() => switchTab('picks')}
              aria-current={activeTab === 'picks' ? 'page' : undefined}
              className={`relative z-10 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[40px] px-2.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-colors duration-200 ${
                activeTab === 'picks'
                  ? 'text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ListChecks size={15} className="shrink-0" />
              My Picks
            </button>
            <button
              ref={(el) => {
                tabRefs.current.league = el;
              }}
              type="button"
              onClick={() => switchTab('league')}
              aria-current={activeTab === 'league' ? 'page' : undefined}
              className={`relative z-10 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[40px] px-2.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-colors duration-200 ${
                activeTab === 'league'
                  ? 'text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Trophy size={15} className="shrink-0" />
              Leagues
            </button>
            <button
              ref={(el) => {
                tabRefs.current.receipt = el;
              }}
              type="button"
              onClick={() => switchTab('receipt')}
              aria-current={activeTab === 'receipt' ? 'page' : undefined}
              className={`relative z-10 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-h-[40px] px-2.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-colors duration-200 ${
                activeTab === 'receipt'
                  ? 'text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Receipt size={15} className="shrink-0" />
              Receipt
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 sm:pt-7 sm:pb-12">
        {/* 2027 Lock Countdown Bar (hidden on Receipt so receipt starts higher on screen) */}
        {activeTab !== 'receipt' && (
          <div
            className={`countdown-bar mb-5 px-3.5 py-2 rounded-2xl border flex items-center justify-between gap-2 text-[11px] sm:text-xs font-mono-receipt ${
              (countdown.locked && activeLeague?.unlocked) || catchUp
                ? 'bg-amber-500/10 border-amber-400/35 text-amber-200'
                : isEffectivelyLocked
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                : 'bg-[#c8ff00]/10 border-[#c8ff00]/30 text-[#e8ff8a]'
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold min-w-0">
              {countdown.locked && activeLeague?.unlocked ? (
                <Unlock size={13} className="text-amber-300 shrink-0" />
              ) : catchUp ? (
                <Hourglass size={13} className="text-amber-300 shrink-0" />
              ) : isEffectivelyLocked ? (
                <Lock size={13} className="text-rose-400 shrink-0" />
              ) : (
                <Hourglass size={13} className="text-[#c8ff00] shrink-0" />
              )}
              <span>
                {countdown.locked && activeLeague?.unlocked ? (
                  'Unlocked by host — slips open'
                ) : isEffectivelyLocked ? (
                  late ? `Late entry · ${lateRemaining} left`
                    : catchUp ? `Catch-up open · ${catchUpRemaining} left`
                    : vetoGrace.active
                    ? `Veto replacement · ${timeLeft(vetoGrace.endsAtMs - Date.now())} left`
                    : isVetoWindowOpen()
                    ? '2027 slips locked · veto open until 5 Jan'
                    : '2027 slips locked — watch the chaos unfold'
                ) : (
                  <>
                    <span className="countdown-short">
                      Picks lock in {countdown.days > 0 ? `${countdown.days}d ${countdown.hours}h` : `${countdown.hours}h ${countdown.minutes}m`}
                    </span>
                    <span className="countdown-long">
                      Locks in {countdown.days > 0 ? `${countdown.days}d ${countdown.hours}h` : `${countdown.hours}h ${countdown.minutes}m`} - what you waiting for?
                    </span>
                  </>
                )}
              </span>
            </div>
            {!countdown.locked && latePenaltyValue < 0 && (
              <button type="button" aria-haspopup="dialog" onClick={() => setPenaltyOpen(true)} className="relative after:absolute after:inset-x-0 after:top-1/2 after:-translate-y-1/2 after:h-11 inline-flex items-center gap-1 shrink-0 px-2 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-[10px] font-bold text-rose-300 whitespace-nowrap">
                −{Math.abs(latePenaltyValue)} {Math.abs(latePenaltyValue) === 1 ? 'pt' : 'pts'} if late <Info size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {ready && isFirebaseConfigured && !activeLeague && (
          <div className="mb-6 squircle bg-gradient-to-r from-[#161627] via-[#1f1633] to-[#121a2a] border border-[#c8ff00]/30 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono-receipt uppercase tracking-widest text-[#c8ff00]">
                Welcome to PopCulture 2027
              </p>
              <p className="font-display text-lg sm:text-xl font-extrabold text-white mt-1 leading-tight">
                Predict. Compete. Keep the receipt.
              </p>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Join or create a league. Until then, picks are saved only on this device.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDialogError('');
                  setJoinLeagueOpen(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-bold text-white"
              >
                <LogIn size={15} /> Join with code
              </button>
              <button
                type="button"
                onClick={() => {
                  setDialogError('');
                  setCreateLeagueOpen(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black text-sm font-bold"
              >
                <PlusCircle size={15} /> Create League
              </button>
              <button
                type="button"
                onClick={() => {
                  setDialogError('');
                  setRestoreOpen(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300"
              >
                <KeyRound size={14} /> Restore account
              </button>
            </div>
          </div>
        )}

        {ready && activeLeague && <CatchUp key={visit.key+visit.time} uid={currentUser.uid}
          items={activity ? activity.alerts : visitItems}
          hideOtherPicks={!!activity}
          members={members} onJump={target=>{
            setJump({target,league:activeLeague.id})
            if(activeTab!=='league')switchTab('league')
          }}/>}
        {importFailed && !hosting && <div role="alert" className="mb-4 p-4 rounded-xl bg-amber-400/10">
          Your league is ready, but copying failed. Original picks are unchanged.{retryButton}
        </div>}
        {!ready ? (activeTab === 'league' && leaguesReady && activeLeague && !loadError ? <LeagueSkeleton /> : <div className="grid place-items-center py-8">
          {loadError ? <p role="alert">Could not connect. Refresh to retry.</p> : <ProgressCircle label="Loading your leagues" />}
        </div>) :
        <div key={activeTab+':'+activeLeague?.id} id="view-heading" tabIndex={-1} className="outline-none tab-panel-enter">
          {activeTab === 'picks' && activeLeague && (!isEffectivelyLocked || late || catchUp) && !predictions.some(p => p.uid === currentUser.uid) && (
            <FirstPickWelcome key={welcomeKey(currentUser.uid, activeLeague.id)} member={myMemberRecord}
              league={activeLeague} count={members.length} />
          )}
          {activeTab === 'picks' && (
            <PredictionBuilder
              activity={activity?.additions.length > 0 && <LeagueActivity
                counts={activity.counts}
                members={members}
                onDismiss={() => visit.dismissEvents(activity.additions)}
                onView={() => {
                  setJump({target: activity.additions[0].target, league: activeLeague.id});
                  switchTab('league');
                }}
              />}
              members={members} isHost={activeLeague?.createdBy === currentUser.uid} key={currentUser.uid+activeLeague?.id} leagueId={activeLeague?.id} late={late} lateRemaining={lateRemaining} catchUp={catchUp} catchUpRemaining={catchUpRemaining} penalty={latePenaltyValue}
              predictions={predictions}
              currentUser={currentUser}
              memberCount={members.length}
              leagueName={activeLeague?.name || ''}
              isLocked={isEffectivelyLocked && !!activeLeague}
              vetoGrace={vetoGrace}
              showRecoveryNudge={isFirebaseConfigured && !savedCode && Boolean(recoveryCode)}
              recoveryCode={recoveryCode} onCopyCode={handleCopyRecoveryCode} copiedCode={copiedRecovery}
              onDismissRecoveryNudge={handleDismissRecoveryNudge}
              onAddPrediction={handleAddPrediction}
              onEditPrediction={handleUpdatePrediction}
              onDeletePrediction={handleDeletePrediction}
              onClearPredictions={handleClearPredictions}
              onOpenReceipt={() =>
                switchTab('receipt', { scrollTargetSelector: '#receipt-share-controls' })
              }
            />
          )}

          {activeTab === 'league' && activeLeague && (
            <Suspense
              fallback={
                <LeagueSkeleton />
              }
            >
              <LeagueBoard
                previousRanks={visit.ranks}
                jump={jump?.league===activeLeague?.id ? jump : null}
                onJumpDone={()=>setJump(null)}
                league={activeLeague}
                leagues={leagues}
                onSelectLeague={handleSelectLeague}
                members={members}
                predictions={predictions}
                currentUser={currentUser}
                onUpdatePrediction={handleUpdatePrediction}
                onUpdateLeague={handleUpdateLeague}
                onLeaveLeague={handleLeaveLeague}
                onDeleteLeague={handleDeleteLeague}
                onToggleVeto={handleToggleVeto}
                onToggleReaction={handleToggleReaction}
                onOpenMemberReceipt={(member) => setReceiptMember(member)}
                onOpenCreateLeague={() => {
                  setDialogError('');
                  setCreateLeagueOpen(true);
                }}
                onOpenJoinLeague={() => {
                  setDialogError('');
                  setJoinLeagueOpen(true);
                }}
                onOpenOnboarding={() => openOnboarding()}
                onNotify={(msg, tone) => showToast(msg, tone)}
              />
            </Suspense>
          )}

          {activeTab === 'receipt' && (
            <div className="space-y-3">
              <div className="text-center max-w-lg mx-auto">
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-tight">
                  Your 2027 Receipt
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Pick a style and share or save your slip.
                </p>
              </div>
              <Suspense
                fallback={
                  <div className="grid place-items-center py-8"><ProgressCircle label="Loading receipt" /></div>
                }
              >
                <ReceiptShareCard key={activeLeague?.id}
                  member={myMemberRecord}
                  onMakePick={!activeLeague || !isEffectivelyLocked || late || catchUp || vetoGrace.active
                    ? () => switchTab('picks', { scrollTargetSelector: '#pick-composer' }) : undefined}
                  predictions={predictions}
                  league={activeLeague}
                  memberCount={members.length}
                  latePenaltyValue={latePenaltyValue}
                  members={members}
                  isOwnCard
                  canSaveTheme
                  onSaveTheme={handleSaveReceiptTheme}
                />
              </Suspense>
            </div>
          )}
        </div>
        }
      </main>
      </>}
      {penaltyOpen && <ModernDialog open title="Late entry" onClose={() => setPenaltyOpen(false)}>
        <p className="text-sm text-slate-300">Save at least one pick before midnight UTC on 1 January 2027 to avoid the penalty.</p>
        <p className="mt-3 text-sm">If your first pick is late, {Math.abs(latePenaltyValue)} {latePenaltyValue === -1 ? 'point is' : 'points are'} deducted once from your total, regardless of how many picks you make.</p>
        <p className="mt-3 text-sm text-slate-300">New players joining after the deadline have 48 hours to make their picks. Existing members need the host to reopen entries or a veto refund to add picks.</p>
      </ModernDialog>}
      {hosting&&<ModernDialog open title="You’re the host!" onClose={()=>setHosting(null)} subtitle="Settle disputes, adjust late penalties or reopen slips in league settings.">
        <p>{hosting.name} · {hosting.code}</p>
        {hosting.failed&&<p role="alert">Could not copy picks. Originals are unchanged.{retryButton}</p>}
        {['Share invite','Copy invite link','Start making predictions'].map((label,i)=><button type="button" key={label} disabled={busy}
          className={`w-full mt-3 p-3 rounded-xl font-bold disabled:opacity-50 ${i === 0 ? 'bg-[#c8ff00] hover:bg-[#d8ff4d] text-black' : 'border border-white/10 bg-white/5 hover:bg-white/10 text-white'}`} onClick={async()=>{
          if(i===2){setHosting(null);switchTab('picks');return}
          const url=location.origin+location.pathname+'?join='+hosting.code
          try{if(!i&&navigator.share)await navigator.share({url,text:currentUser.displayName+' invites you to '+hosting.name+' · PopCulture 2027 · 12 credits. Make your calls!'})
          else{await navigator.clipboard.writeText(url);setHosting({...hosting,notice:'Link copied'})}}
          catch(e){if(e.name!=='AbortError')setHosting({...hosting,notice:url})}
        }}>{label}</button>)}
        <p role="status" className="break-all">{hosting.notice}</p>
      </ModernDialog>}

      {/* Create League Dialog */}
      <ModernDialog
        open={createLeagueOpen}
        onClose={() => setCreateLeagueOpen(false)}
        title="Create a 2027 League"
        subtitle="Start a private league and share the 6-character invite code with friends."
      >
        <form onSubmit={handleCreateLeague} className="space-y-4">
          <div>
            <label htmlFor="create-display-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Your Name
            </label>
            <input
              id="create-display-name"
              type="text"
              autoComplete="name"
              required
              maxLength={40}
              value={leagueDisplayName}
              onChange={(e) => setLeagueDisplayName(e.target.value)}
              placeholder="e.g. Harry"
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          <div>
            <label htmlFor="league-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              League Name
            </label>
            <input
              id="league-name"
              type="text"
              required
              maxLength={60}
              value={newLeagueName}
              onChange={(e) => setNewLeagueName(e.target.value)}
              placeholder="e.g. Group Chat 2027 Chaos"
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          {dialogError && <p role="alert" className="text-xs text-rose-400">{dialogError}</p>}
          {copyChoice}
          <LeagueSubmit busy={busy} ready={ready} pending="Creating…" label="Create League" />
        </form>
      </ModernDialog>

      {/* Keep the invite active while the story replaces the native join dialog. */}
      {joinLeagueOpen && !inviteStory && !checkingMembership && <ModernDialog
        open
        onClose={handleJoinDialogClose}
        title={welcome ? 'You’re invited' : matched ? 'Your profile' : 'Join a league'}
        subtitle={!welcome && matched ? 'Choose how you’ll appear in '+matched.name+'.' : undefined}
      >
        {welcome ? <div className="text-center">
          <div className="invite-ticket text-left">
            <div className="font-display text-[15px] sm:text-lg font-extrabold tracking-tight">PopCulture 2027</div>
            <p className="font-display text-2xl font-extrabold leading-tight my-4 break-words">{inviteFailed ? 'Invite on hold' : matched ? matched.name : 'Opening your invite…'}</p>
            <div className="flex justify-between border-t border-dashed border-black/50 pt-3 text-xs font-mono-receipt font-bold">
              <span>ADMIT ONE</span><span>12 CREDITS</span>
            </div>
          </div>
          {inviteFailed ? <p className="my-5" role="alert">We couldn’t check your invite. Check your connection and try again.</p>
            : <p className="my-5 text-lg font-bold">Can you call 2027?</p>}
          {matched && !isBefore2027Lock() && !matched.unlocked &&
           <p className="text-sm text-amber-200 mb-3">Late entry · 48 hours to make your picks · {getLeagueLatePenalty(matched)} pts overall</p>}
          <button type="button" disabled={!inviteFailed && (!matched || !ready)} className="w-full rounded-xl bg-[#c8ff00] text-black py-3 font-display font-bold disabled:opacity-50"
            onClick={() => {
              if (loadError) return window.location.reload();
              if (inviteFailed) return retryInvite(n => n + 1);
              setInviteStep(introSeen ? 'profile' : 'story');
            }}>
            {inviteFailed ? 'Retry invite' : matched ? 'Let’s play' : 'Checking invite…'}
          </button>
          <button type="button" className="mt-2 text-sm p-3 text-slate-300 underline" onClick={()=>setRestoreOpen(true)}>Already played? Restore your account</button>

        </div> : <form onSubmit={handleJoinLeague} className="space-y-4">
          {joinPreview.status==='error' && <p role="alert">We couldn’t check this invite. Check your connection and try joining again.</p>}
          {joinPreview.status === 'not-found' && joinCode.trim().length >= 6 && (
            <p role="alert" className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2">
              Couldn&apos;t find a league with code <span className="font-mono-receipt font-bold">{joinCode.trim().toUpperCase()}</span>. Double-check for typos.
            </p>
          )}
          <div>
            <label htmlFor="join-display-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Your Name
            </label>
            <input
              id="join-display-name"
              type="text"
              autoComplete="name"
              required
              maxLength={40}
              value={leagueDisplayName}
              onChange={(e) => setLeagueDisplayName(e.target.value)}
              placeholder="e.g. Maya"
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          {joinPreview.status==='found'&&!editCode?<button type="button" className="block text-sm" onClick={()=>setEditCode(true)}>Use a different code</button>:<div>
            <label htmlFor="league-code"  className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Invite code or link
            </label>
            <input
              id="league-code"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
              value={joinCode}
              onChange={(e) => {setJoinPreview({status:'idle',league:null});setJoinCode(parseJoinInput(e.target.value))}}
              placeholder="Enter code or paste link"
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white font-mono-receipt uppercase tracking-widest focus:outline-none focus:border-[#c8ff00]"
            />
          </div>}
          <AvatarGrid selected={avatar || currentUser.avatarEmoji} onSelect={setAvatar} />
          <button type="button" className="text-sm underline" onClick={()=>setRestoreOpen(true)}>Already played? Restore your account</button>
          {dialogError && <p role="alert" className="text-xs text-rose-400">{dialogError}</p>}
          {copyChoice}
          <LeagueSubmit busy={busy} ready={ready} pending="Joining…"
            label={matched ? `Join ${matched.name}` : 'Join League'} />
        </form>}
      </ModernDialog>}

      {/* Profile Dialog */}
      <ModernDialog
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="Your Player Profile"
        subtitle="This name and emoji appear on the leaderboard and your 2027 receipt."
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Display Name
            </label>
            <input
              id="profile-name"
              type="text"
              autoComplete="name"
              required
              maxLength={40}
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          <AvatarGrid selected={profileEmoji} onSelect={setProfileEmoji} />
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm"
          >
            Save Profile
          </button>
        </form>

        {isFirebaseConfigured && (
          <div className="mt-5 pt-5 border-t border-white/10 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <KeyRound size={14} className="text-[#c8ff00]" />
              Account Recovery Code
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Save this code to restore your picks &amp; leagues if you switch phones or clear browser storage.
            </p>
            {recoveryCode && (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/15">
                <span className="font-mono-receipt text-sm font-bold text-[#c8ff00] tracking-wider select-all">
                  {recoveryCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyRecoveryCode}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition-colors"
                >
                  {copiedRecovery ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  {copiedRecovery ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                setDialogError('');
                setRestoreOpen(true);
              }}
              className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 transition-colors"
            >
              Have a recovery code? Restore account
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setProfileOpen(false);
            setTimeout(() => openOnboarding(), 60);
          }}
          className="mt-4 w-full py-3 rounded-xl text-sm font-bold text-[#c8ff00] bg-white/5 hover:bg-white/10 transition-colors"
        >
          How it works · Replay quick intro
        </button>
      </ModernDialog>

      {/* Restore Account Dialog */}
      <ModernDialog
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        title="Restore Your Account"
        subtitle="Enter your personal recovery code to bring back your leagues and 2027 picks."
      >
        <form onSubmit={handleRestoreAccount} className="space-y-4">
          <div>
            <label htmlFor="restore-code" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Recovery Code
            </label>
            <input
              id="restore-code"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
              maxLength={20}
              value={restoreCodeInput}
              onChange={(e) => setRestoreCodeInput(e.target.value.toUpperCase())}
              placeholder="POP-XXXX-XXXX"
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white font-mono-receipt uppercase tracking-widest focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          {dialogError && <p role="alert" className="text-xs text-rose-400">{dialogError}</p>}
          <button
            type="submit"
            disabled={restoring || !restoreCodeInput.trim()}
            className="w-full py-3 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] disabled:opacity-50 text-black font-display font-extrabold text-sm"
          >
            {restoring ? 'Restoring...' : 'Restore Account'}
          </button>
        </form>
      </ModernDialog>

      {/* Member Receipt Modal */}
      <ModernDialog
        open={Boolean(liveReceiptMember)}
        onClose={() => setReceiptMember(null)}
        title={liveReceiptMember ? `${formatPossessive(liveReceiptMember.displayName)} 2027 Receipt` : 'Receipt'}
        subtitle={
          liveReceiptMember?.uid === currentUser.uid
            ? 'Pick a style and share or save your slip.'
            : "Preview or download this player's 2027 prediction receipt."
        }
      >
        {liveReceiptMember && (
          <Suspense
            fallback={
              <div className="grid place-items-center py-8"><ProgressCircle label="Loading receipt" /></div>
            }
          >
            <ReceiptShareCard key={`${activeLeague?.id}:${liveReceiptMember.uid}`}
              member={liveReceiptMember}
              members={members}
              predictions={predictions}
              league={activeLeague}
              memberCount={members.length}
              latePenaltyValue={latePenaltyValue}
              isOwnCard={Boolean(liveReceiptMember.uid === currentUser.uid)}
              canSaveTheme={Boolean(liveReceiptMember.uid === currentUser.uid)}
              onSaveTheme={handleSaveReceiptTheme}
            />
          </Suspense>
        )}
      </ModernDialog>

      {/* Onboarding Story Intro (lazy-loaded on first visit or replay) */}
      {(onboardingOpen || inviteStory) && (
        <Suspense fallback={inviteStory ? <InviteLoading /> : null}>
          <OnboardingStoryModal
            key={onboardingKey}
            open
            onClose={markOnboardingSeen}
            hasLeague={Boolean(activeLeague)}
            penalty={inviteStory ? getLeagueLatePenalty(matched) : latePenaltyValue}
            inviteLeagueName={inviteStory ? matched.name : ''}
            onCreateLeague={() => {
              setDialogError('');
              setCreateLeagueOpen(true);
            }}
            onJoinLeague={() => {
              setDialogError('');
              setJoinLeagueOpen(true);
            }}
            onStartPicking={() => {
              switchTab('picks');
            }}
          />
        </Suspense>
      )}
      {/* Toast Notification (persistent live region for reliable announcements) */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={
          !toast
            ? 'sr-only'
            : toast.tone === 'stamp'
            ? 'stamp-toast pointer-events-none fixed bottom-[max(5.25rem,calc(env(safe-area-inset-bottom)+4.75rem))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100vw-2rem)] text-center'
            : `toast-pill fixed bottom-[max(5.25rem,calc(env(safe-area-inset-bottom)+4.75rem))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100vw-2rem)] text-center px-4 py-2.5 rounded-full text-xs sm:text-sm font-bold shadow-2xl border backdrop-blur-md ${
                toast.tone === 'error'
                  ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
                  : 'bg-[#12121d]/95 border-[#c8ff00]/50 text-white'
              }`
        }
      >
        {toast?.message}
      </div>
    </div>
  );
}
