import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy,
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
import {CatchUp} from './components/Highlights'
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
  formatPossessive,
  generateLeagueCode,
  get2027Countdown,
  getLeagueLatePenalty,
  getVetoGraceInfo,
  getVetoThreshold,
  isBefore2027Lock,
  isVetoWindowOpen,
} from './lib/scoring';

const LeagueBoard = lazy(() => import('./components/LeagueBoard'));
const ReceiptShareCard = lazy(() => import('./components/ReceiptShareCard'));
const OnboardingStoryModal = lazy(() => import('./components/OnboardingStoryModal'));

const RECOVERY_NUDGE_KEY = 'popculture_2027_dismissed_recovery_nudge';
const ONBOARDING_SEEN_KEY = 'popculture_2027_seen_onboarding_v1';

const AVATAR_CHOICES = [
  '⚡', '🪩', '🎬', '🔥', '💀', '🎵', '🏆', '🔮',
  '🎮', '🍿', '👑', '👽', '🦊', '🦄', '🐸', '😈',
  '🤡', '💅', '🥂', '🚀', '🌈', '🧠', '🦝', '🧿',
];

export default function App() {
  const [activeTab, setActiveTab] = useState('picks');
  const [localState, setLocalState] = useState(() => loadLocalState());

  // Firebase state
  const [fbUser, setFbUser] = useState(null);
  const [fbLeagues, setFbLeagues] = useState([]);
  const [fbActiveLeagueId, setFbActiveLeagueId] = useState(null);
  const [fbMembers, setFbMembers] = useState([]);
  const [fbPredictions, setFbPredictions] = useState([]);
  const [recoveryCode, setRecoveryCode] = useState(() => getSavedRecoveryCode());
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [recoveryNudgeDismissed, setRecoveryNudgeDismissed] = useState(() => {
    try {
      return localStorage.getItem(RECOVERY_NUDGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [countdown, setCountdown] = useState(() => get2027Countdown());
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

  useEffect(() => {
    if (countdown.locked) return undefined;
    const timer = setInterval(() => {
      const next = get2027Countdown();
      setCountdown((prev) =>
        prev.locked === next.locked &&
        prev.days === next.days &&
        prev.hours === next.hours &&
        prev.minutes === next.minutes
          ? prev
          : next
      );
      if (next.locked) clearInterval(timer);
    }, 60000);
    return () => clearInterval(timer);
  }, [countdown.locked]);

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
    Boolean(new URLSearchParams(window.location.search).get('join'))
  );
  const pendingInviteRef = useRef(
    Boolean(new URLSearchParams(window.location.search).get('join'))
  );
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    if (new URLSearchParams(window.location.search).get('join')) return false;
    try {
      return localStorage.getItem(ONBOARDING_SEEN_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [onboardingWelcomeLeague, setOnboardingWelcomeLeague] = useState('');
  const [joinPreview, setJoinPreview] = useState({ status: 'idle', league: null });
  const [preview, setPreview] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [TillIntroView, setTillIntroView] = useState(null);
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
    setOnboardingWelcomeLeague('');
    try {
      localStorage.setItem(ONBOARDING_SEEN_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const openOnboarding = useCallback((leagueName = '') => {
    setOnboardingWelcomeLeague(leagueName || '');
    setOnboardingOpen(true);
  }, []);

  const closePreview = useCallback(() => {
    setPreview(false);
  }, []);

  const openPreview = useCallback(async () => {
    setProfileOpen(false);
    try {
      const mod = await import('./components/TillIntro');
      setTillIntroView(() => mod.default);
    } catch {
      showToast('A newer version is live. Refresh the page to open the preview.', 'error');
      return;
    }
    setTimeout(() => {
      setPreviewKey((k) => k + 1);
      setPreview(true);
    }, 60);
  }, [showToast]);

  // Form states for dialogs
  const [newLeagueName, setNewLeagueName] = useState('');
  const [leagueDisplayName, setLeagueDisplayName] = useState(() => {
    const saved = localStorage.getItem('popculture_2027_display_name') || '';
    return saved && saved !== 'Player' ? saved : '';
  });
  const [joinCode, setJoinCode] = useState(
    () => new URLSearchParams(window.location.search).get('join')?.toUpperCase() || ''
  );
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
      if (active && u) setFbUser(u);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !fbUser?.uid) return undefined;
    return subscribeUserLeagues(fbUser.uid, (leagues) => {
      setFbLeagues(leagues);
      setFbActiveLeagueId((prev) => {
        if (prev && leagues.some((l) => l.id === prev)) return prev;
        return leagues[0]?.id || null;
      });
    });
  }, [fbUser?.uid]);

  useEffect(() => {
    if (!isFirebaseConfigured || !fbActiveLeagueId) return undefined;
    setReadyLeague(null)
    let gotMembers=false, gotPicks=false
    return subscribeLeagueDetails(fbActiveLeagueId, list=>{setFbMembers(list);gotMembers=true;if(gotPicks)setReadyLeague(fbActiveLeagueId)}, list=>{setFbPredictions(list);gotPicks=true;if(gotMembers)setReadyLeague(fbActiveLeagueId)});
  }, [fbActiveLeagueId]);

  // Keep Recovery Code synced in Firestore only when profile or league membership actually changes
  useEffect(() => {
    if (!isFirebaseConfigured || !fbUser?.uid || fbUser.uid === 'loading') return undefined;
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
  }, [fbUser, fbLeagues]);

  // Clean ?join=CODE from URL after initial read
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('join')) {
      params.delete('join');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // If a returning member opens an invite link for a league they're already in, take them straight to it
  useEffect(() => {
    if (!joinLeagueOpen) return;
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
    pendingInviteRef.current = false;
    setJoinLeagueOpen(false);
    setJoinCode('');
    showToast(`Welcome back to ${alreadyIn.name}!`);
  }, [joinLeagueOpen, joinCode, fbLeagues, localState.leagues, showToast]);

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
          if (!cancelled) setJoinPreview({ status: 'idle', league: null });
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [joinLeagueOpen, joinCode, fbUser?.uid, localState.leagues]);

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

  const members = useMemo(() => {
    if (isFirebaseConfigured) return fbMembers;
    return localState.membersByLeague[activeLeague?.id] || [];
  }, [fbMembers, localState.membersByLeague, activeLeague?.id]);

  const predictions = useMemo(() => {
    if (isFirebaseConfigured) return fbPredictions;
    return localState.predictionsByLeague[activeLeague?.id] || [];
  }, [fbPredictions, localState.predictionsByLeague, activeLeague?.id]);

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

  const latePenaltyValue = getLeagueLatePenalty(activeLeague);
  const isEffectivelyLocked = countdown.locked && !activeLeague?.unlocked;
  const vetoGrace = useMemo(
    () => getVetoGraceInfo(predictions, currentUser.uid, members.length),
    [predictions, currentUser.uid, members.length]
  );

  const handleDismissRecoveryNudge = useCallback(() => {
    setRecoveryNudgeDismissed(true);
    try {
      localStorage.setItem(RECOVERY_NUDGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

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
          const rawTop = window.scrollY + target.getBoundingClientRect().top - 12;
          const finalY = Math.max(0, Math.min(rawTop, maxScroll));
          setHeaderHidden(finalY > headerHeight);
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
        let targetLeagueId = activeLeague?.id;
        if (!targetLeagueId) {
          const created = await createFirestoreLeague({
            name: `${currentUser.displayName}'s 2027 League`,
            user: currentUser,
          });
          targetLeagueId = created.id;
          setFbActiveLeagueId(created.id);
          showToast(`Created your 2027 league (${created.code})!`);
        }
        await addFirestorePrediction(targetLeagueId, {
          uid: currentUser.uid,
          authorName: currentUser.displayName,
          text,
          category,
          emoji,
          tier,
        });
        if (isBefore2027Lock() && !myMemberRecord?.lockedInEarly) {
          updateFirestoreMember(targetLeagueId, currentUser.uid, { lockedInEarly: true }).catch(() => {});
        }
        showToast(<span className="ink-mark">{{safe:'SAFE',bold:'BOLD',wildcard:'BIG PUNT'}[tier]} · Added to receipt</span>, 'stamp');
        return;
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
    } catch (err) {
      showToast(err?.message || 'Could not save prediction. Please try again.', 'error');
    }
  };

  const handleUpdatePrediction = async (predictionId, patch) => {
    if (!activeLeague) return;
    const stamp = () => {
      const label=patch.status==='hit'?'CALLED IT':patch.status==='missed'?'AGED BADLY':patch.loneWolf?'LONE WOLF +1':''
      if(label)showToast(<span className="ink-mark">{label}</span>, 'stamp')
    }
    if (isFirebaseConfigured) {
      await updateFirestorePrediction(activeLeague.id, predictionId, patch);
      stamp();
      return;
    }

    stamp()
    setLocalState((prev) => ({
      ...prev,
      predictionsByLeague: {
        ...prev.predictionsByLeague,
        [activeLeague.id]: (prev.predictionsByLeague[activeLeague.id] || []).map((p) =>
          p.id === predictionId ? { ...p, ...patch } : p
        ),
      },
    }));
  };

  const handleToggleVeto = async (prediction) => {
    if (!activeLeague || !prediction || prediction.uid === currentUser.uid) return;
    if (!isVetoWindowOpen(prediction)) {
      showToast('Veto voting is closed for this pick (closes after 5 Jan 2027 or once scored).', 'error');
      return;
    }
    const existing = Array.isArray(prediction.vetoUids) ? prediction.vetoUids : [];
    const hasVoted = existing.includes(currentUser.uid);
    const threshold = getVetoThreshold(members.length);
    const wasVetoed = Boolean(prediction.vetoedAt) || existing.length >= threshold;
    const nextVetoUids = hasVoted
      ? existing.filter((uid) => uid !== currentUser.uid)
      : [...existing, currentUser.uid];
    const willBeVetoed = hasVoted
      ? nextVetoUids.length >= threshold
      : wasVetoed || nextVetoUids.length >= threshold;

    try {
      if (isFirebaseConfigured) {
        await toggleFirestorePredictionVeto(
          activeLeague.id,
          prediction.id,
          currentUser.uid,
          hasVoted,
          { wasVetoed, willBeVetoed }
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
    if (!activeLeague) return;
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
    if (!activeLeague || isEffectivelyLocked) return;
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
      const user = await resolveUserWithDisplayName(leagueDisplayName);
      if (isFirebaseConfigured) {
        const created = await createFirestoreLeague({ name, user });
        setFbActiveLeagueId(created.id);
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
      showToast('League created! Share the invite link with friends.');
    } catch (err) {
      setDialogError(err.message || 'Could not create league.');
    }
  };

  const handleJoinLeague = async (e) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setDialogError('');

    try {
      const user = await resolveUserWithDisplayName(leagueDisplayName);
      let joinedLeagueName = '';
      if (isFirebaseConfigured) {
        const joined = await joinFirestoreLeagueByCode({ code, user });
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
      pendingInviteRef.current = false;
      setJoinCode('');
      setJoinLeagueOpen(false);
      showToast(
        joinedLeagueName
          ? `Joined ${joinedLeagueName} as ${user.displayName}!`
          : `Joined league as ${user.displayName}!`
      );
      let seen = false;
      try {
        seen = localStorage.getItem(ONBOARDING_SEEN_KEY) === '1';
      } catch {
        seen = false;
      }
      if (!seen) {
        setTimeout(() => openOnboarding(joinedLeagueName), 180);
      }
    } catch (err) {
      setDialogError(err.message || 'Could not join league.');
    }
  };

  const handleJoinDialogClose = useCallback(() => {
    setJoinLeagueOpen(false);
    if (pendingInviteRef.current && joinCode.trim()) {
      pendingInviteRef.current = false;
      showToast(
        countdown.locked
          ? "No rush. Tap your invite link again whenever you're ready."
          : 'No rush. Tap your invite link again to join before 1 Jan.'
      );
    }
  }, [joinCode, countdown.locked, showToast]);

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
                  fetchPriority="high"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border border-white/10 shadow-md"
                />
              </picture>
              <h1 className="font-display text-[15px] sm:text-lg font-extrabold tracking-tight text-white leading-none whitespace-nowrap">
                PopCulture<span className="hidden min-[380px]:inline"> 2027</span>
              </h1>
            </div>

            {/* Right Profile Trigger (emoji + first name on mobile, full name on sm+) */}
            <div className="flex items-center min-w-0 sm:order-3 sm:shrink-0">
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
              Share Card
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 sm:pt-7 sm:pb-12">
        {/* 2027 Lock Countdown Bar (hidden on Share Card so receipt starts higher on screen) */}
        {activeTab !== 'receipt' && (
          <div
            className={`mb-5 px-3.5 py-2 rounded-2xl border flex items-center justify-between gap-2 text-[11px] sm:text-xs font-mono-receipt ${
              countdown.locked && activeLeague?.unlocked
                ? 'bg-amber-500/10 border-amber-400/35 text-amber-200'
                : isEffectivelyLocked
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                : 'bg-[#c8ff00]/10 border-[#c8ff00]/30 text-[#e8ff8a]'
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold min-w-0 truncate">
              {countdown.locked && activeLeague?.unlocked ? (
                <Unlock size={13} className="text-amber-300 shrink-0" />
              ) : isEffectivelyLocked ? (
                <Lock size={13} className="text-rose-400 shrink-0" />
              ) : (
                <Hourglass size={13} className="text-[#c8ff00] shrink-0" />
              )}
              <span className="truncate">
                {countdown.locked && activeLeague?.unlocked ? (
                  'Unlocked by host — slips open'
                ) : isEffectivelyLocked ? (
                  vetoGrace.active
                    ? `Slips locked · ${vetoGrace.days}d ${vetoGrace.hours}h veto grace`
                    : isVetoWindowOpen()
                    ? '2027 slips locked · veto open until 5 Jan'
                    : '2027 slips locked — watch the chaos unfold'
                ) : countdown.days > 0 ? (
                  `${countdown.days}d ${countdown.hours}h — what you waiting for?`
                ) : (
                  `${countdown.hours}h ${countdown.minutes}m — what you waiting for?`
                )}
              </span>
            </div>
            {!countdown.locked && latePenaltyValue < 0 && (
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[10px] font-bold text-rose-300 whitespace-nowrap">
                −{Math.abs(latePenaltyValue)} {Math.abs(latePenaltyValue) === 1 ? 'pt' : 'pts'} if late
              </span>
            )}
          </div>
        )}

        {isFirebaseConfigured && !activeLeague && (
          <div className="mb-6 squircle bg-gradient-to-r from-[#161627] via-[#1f1633] to-[#121a2a] border border-[#c8ff00]/30 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono-receipt uppercase tracking-widest text-[#c8ff00]">
                Welcome to PopCulture 2027
              </p>
              <p className="font-display text-lg sm:text-xl font-extrabold text-white mt-1 leading-tight">
                Predict. Compete. Keep the receipt.
              </p>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Start a league with friends, join with an invite code, or drop your first pick below.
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
                <LogIn size={15} /> Join Code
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
                <KeyRound size={14} /> Restore Code
              </button>
            </div>
          </div>
        )}

        {activeLeague && (!isFirebaseConfigured || readyLeague===activeLeague.id) && <CatchUp key={activeLeague.id+currentUser.uid} leagueId={activeLeague.id} uid={currentUser.uid} members={members} predictions={predictions} penalty={latePenaltyValue}/>}
        <div key={activeTab} id="view-heading" tabIndex={-1} className="outline-none tab-panel-enter">
          {activeTab === 'picks' && (
            <PredictionBuilder
              predictions={predictions}
              currentUser={currentUser}
              memberCount={members.length}
              leagueName={activeLeague?.name || ''}
              isLocked={isEffectivelyLocked}
              vetoGrace={vetoGrace}
              showRecoveryNudge={isFirebaseConfigured && !recoveryNudgeDismissed && Boolean(recoveryCode)}
              onOpenProfile={openProfileDialog}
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

          {activeTab === 'league' && (
            <Suspense
              fallback={
                <div className="squircle bg-[#12121d] border border-white/10 p-8 text-center text-sm text-slate-400">
                  Loading league...
                </div>
              }
            >
              <LeagueBoard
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
                  Your 2027 Share Card
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Pick a style and share or save your slip.
                </p>
              </div>
              <Suspense
                fallback={
                  <div className="squircle bg-[#12121d] border border-white/10 p-8 text-center text-sm text-slate-400 max-w-[390px] mx-auto">
                    Loading receipt...
                  </div>
                }
              >
                <ReceiptShareCard
                  member={myMemberRecord}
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
      </main>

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
          {dialogError && <p className="text-xs text-rose-400">{dialogError}</p>}
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm"
          >
            Create League
          </button>
        </form>
      </ModernDialog>

      {/* Join League Dialog */}
      <ModernDialog
        open={joinLeagueOpen}
        onClose={handleJoinDialogClose}
        title={
          joinPreview.status === 'found' && joinPreview.league?.name
            ? `Join ${joinPreview.league.name}`
            : 'Join a 2027 League'
        }
        subtitle={
          joinPreview.status === 'found'
            ? 'Drop your name below to hop straight into the league.'
            : 'Enter your name and the 6-character invite code from your league host.'
        }
      >
        <form onSubmit={handleJoinLeague} className="space-y-4">
          {joinPreview.status === 'found' && joinPreview.league && (
            <div className="p-3.5 rounded-xl bg-[#c8ff00]/10 border border-[#c8ff00]/35 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-mono-receipt uppercase tracking-wider text-[#c8ff00] font-bold">
                  Invite matched
                </p>
                <p className="text-sm font-bold text-white truncate">
                  {joinPreview.league.name}
                </p>
              </div>
              <span className="shrink-0 px-2.5 py-1 rounded-full bg-black/40 border border-white/10 text-[11px] font-mono-receipt font-bold text-slate-200 whitespace-nowrap">
                {Array.isArray(joinPreview.league.memberUids) ? joinPreview.league.memberUids.length : 1}{' '}
                {(Array.isArray(joinPreview.league.memberUids) ? joinPreview.league.memberUids.length : 1) === 1
                  ? 'player'
                  : 'players'}
              </span>
            </div>
          )}
          {joinPreview.status === 'not-found' && joinCode.trim().length >= 6 && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2">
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
              required
              maxLength={40}
              value={leagueDisplayName}
              onChange={(e) => setLeagueDisplayName(e.target.value)}
              placeholder="e.g. Maya"
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          <div>
            <label htmlFor="league-code" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Invite Code
            </label>
            <input
              id="league-code"
              type="text"
              required
              maxLength={12}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="POP27X"
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white font-mono-receipt uppercase tracking-widest focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          {dialogError && <p className="text-xs text-rose-400">{dialogError}</p>}
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm"
          >
            {joinPreview.status === 'found' && joinPreview.league?.name
              ? `Join ${joinPreview.league.name}`
              : 'Join League'}
          </button>
        </form>
      </ModernDialog>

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
              required
              maxLength={40}
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Avatar Emoji
            </span>
            <div className="flex flex-wrap gap-2">
              {AVATAR_CHOICES.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setProfileEmoji(em)}
                  className={`w-10 h-10 rounded-xl text-lg flex items-center justify-center border transition-colors ${
                    profileEmoji === em
                      ? 'bg-[#c8ff00]/20 border-[#c8ff00]'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>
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
            openOnboarding();
          }}
          className="mt-4 w-full py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-[#c8ff00] transition-colors"
        >
          How it works · Replay quick intro
        </button>
        <button
          type="button"
          className="w-full py-3 rounded-xl text-sm font-bold text-[#c8ff00] bg-white/5 hover:bg-white/10 transition-colors"
          onClick={openPreview}
        >
          Preview · How to play with the till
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
              required
              maxLength={20}
              value={restoreCodeInput}
              onChange={(e) => setRestoreCodeInput(e.target.value.toUpperCase())}
              placeholder="POP-XXXX-XXXX"
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white font-mono-receipt uppercase tracking-widest focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          {dialogError && <p className="text-xs text-rose-400">{dialogError}</p>}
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
        open={Boolean(receiptMember)}
        onClose={() => setReceiptMember(null)}
        title={receiptMember ? `${formatPossessive(receiptMember.displayName)} 2027 Receipt` : 'Receipt'}
        subtitle="Preview or download this player's 2027 prediction receipt."
      >
        {receiptMember && (
          <Suspense
            fallback={
              <div className="py-10 text-center text-sm text-slate-400">
                Loading receipt...
              </div>
            }
          >
            <ReceiptShareCard
              member={receiptMember}
              members={members}
              predictions={predictions}
              league={activeLeague}
              memberCount={members.length}
              latePenaltyValue={latePenaltyValue}
              isOwnCard={Boolean(receiptMember.uid === currentUser.uid)}
              canSaveTheme={Boolean(receiptMember.uid === currentUser.uid)}
              onSaveTheme={handleSaveReceiptTheme}
            />
          </Suspense>
        )}
      </ModernDialog>

      {/* Onboarding Story Intro (lazy-loaded on first visit or replay) */}
      {onboardingOpen && (
        <Suspense fallback={null}>
          <OnboardingStoryModal
            open={onboardingOpen}
            onClose={markOnboardingSeen}
            hasLeague={Boolean(activeLeague)}
            welcomeLeagueName={onboardingWelcomeLeague}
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

      {preview && TillIntroView && (
        <TillIntroView
          key={previewKey}
          open={preview}
          penalty={latePenaltyValue}
          hasLeague={Boolean(activeLeague)}
          close={closePreview}
          create={() => {
            closePreview();
            setDialogError('');
            setCreateLeagueOpen(true);
          }}
          join={() => {
            closePreview();
            setDialogError('');
            setJoinLeagueOpen(true);
          }}
          play={() => {
            closePreview();
            switchTab('picks');
          }}
        />
      )}
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={
            toast.tone === 'stamp'
              ? 'stamp-toast pointer-events-none fixed bottom-[max(5.25rem,calc(env(safe-area-inset-bottom)+4.75rem))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100vw-2rem)] text-center'
              : `toast-pill fixed bottom-[max(5.25rem,calc(env(safe-area-inset-bottom)+4.75rem))] left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100vw-2rem)] text-center px-4 py-2.5 rounded-full text-xs sm:text-sm font-bold shadow-2xl border backdrop-blur-md ${
                  toast.tone === 'error'
                    ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
                    : 'bg-[#12121d]/95 border-[#c8ff00]/50 text-white'
                }`
          }
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
