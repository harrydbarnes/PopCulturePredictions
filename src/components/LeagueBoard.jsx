import {Awards} from './Highlights'
import React, { useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Clock,
  Flame,
  Receipt,
  Users,
  PlusCircle,
  LogIn,
  Link2,
  Ban,
  Settings,
  Info,
  Lock,
  Unlock,
  Share2,
  LogOut,
  Trash2,
} from 'lucide-react';
import {
  CATEGORIES,
  CONFIDENCE_TIERS,
  REACTION_TYPES,
  calculateMemberScore,
  getLeagueLatePenalty,
  getPredictionPoints,
  getVetoThreshold,
  isPredictionVetoed,
  isVetoWindowOpen,
} from '../lib/scoring';
import ModernDialog from './ModernDialog';

const SELF_SCORE_NOTICE_KEY = 'popculture_2027_seen_self_score_notice';

export default function LeagueBoard({
  league,
  leagues = [],
  onSelectLeague,
  members,
  predictions,
  currentUser,
  onUpdatePrediction,
  onUpdateLeague,
  onLeaveLeague,
  onDeleteLeague,
  onToggleVeto,
  onToggleReaction,
  onOpenMemberReceipt,
  onOpenCreateLeague,
  onOpenJoinLeague,
  onOpenOnboarding,
  onNotify,
}) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [rulesOpen, setRulesOpen] = useState(false);

  // Host League Settings dialog
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editLeagueName, setEditLeagueName] = useState('');
  const [editUnlocked, setEditUnlocked] = useState(false);
  const [editLatePenalty, setEditLatePenalty] = useState(-1);
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirmDeleteLeague, setConfirmDeleteLeague] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [membershipBusy, setMembershipBusy] = useState(false);

  // One-time self-scoring notice for non-host players
  const [pendingSelfScore, setPendingSelfScore] = useState(null);

  useEffect(() => {
    setCategoryFilter('all');
    setMemberFilter('all');
  }, [league?.id]);

  const isHost = league?.createdBy === currentUser?.uid;
  const memberCount = members.length;
  const vetoThreshold = getVetoThreshold(memberCount);
  const latePenaltyValue = getLeagueLatePenalty(league);
  const vetoWindowActive = isVetoWindowOpen();
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const memberNameByUid = useMemo(() => {
    const map = new Map();
    members.forEach((m) => map.set(m.uid, m.displayName));
    return map;
  }, [members]);

  const rankedMembers = useMemo(() => {
    const sorted = members
      .map((member) => ({
        ...member,
        score: calculateMemberScore(member, predictions, memberCount, latePenaltyValue),
      }))
      .sort((a, b) => b.score.total - a.score.total || b.score.hits - a.score.hits);

    const groupCount = new Map();
    for (const m of sorted) {
      const key = `${m.score.total}:${m.score.hits}`;
      groupCount.set(key, (groupCount.get(key) || 0) + 1);
    }

    let currentRank = 1;
    return sorted.map((m, idx) => {
      if (idx > 0) {
        const prev = sorted[idx - 1];
        if (m.score.total !== prev.score.total || m.score.hits !== prev.score.hits) {
          currentRank = idx + 1;
        }
      }
      const key = `${m.score.total}:${m.score.hits}`;
      return {
        ...m,
        rank: currentRank,
        isTied: (groupCount.get(key) || 0) > 1,
      };
    });
  }, [members, predictions, memberCount, latePenaltyValue]);

  const categoryCounts = useMemo(() => {
    const counts = new Map();
    for (const p of predictions) {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    return counts;
  }, [predictions]);

  const filteredPredictions = useMemo(() => {
    return predictions.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (memberFilter !== 'all' && p.uid !== memberFilter) return false;
      return true;
    });
  }, [predictions, categoryFilter, memberFilter]);

  const openHostSettings = () => {
    setEditLeagueName(league?.name || '');
    setEditUnlocked(Boolean(league?.unlocked));
    setEditLatePenalty(latePenaltyValue);
    setConfirmDeleteLeague(false);
    setSettingsOpen(true);
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const cleanName = editLeagueName.trim();
    if (!cleanName || savingSettings) return;
    setSavingSettings(true);
    try {
      await onUpdateLeague?.({
        name: cleanName,
        unlocked: Boolean(editUnlocked),
        latePenaltyOverride: Number(editLatePenalty),
      });
      setSettingsOpen(false);
    } catch {
      // Toast handled by parent
    } finally {
      setSavingSettings(false);
    }
  };

  const getInviteUrl = () =>
    `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(league.code)}`;

  const handleCopyCode = async () => {
    if (!league?.code) return;
    try {
      await navigator.clipboard.writeText(league.code);
      setCopiedCode(true);
      onNotify?.(`Copied league code ${league.code}`);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      onNotify?.(`Could not copy automatically — code is ${league.code}`, 'error');
    }
  };

  const handleCopyInviteLink = async () => {
    if (!league?.code) return;
    try {
      await navigator.clipboard.writeText(getInviteUrl());
      setCopiedLink(true);
      onNotify?.('Copied invite link! Send it to your group chat.');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onNotify?.('Could not copy automatically — use Share Invite or copy the code.', 'error');
    }
  };

  const handleShareInviteLink = async () => {
    if (!league?.code || !canNativeShare) return;
    try {
      await navigator.share({
        title: `Join ${league.name || 'our 2027 Pop Culture League'}`,
        text: `Drop your 2027 pop culture calls! Invite code: ${league.code}`,
        url: getInviteUrl(),
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const applyScoreAction = (pred, patch) => {
    onUpdatePrediction(pred.id, patch);
  };

  const guardSelfScore = (pred, patch) => {
    const isSelfNonHost = !isHost && pred.uid === currentUser.uid;
    if (isSelfNonHost) {
      let seen = false;
      try {
        seen = localStorage.getItem(SELF_SCORE_NOTICE_KEY) === '1';
      } catch {
        seen = false;
      }
      if (!seen) {
        setPendingSelfScore({ pred, patch });
        return;
      }
    }
    applyScoreAction(pred, patch);
  };

  const confirmSelfScoreNotice = () => {
    try {
      localStorage.setItem(SELF_SCORE_NOTICE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    if (pendingSelfScore) {
      applyScoreAction(pendingSelfScore.pred, pendingSelfScore.patch);
      setPendingSelfScore(null);
    }
  };

  const cycleStatus = (pred, nextStatus) => {
    guardSelfScore(pred, {
      status: nextStatus,
      loneWolf: nextStatus === 'hit' ? pred.loneWolf : false,
    });
  };

  const toggleLoneWolf = (pred) => {
    if (pred.status !== 'hit') return;
    if (!pred.loneWolf && !window.confirm('Completely unique hit? If anyone predicted the same outcome, even with different wording or extra details, it does not qualify. Claim +1?')) return;
    guardSelfScore(pred, { loneWolf: !pred.loneWolf });
  };

  return (
    <div className="space-y-6">
      {/* League Header Banner */}
      <section className="squircle bg-gradient-to-r from-[#161627] via-[#1b142c] to-[#121a2a] border border-white/10 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-receipt uppercase tracking-widest text-[#c8ff00]">
            <Users size={14} />
            <span>
              Active 2027 League ({members.length} {members.length === 1 ? 'Player' : 'Players'})
            </span>
            {league?.unlocked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold">
                <Unlock size={10} /> Unlocked
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2">
            {leagues.length > 1 && onSelectLeague ? (
              <select
                aria-label="Switch active league"
                value={league?.id || ''}
                onChange={(e) => onSelectLeague(e.target.value)}
                className="font-display text-lg sm:text-2xl font-extrabold text-white bg-black/40 border border-white/15 rounded-xl px-3 py-1.5 max-w-full focus:outline-none focus:border-[#c8ff00]"
              >
                {leagues.map((l) => (
                  <option key={l.id} value={l.id} className="bg-[#12121d] text-white">
                    {l.name} ({l.code})
                  </option>
                ))}
              </select>
            ) : (
              <h2 className="font-display text-lg sm:text-2xl leading-tight font-extrabold text-white break-words min-w-0">
                {league?.name || '2027 League'}
              </h2>
            )}
            {isHost && onUpdateLeague && (
              <button
                type="button"
                onClick={openHostSettings}
                aria-label="League settings"
                title="League settings (rename, unlock, late penalty)"
                className="shrink-0 p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white transition-colors"
              >
                <Settings size={16} />
              </button>
            )}
            {!isHost && onLeaveLeague && league?.id && (
              <button
                type="button"
                onClick={() => setLeaveConfirmOpen(true)}
                aria-label="Leave league"
                title="Leave league"
                className="shrink-0 p-2 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-colors"
              >
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {league?.code && (
            <>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-black/40 border border-white/15 hover:border-[#c8ff00] text-sm font-mono-receipt font-bold text-white transition-colors"
                title="Copy invite code"
              >
                <span className="text-slate-400 font-normal">CODE:</span>
                <span className="text-[#c8ff00]">{league.code}</span>
                {copiedCode ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} className="text-slate-400" />}
              </button>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={handleShareInviteLink}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#ff3b6b]/20 hover:bg-[#ff3b6b]/30 border border-[#ff3b6b]/40 text-sm font-semibold text-white transition-colors"
                  title="Share invite link via WhatsApp, Messages, or apps"
                >
                  <Share2 size={15} className="text-[#ff7b9c]" />
                  Share Invite
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition-colors"
                title="Copy 1-tap invite link"
              >
                {copiedLink ? <Check size={15} className="text-emerald-400" /> : <Link2 size={15} className="text-[#c8ff00]" />}
                {copiedLink ? 'Copied!' : 'Invite Link'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpenJoinLeague}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition-colors"
          >
            <LogIn size={15} />
            Join
          </button>

          <button
            type="button"
            onClick={onOpenCreateLeague}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black text-sm font-bold transition-colors"
          >
            <PlusCircle size={15} />
            New League
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Leaderboard */}
        <section className="lg:col-span-5 squircle bg-[#12121d] border border-white/10 p-6">
          <div className="mb-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy size={18} className="text-[#c8ff00]" />
                <h3 className="font-display text-xl font-extrabold text-white">Leaderboard</h3>
              </div>
              <button
                type="button"
                onClick={() => setRulesOpen((prev) => !prev)}
                aria-expanded={rulesOpen}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold transition-colors ${
                  rulesOpen
                    ? 'bg-[#c8ff00]/15 border-[#c8ff00]/40 text-[#c8ff00]'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                }`}
              >
                <Info size={12} className="text-[#c8ff00]" />
                Rules
              </button>
            </div>
            <p className="text-xs font-mono-receipt text-slate-400 mt-1">
              Lone Wolf +1 · Late {latePenaltyValue === 0 ? '0' : `−${Math.abs(latePenaltyValue)}`}
            </p>
            {rulesOpen && (
              <div className="mt-3 p-3.5 rounded-xl bg-black/40 border border-white/15 space-y-2 text-xs text-slate-300 leading-relaxed">
                <p>
                  <span className="font-bold text-amber-300">Lone Wolf (+1 pt):</span> Only for a completely unique hit. Similar calls about the same outcome, even with extra details, do not qualify. The host decides disputes.
                </p>
                <p>
                  <span className="font-bold text-rose-300">Too Obvious veto:</span> A majority of other players can veto an unscored pick up to 5 Jan 2027 (0 pts, credits refunded). After 1 Jan, you get a 5-day grace window to replace it free.
                </p>
                <p>
                  <span className="font-bold text-slate-100">
                    Late penalty ({latePenaltyValue === 0 ? '0 pts' : `−${Math.abs(latePenaltyValue)} ${Math.abs(latePenaltyValue) === 1 ? 'pt' : 'pts'}`}):
                  </span>{' '}
                  Default deduction for submitting your first pick after 1 Jan. Host can unlock slips or change the deduction in settings.
                </p>
                <p>
                  <span className="font-bold text-emerald-300">Honour system scoring:</span> Players can mark their own picks, and the host can override outcomes anytime.
                </p>
                {onOpenOnboarding && (
                  <button
                    type="button"
                    onClick={onOpenOnboarding}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#c8ff00] hover:underline"
                  >
                    <Info size={12} /> Replay quick intro
                  </button>
                )}
              </div>
            )}
          </div>

          <ol className="space-y-2.5">
            {rankedMembers.map((member) => {
              const isMe = member.uid === currentUser.uid;
              return (
                <li
                  key={member.uid}
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-colors ${
                    isMe
                      ? 'bg-[#c8ff00]/10 border-[#c8ff00]/40'
                      : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 shrink-0 text-center font-mono-receipt font-extrabold text-xs sm:text-sm text-slate-400 tabular-nums whitespace-nowrap">
                      {member.isTied ? `=#${member.rank}` : `#${member.rank}`}
                    </span>
                    <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-lg shrink-0">
                      {member.avatarEmoji || '⚡'}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white truncate">{member.displayName}</span>
                        {isMe && (
                          <span className="text-[10px] font-mono-receipt uppercase px-1.5 py-0.5 rounded bg-[#c8ff00] text-black font-bold">
                            You
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400">
                        {member.score.hits} {member.score.hits === 1 ? 'hit' : 'hits'} · {member.score.pending} pending · {member.score.count} {member.score.count === 1 ? 'pick' : 'picks'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="font-mono-receipt text-lg font-extrabold text-[#c8ff00] leading-none">
                        {member.score.total}
                      </div>
                      <div className="text-[10px] uppercase text-slate-500">
                        {Math.abs(member.score.total) === 1 ? 'pt' : 'pts'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenMemberReceipt(member)}
                      aria-label={`View ${member.displayName}'s receipt card`}
                      title="View Receipt Card"
                      className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white transition-colors"
                    >
                      <Receipt size={16} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
          <Awards members={members} predictions={predictions} penalty={latePenaltyValue}/>
        </section>

        {/* League Predictions Feed */}
        <section className="lg:col-span-7 squircle bg-[#12121d] border border-white/10 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="font-display text-xl font-extrabold text-white">
              Everyone&apos;s 2027 Calls
            </h3>
            <select
              aria-label="Filter by member"
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              className="text-base sm:text-xs font-semibold px-3 py-1.5 rounded-xl bg-black/40 border border-white/15 text-slate-200 focus:outline-none focus:border-[#c8ff00]"
            >
              <option value="all">All Players</option>
              {members.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.avatarEmoji} {m.displayName}
                </option>
              ))}
            </select>
          </div>

          {/* Emoji Category Filter Bar with right-edge scroll fade */}
          <div className="relative mb-3">
            <div className="no-scrollbar flex gap-2 overflow-x-auto snap-x pb-2 pr-8">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`snap-start shrink-0 min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-white text-black border-white'
                    : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                }`}
              >
                All ({predictions.length})
              </button>
              {CATEGORIES.filter((cat) => (categoryCounts.get(cat.id) || 0) > 0 || categoryFilter === cat.id).map((cat) => {
                const count = categoryCounts.get(cat.id) || 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`snap-start shrink-0 min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                      categoryFilter === cat.id
                        ? 'bg-[#c8ff00] text-black border-[#c8ff00]'
                        : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {cat.emoji} {cat.label} ({count})
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#12121d] to-transparent"
            />
          </div>

          {memberCount > 1 && vetoWindowActive && (
            <p className="text-[11px] text-slate-400 mb-3">
              Tap <span className="font-semibold text-slate-200">Too Obvious</span> to vote to veto ({vetoThreshold} {vetoThreshold === 1 ? 'vote' : 'votes'} needed · closes after 5 Jan · credits refunded).
            </p>
          )}

          {filteredPredictions.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">
              No predictions match this filter yet.
            </p>
          ) : (
            <ul className="space-y-3">
              {filteredPredictions.map((pred) => {
                const tierInfo = CONFIDENCE_TIERS[pred.tier] || CONFIDENCE_TIERS.safe;
                const canScore = isHost || pred.uid === currentUser.uid;
                const isAuthor = pred.uid === currentUser.uid;
                const vetoUids = Array.isArray(pred.vetoUids) ? pred.vetoUids : [];
                const hasVotedVeto = vetoUids.includes(currentUser.uid);
                const vetoed = isPredictionVetoed(pred, memberCount);
                const canVoteVeto = !isAuthor && memberCount > 1 && isVetoWindowOpen(pred);
                const earned = getPredictionPoints(pred, memberCount);
                const displayAuthor = memberNameByUid.get(pred.uid) || pred.authorName;

                return (
                  <li
                    key={pred.id}
                    className={`p-4 rounded-2xl border space-y-3 ${
                      vetoed
                        ? 'bg-rose-500/5 border-rose-500/30 opacity-80'
                        : 'bg-white/[0.03] border-white/10'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-lg shrink-0">
                        {pred.emoji}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-1">
                          <span className="font-bold text-white">{displayAuthor}</span>
                          <span>·</span>
                          <span className="font-mono-receipt text-[#c8ff00]">
                            {tierInfo.label} ({tierInfo.badge})
                          </span>
                          {vetoed ? (
                            <span className="inline-flex items-center gap-1 font-mono-receipt font-bold text-rose-400">
                              <Ban size={12} /> Vetoed · Credits refunded
                            </span>
                          ) : (
                            earned > 0 && (
                              <span className="font-mono-receipt font-bold text-emerald-400">
                                +{earned} earned
                              </span>
                            )
                          )}
                        </div>
                        <p
                          className={`text-sm sm:text-base leading-snug ${
                            vetoed ? 'line-through text-slate-400' : 'text-slate-100'
                          }`}
                        >
                          {pred.text}
                        </p>

                        {/* Hype / Roast Reactions */}
                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          {REACTION_TYPES.map((r) => {
                            const uids = Array.isArray(pred.reactions?.[r.id]) ? pred.reactions[r.id] : [];
                            const active = uids.includes(currentUser.uid);
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => onToggleReaction?.(pred, r.id)}
                                aria-pressed={active}
                                title={r.label}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                                  active
                                    ? 'bg-[#c8ff00]/20 border-[#c8ff00]/60 text-[#c8ff00]'
                                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
                                }`}
                              >
                                <span aria-hidden="true">{r.emoji}</span>
                                {uids.length > 0 && (
                                  <span className="font-mono-receipt text-[11px]">{uids.length}</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Scoring & Veto Action Bar */}
                    {((canScore && !vetoed) || canVoteVeto) && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/5">
                        {canScore && !vetoed && (
                          <>
                            <span className="text-[11px] uppercase tracking-wider text-slate-500 mr-1">
                              Outcome:
                            </span>
                            <button
                              type="button"
                              onClick={() => cycleStatus(pred, 'hit')}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                                pred.status === 'hit'
                                  ? 'bg-emerald-500 text-black'
                                  : 'bg-white/5 text-slate-300 hover:bg-emerald-500/20'
                              }`}
                            >
                              <CheckCircle2 size={13} /> Hit
                            </button>
                            <button
                              type="button"
                              onClick={() => cycleStatus(pred, 'missed')}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                                pred.status === 'missed'
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-white/5 text-slate-300 hover:bg-rose-500/20'
                              }`}
                            >
                              <XCircle size={13} /> Missed
                            </button>
                            <button
                              type="button"
                              onClick={() => cycleStatus(pred, 'pending')}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                                pred.status === 'pending'
                                  ? 'bg-slate-200 text-black'
                                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
                              }`}
                            >
                              <Clock size={13} /> Pending
                            </button>

                            {pred.status === 'hit' && (
                              <button
                                type="button"
                                onClick={() => toggleLoneWolf(pred)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                                  pred.loneWolf
                                    ? 'bg-amber-400 text-black'
                                    : 'bg-white/5 text-amber-300 border border-amber-400/30 hover:bg-amber-400/15'
                                }`}
                              >
                                <Flame size={13} /> Lone Wolf +1
                              </button>
                            )}
                          </>
                        )}

                        {canVoteVeto && (
                          <button
                            type="button"
                            onClick={() => onToggleVeto?.(pred)}
                            aria-pressed={hasVotedVeto}
                            title={`Majority (${vetoThreshold}) vetoes this pick as too obvious (closes after 5 Jan)`}
                            className={`ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                              vetoed
                                ? 'bg-rose-500/30 text-rose-200 border border-rose-500/60'
                                : hasVotedVeto
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                                : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-rose-500/15 hover:text-rose-200'
                            }`}
                          >
                            <Ban size={13} />
                            {vetoed
                              ? 'Vetoed'
                              : hasVotedVeto
                              ? 'Veto voted'
                              : 'Too Obvious'}
                            <span className="font-mono-receipt text-[11px] opacity-80">
                              ({vetoUids.length}/{vetoThreshold})
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Host League Settings Modal */}
      <ModernDialog
        open={settingsOpen}
        onClose={() => {
          if (!savingSettings && !membershipBusy) {
            setSettingsOpen(false);
            setConfirmDeleteLeague(false);
          }
        }}
        title="League Settings"
        subtitle="Host controls for your 2027 league name, lock status, and late penalty."
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div>
            <label htmlFor="settings-league-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              League Name
            </label>
            <input
              id="settings-league-name"
              type="text"
              required
              maxLength={60}
              value={editLeagueName}
              onChange={(e) => setEditLeagueName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#c8ff00]"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-black/35 border border-white/10 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white flex items-center gap-1.5">
                {editUnlocked ? (
                  <Unlock size={14} className="text-amber-300" />
                ) : (
                  <Lock size={14} className="text-[#c8ff00]" />
                )}
                {editUnlocked ? 'Slips manually unlocked' : 'Auto-lock at 1 Jan deadline'}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {editUnlocked
                  ? 'Players can still add or edit picks after 1 Jan.'
                  : 'Picks lock automatically on 1 Jan 2027 (5-day veto grace still applies).'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditUnlocked((prev) => !prev)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                editUnlocked
                  ? 'bg-amber-400 text-black border-amber-300'
                  : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
              }`}
            >
              {editUnlocked ? 'Re-lock' : 'Unlock'}
            </button>
          </div>

          <div>
            <label htmlFor="settings-late-penalty" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Late Lock-In Deduction
            </label>
            <select
              id="settings-late-penalty"
              value={editLatePenalty}
              onChange={(e) => setEditLatePenalty(Number(e.target.value))}
              className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-base sm:text-sm text-white focus:outline-none focus:border-[#c8ff00]"
            >
              <option value={0}>0 pts (no deduction)</option>
              <option value={-1}>−1 pt (default)</option>
              <option value={-2}>−2 pts</option>
              <option value={-3}>−3 pts</option>
              <option value={-4}>−4 pts</option>
              <option value={-5}>−5 pts</option>
              <option value={-10}>−10 pts (harsh!)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={savingSettings || membershipBusy || !editLeagueName.trim()}
            className="w-full py-3 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] disabled:opacity-50 text-black font-display font-extrabold text-sm"
          >
            {savingSettings ? 'Saving...' : 'Save Settings'}
          </button>
        </form>

        {isHost && onDeleteLeague && league?.id && (
          <div className="mt-5 pt-4 border-t border-white/10">
            {confirmDeleteLeague ? (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/35 space-y-3">
                <p className="text-xs text-rose-100 leading-relaxed">
                  Permanently delete <span className="font-bold text-white">{league.name}</span> and all picks inside it? This cannot be undone.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={membershipBusy}
                    onClick={() => setConfirmDeleteLeague(false)}
                    className="flex-1 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={membershipBusy}
                    onClick={async () => {
                      setMembershipBusy(true);
                      try {
                        await onDeleteLeague(league.id);
                        setConfirmDeleteLeague(false);
                        setSettingsOpen(false);
                      } catch {
                        // Error toast handled by parent
                      } finally {
                        setMembershipBusy(false);
                      }
                    }}
                    className="flex-1 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-xs font-extrabold text-white"
                  >
                    {membershipBusy ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteLeague(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/35 text-xs font-semibold text-rose-300 transition-colors"
              >
                <Trash2 size={13} />
                Delete league
              </button>
            )}
          </div>
        )}
      </ModernDialog>

      {/* Non-host Leave League Confirmation Modal */}
      <ModernDialog
        open={leaveConfirmOpen}
        onClose={() => {
          if (!membershipBusy) setLeaveConfirmOpen(false);
        }}
        title={`Leave ${league?.name || 'league'}?`}
        subtitle="Your picks in this league will be removed."
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-300 leading-relaxed">
            You can rejoin anytime with invite code <span className="font-mono-receipt font-bold text-[#c8ff00]">{league?.code}</span>, though any removed picks would need to be re-added.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={membershipBusy}
              onClick={() => setLeaveConfirmOpen(false)}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-bold text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={membershipBusy}
              onClick={async () => {
                setMembershipBusy(true);
                try {
                  await onLeaveLeague?.(league.id);
                  setLeaveConfirmOpen(false);
                } catch {
                  // Error toast handled by parent
                } finally {
                  setMembershipBusy(false);
                }
              }}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white font-display font-extrabold text-sm"
            >
              {membershipBusy ? 'Leaving...' : 'Leave League'}
            </button>
          </div>
        </div>
      </ModernDialog>

      {/* One-time Self-Scoring Notice Modal */}
      <ModernDialog
        open={Boolean(pendingSelfScore)}
        onClose={() => setPendingSelfScore(null)}
        title="Heads up — honour system!"
        subtitle="A quick note before you mark your own prediction."
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-300 leading-relaxed">
            You can mark your own picks as <span className="font-bold text-white">Hit</span>, <span className="font-bold text-white">Missed</span>, or <span className="font-bold text-amber-300">Lone Wolf (+1 for a completely unique hit)</span>, and your league host can override any outcome if it gets a bit cheeky.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPendingSelfScore(null)}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-bold text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmSelfScoreNotice}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm"
            >
              Got it, mark it
            </button>
          </div>
        </div>
      </ModernDialog>
    </div>
  );
}
