import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Sparkles, Trophy, Receipt, ListChecks, User, PlusCircle, LogIn } from 'lucide-react';
import PredictionBuilder from './components/PredictionBuilder';
import LeagueBoard from './components/LeagueBoard';
import ReceiptShareCard from './components/ReceiptShareCard';
import ModernDialog from './components/ModernDialog';
import { isFirebaseConfigured } from './lib/firebase';
import {
  addFirestorePrediction,
  createFirestoreLeague,
  deleteFirestorePrediction,
  initFirebaseUser,
  joinFirestoreLeagueByCode,
  loadLocalState,
  saveLocalState,
  subscribeLeagueDetails,
  subscribeUserLeagues,
  toggleFirestorePredictionVeto,
  updateFirestoreMember,
  updateFirestorePrediction,
} from './lib/leagueStore';
import { generateLeagueCode, isBefore2027Lock } from './lib/scoring';
import { startViewTransitionSafe } from './lib/modernUi';

const AVATAR_CHOICES = ['⚡', '🪩', '🎬', '🔥', '💀', '🎵', '🏆', '🔮', '🎮', '🍿'];

export default function App() {
  const [activeTab, setActiveTab] = useState('picks');
  const [localState, setLocalState] = useState(() => loadLocalState());

  // Firebase state
  const [fbUser, setFbUser] = useState(null);
  const [fbLeagues, setFbLeagues] = useState([]);
  const [fbActiveLeagueId, setFbActiveLeagueId] = useState(null);
  const [fbMembers, setFbMembers] = useState([]);
  const [fbPredictions, setFbPredictions] = useState([]);

  // Dialogs & Toast
  const [createLeagueOpen, setCreateLeagueOpen] = useState(false);
  const [joinLeagueOpen, setJoinLeagueOpen] = useState(() =>
    Boolean(new URLSearchParams(window.location.search).get('join'))
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [receiptMember, setReceiptMember] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3200);
  }, []);

  // Form states for dialogs
  const [newLeagueName, setNewLeagueName] = useState('');
  const [joinCode, setJoinCode] = useState(
    () => new URLSearchParams(window.location.search).get('join')?.toUpperCase() || ''
  );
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
    return subscribeLeagueDetails(fbActiveLeagueId, setFbMembers, setFbPredictions);
  }, [fbActiveLeagueId]);

  // Clean ?join=CODE from URL after initial read
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('join')) {
      params.delete('join');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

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

  const switchTab = (nextTab) => {
    if (nextTab === activeTab) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    startViewTransitionSafe(() => setActiveTab(nextTab), '#view-heading');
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
        showToast('Added to your 2027 receipt!');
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

      setLocalState((prev) => ({
        ...prev,
        predictionsByLeague: {
          ...prev.predictionsByLeague,
          [activeLeague.id]: [newPred, ...(prev.predictionsByLeague[activeLeague.id] || [])],
        },
      }));
      showToast('Added to your 2027 receipt!');
    } catch (err) {
      showToast(err?.message || 'Could not save prediction. Please try again.', 'error');
    }
  };

  const handleUpdatePrediction = async (predictionId, patch) => {
    if (!activeLeague) return;
    if (isFirebaseConfigured) {
      await updateFirestorePrediction(activeLeague.id, predictionId, patch);
      return;
    }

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
    const existing = Array.isArray(prediction.vetoUids) ? prediction.vetoUids : [];
    const hasVoted = existing.includes(currentUser.uid);

    try {
      if (isFirebaseConfigured) {
        await toggleFirestorePredictionVeto(activeLeague.id, prediction.id, currentUser.uid, hasVoted);
      } else {
        const nextVetoUids = hasVoted
          ? existing.filter((uid) => uid !== currentUser.uid)
          : [...existing, currentUser.uid];
        setLocalState((prev) => ({
          ...prev,
          predictionsByLeague: {
            ...prev.predictionsByLeague,
            [activeLeague.id]: (prev.predictionsByLeague[activeLeague.id] || []).map((p) =>
              p.id === prediction.id ? { ...p, vetoUids: nextVetoUids } : p
            ),
          },
        }));
      }
      showToast(hasVoted ? 'Removed your veto vote.' : 'Voted to veto as too obvious.');
    } catch (err) {
      showToast(err?.message || 'Could not update veto vote.', 'error');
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

  const handleCreateLeague = async (e) => {
    e.preventDefault();
    const name = newLeagueName.trim();
    if (!name) return;
    setDialogError('');

    try {
      if (isFirebaseConfigured) {
        const created = await createFirestoreLeague({ name, user: currentUser });
        setFbActiveLeagueId(created.id);
      } else {
        const id = `league-${Date.now()}`;
        const code = generateLeagueCode();
        const newLeague = {
          id,
          name,
          code,
          createdBy: currentUser.uid,
          lockDate: '2027-01-01',
          memberUids: [currentUser.uid],
        };
        setLocalState((prev) => ({
          ...prev,
          activeLeagueId: id,
          leagues: [newLeague, ...prev.leagues],
          membersByLeague: {
            ...prev.membersByLeague,
            [id]: [
              {
                uid: currentUser.uid,
                displayName: currentUser.displayName,
                avatarEmoji: currentUser.avatarEmoji,
                role: 'host',
                lockedInEarly: isBefore2027Lock(),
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
      if (isFirebaseConfigured) {
        const joined = await joinFirestoreLeagueByCode({ code, user: currentUser });
        setFbActiveLeagueId(joined.id);
      } else {
        const match = localState.leagues.find((l) => l.code.toUpperCase() === code);
        if (!match) {
          setDialogError('Code not found locally. Try POP27X or connect Firebase for live invites.');
          return;
        }
        setLocalState((prev) => ({ ...prev, activeLeagueId: match.id }));
      }
      setJoinCode('');
      setJoinLeagueOpen(false);
    } catch (err) {
      setDialogError(err.message || 'Could not join league.');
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
    if (isFirebaseConfigured) {
      localStorage.setItem('popculture_2027_display_name', cleanName);
      localStorage.setItem('popculture_2027_avatar_emoji', profileEmoji);
      setFbUser((prev) => ({ ...prev, displayName: cleanName, avatarEmoji: profileEmoji }));
      if (activeLeague) {
        await updateFirestoreMember(activeLeague.id, currentUser.uid, {
          displayName: cleanName,
          avatarEmoji: profileEmoji,
        });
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
  };

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 backdrop-blur-xl bg-[#09090f]/80 border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}icon-27.jpg`}
              alt="PopCulture 2027 logo"
              className="w-10 h-10 rounded-xl object-cover border border-white/10 shadow-md"
            />
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight text-white leading-none">
                PopCulture 2027
              </h1>
              <p className="text-[11px] font-mono-receipt text-slate-400">
                PREDICT · COMPETE · PRINT RECEIPT
              </p>
            </div>
          </div>

          {/* Center Tabs */}
          <nav aria-label="Primary" className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-center gap-1 p-1 rounded-full bg-white/5 border border-white/10">
            <button
              type="button"
              onClick={() => switchTab('picks')}
              aria-current={activeTab === 'picks' ? 'page' : undefined}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-colors ${
                activeTab === 'picks'
                  ? 'bg-[#c8ff00] text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ListChecks size={15} />
              My Picks
            </button>
            <button
              type="button"
              onClick={() => switchTab('league')}
              aria-current={activeTab === 'league' ? 'page' : undefined}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-colors ${
                activeTab === 'league'
                  ? 'bg-[#c8ff00] text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Trophy size={15} />
              Leagues
            </button>
            <button
              type="button"
              onClick={() => switchTab('receipt')}
              aria-current={activeTab === 'receipt' ? 'page' : undefined}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-colors ${
                activeTab === 'receipt'
                  ? 'bg-[#c8ff00] text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Receipt size={15} />
              Share Card
            </button>
          </nav>

          {/* Right Controls */}
          <div className="order-2 sm:order-3 flex items-center gap-2">
            <button
              type="button"
              onClick={openProfileDialog}
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white transition-colors"
            >
              <span>{currentUser.avatarEmoji}</span>
              <span className="max-w-[90px] truncate">{currentUser.displayName}</span>
              <User size={13} className="text-slate-400" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {isFirebaseConfigured && !activeLeague && (
          <div className="mb-6 squircle bg-gradient-to-r from-[#161627] via-[#1f1633] to-[#121a2a] border border-[#c8ff00]/30 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono-receipt uppercase tracking-widest text-[#c8ff00]">
                Welcome to PopCulture 2027
              </p>
              <p className="text-sm sm:text-base font-bold text-white mt-0.5">
                Start a league with friends, join with an invite code, or just drop your first pick below.
              </p>
            </div>
            <div className="flex items-center gap-2">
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
            </div>
          </div>
        )}

        <div id="view-heading" tabIndex={-1} className="outline-none">
          {activeTab === 'picks' && (
            <PredictionBuilder
              predictions={predictions}
              currentUser={currentUser}
              memberCount={members.length}
              onAddPrediction={handleAddPrediction}
              onDeletePrediction={handleDeletePrediction}
              onOpenReceipt={() => switchTab('receipt')}
            />
          )}

          {activeTab === 'league' && (
            <LeagueBoard
              league={activeLeague}
              members={members}
              predictions={predictions}
              currentUser={currentUser}
              onUpdatePrediction={handleUpdatePrediction}
              onToggleVeto={handleToggleVeto}
              onOpenMemberReceipt={(member) => setReceiptMember(member)}
              onOpenCreateLeague={() => {
                setDialogError('');
                setCreateLeagueOpen(true);
              }}
              onOpenJoinLeague={() => {
                setDialogError('');
                setJoinLeagueOpen(true);
              }}
              onNotify={(msg) => showToast(msg)}
            />
          )}

          {activeTab === 'receipt' && (
            <div className="space-y-4">
              <div className="text-center max-w-lg mx-auto mb-6">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono-receipt uppercase tracking-widest text-[#c8ff00]">
                  <Sparkles size={13} /> Wrapped-Style Receipt
                </span>
                <h2 className="font-display text-3xl font-extrabold text-white mt-1">
                  Your 2027 Share Card
                </h2>
                <p className="text-sm text-slate-400 mt-1">
                  Pick a theme and save a crisp PNG receipt to drop in your group chat.
                </p>
              </div>
              <ReceiptShareCard
                member={myMemberRecord}
                predictions={predictions}
                league={activeLeague}
                memberCount={members.length}
              />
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
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-[#c8ff00]"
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
        onClose={() => setJoinLeagueOpen(false)}
        title="Join a 2027 League"
        subtitle="Enter the 6-character invite code from your league host."
      >
        <form onSubmit={handleJoinLeague} className="space-y-4">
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
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white font-mono-receipt uppercase tracking-widest focus:outline-none focus:border-[#c8ff00]"
            />
          </div>
          {dialogError && <p className="text-xs text-rose-400">{dialogError}</p>}
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm"
          >
            Join League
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
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-[#c8ff00]"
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
      </ModernDialog>

      {/* Member Receipt Modal */}
      <ModernDialog
        open={Boolean(receiptMember)}
        onClose={() => setReceiptMember(null)}
        title={receiptMember ? `${receiptMember.displayName}'s 2027 Receipt` : 'Receipt'}
        subtitle="Preview or download this player's 2027 prediction receipt."
      >
        <ReceiptShareCard
          member={receiptMember}
          predictions={predictions}
          league={activeLeague}
          memberCount={members.length}
        />
      </ModernDialog>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full text-xs sm:text-sm font-bold shadow-2xl border backdrop-blur-md ${
            toast.tone === 'error'
              ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
              : 'bg-[#12121d]/95 border-[#c8ff00]/50 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
