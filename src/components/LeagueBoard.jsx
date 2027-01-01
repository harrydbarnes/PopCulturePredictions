import {History} from './Activity'
import {Outcomes,StatusFilter} from './Outcomes'
import {isBefore2027Lock, getUsedCredits, MAX_SLIP_CREDITS, matchesStatus} from '../lib/scoring'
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

export default function LeagueBoard({
  previousRanks = {}, jump, onJumpDone,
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
  const [inviteOpen, setInviteOpen] = useState(false);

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
  const scoringOpen = !isBefore2027Lock()
  const [status,setStatus]=useState('all');

  useEffect(() => {
    setCategoryFilter('all');
    setMemberFilter('all');setStatus('all');
    setInviteOpen(false);
  }, [league?.id]);

  useEffect(()=>{
    if (!jump) return;
    if(jump.target !== 'standings' && [categoryFilter,memberFilter,status].some(v=>v!=='all')){
      setCategoryFilter('all');setMemberFilter('all');setStatus('all')
      return
    }
    const frame=requestAnimationFrame(()=>{
      const target=document.getElementById(jump.target)
      if(target){
        target.focus({preventScroll:true})
        target.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
      }
      onJumpDone()
    })
    return ()=>cancelAnimationFrame(frame)
  },[jump,categoryFilter,memberFilter,status,onJumpDone])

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

  const me=rankedMembers.find(m=>m.uid===currentUser.uid)
  const above=rankedMembers.filter(m=>m.rank<me?.rank).at(-1)
  const gap=above ? above.score.total-me.score.total+1 : 0
  const leagueHasResults = rankedMembers.some(
    (m) => m.score.hits > 0 || m.score.missed > 0
  );
  const showSlipBar = scoringOpen && leagueHasResults;

  const categoryCounts = useMemo(() => {
    const counts = new Map();
    for (const p of predictions) {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    return counts;
  }, [predictions]);

  const filteredPredictions = useMemo(() => {
    return predictions.filter((p) => {
      if(!matchesStatus(p,status,memberCount))return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (memberFilter !== 'all' && p.uid !== memberFilter) return false;
      return true;
    });
  }, [predictions, categoryFilter, memberFilter,status,memberCount]);

  const handleToggleMemberFilter = (uid, { scroll = false } = {}) => {
    const next = memberFilter === uid ? 'all' : uid;
    setMemberFilter(next);
    if (next !== 'all') {
      setCategoryFilter('all');
      setStatus('all');
      if (scroll) {
        requestAnimationFrame(() => {
          const el = document.getElementById('league-calls');
          if (!el) return;
          const rect = el.getBoundingClientRect();
          if (rect.top < 0 || rect.top > window.innerHeight * 0.65) {
            el.scrollIntoView({
              block: 'start',
              behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            });
          }
        });
      }
    }
  };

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
        text: `${currentUser.displayName} invites you to ${league.name} · PopCulture 2027. 12 credits. Make your predictions! Code: ${league.code}`,
        url: getInviteUrl(),
      });
    } catch (e) {
      if(e.name!=='AbortError')onNotify?.('Sharing unavailable. Tap Copy link to copy it.','error')
    }
  };

  return (
    <div className="league-panel space-y-6 content-arrive">
      {/* League Header Banner */}
      <section className="squircle bg-gradient-to-r from-[#161627] via-[#1b142c] to-[#121a2a] border border-white/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono-receipt uppercase tracking-wider text-[#c8ff00]">
            <span className="inline-flex items-center gap-1.5">
              <Users size={13} aria-hidden="true" />
              {members.length} {members.length === 1 ? 'Player' : 'Players'}
            </span>
            {league?.code && (
              <>
                <span className="text-white/25" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  title="Copy invite code"
                  className="inline-flex items-center gap-1 rounded text-slate-300 hover:text-[#c8ff00] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00]"
                >
                  <span className="text-slate-400 font-normal">Code</span>
                  <span className="invite-code font-bold text-[#c8ff00]">{league.code}</span>
                  {copiedCode ? (
                    <Check size={12} className="text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy size={12} className="text-slate-400" aria-hidden="true" />
                  )}
                </button>
              </>
            )}
            {scoringOpen && league?.unlocked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold">
                <Unlock size={10} /> Unlocked
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between sm:justify-start gap-2">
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
              <h2 className="font-display text-lg sm:text-2xl leading-snug font-extrabold text-white break-words min-w-0">
                {league?.name || '2027 League'}
              </h2>
            )}
            {isHost && onUpdateLeague && (
              <button
                type="button"
                onClick={openHostSettings}
                aria-label="League settings"
                title="League settings"
                className="shrink-0 p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00]"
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
                className="shrink-0 p-2 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00]"
              >
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {league?.code && (
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00]"
            >
              <Share2 size={15} aria-hidden="true" />
              Share
            </button>
          )}

          <button
            type="button"
            onClick={onOpenJoinLeague}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00]"
          >
            <LogIn size={15} aria-hidden="true" />
            Join
          </button>

          <button
            type="button"
            onClick={onOpenCreateLeague}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-semibold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00]"
          >
            <PlusCircle size={15} aria-hidden="true" />
            New
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Leaderboard */}
        <section id="standings" tabIndex={-1} className="lg:col-span-5 squircle bg-[#12121d] border border-white/10 p-6">
          <div className="mb-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy size={18} className="text-[#c8ff00]" />
                <h3 className="font-display text-xl font-extrabold text-white">{scoringOpen ? 'Leaderboard' : 'Players'}</h3>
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
                {vetoWindowActive && <p>
                  <span className="font-bold text-rose-300">Too Obvious veto:</span> A majority of other players can veto a pick, even if scored, up to 5 Jan 2027 (0 pts, credits refunded). After lock, unused refunds are available for up to five days from the veto.
                </p>}
                <p>
                  <span className="font-bold text-slate-100">
                    Late penalty ({latePenaltyValue === 0 ? '0 pts' : `−${Math.abs(latePenaltyValue)} ${Math.abs(latePenaltyValue) === 1 ? 'pt' : 'pts'}`}):
                  </span>{' '}
                  Applies if your first pick is on or after 1 January. The host can change the deduction in settings.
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

          {scoringOpen && above && <p className="mb-3 text-sm text-slate-300"><b className="text-[#c8ff00]">{gap} {gap===1?'point':'points'}</b> to beat {above.displayName} on points.</p>}
          {scoringOpen && rankedMembers.some(m=>previousRanks[m.uid] && previousRanks[m.uid]!==m.rank) && <p className="text-xs text-slate-400 mb-2">Arrows show places moved since your last visit.</p>}
          {members.length > 1 && (
            <p className="text-xs text-slate-400 mb-2.5">Tap a player to view their picks.</p>
          )}
          <ol className="space-y-2.5">
            {rankedMembers.map((member) => {
              const delta=(previousRanks[member.uid]||member.rank)-member.rank
              const isMe = member.uid === currentUser.uid;
              const isFiltered = memberFilter === member.uid;
              return (
                <li
                  key={member.uid}
                  className={`flex items-center justify-between gap-2.5 p-3.5 rounded-2xl border transition-colors ${
                    isFiltered
                      ? 'bg-[#c8ff00]/15 border-[#c8ff00]/70'
                      : isMe
                      ? 'bg-[#c8ff00]/10 border-[#c8ff00]/40'
                      : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleMemberFilter(member.uid, { scroll: true })}
                    aria-pressed={isFiltered}
                    title={isFiltered ? 'Show all players' : `Show ${member.displayName}'s picks`}
                    className="group flex-1 min-w-0 flex items-center justify-between gap-3 text-left rounded-xl p-1 -m-1 hover:bg-white/[0.04] motion-safe:active:scale-[0.99] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00]"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      {scoringOpen && <span className="w-9 shrink-0 text-center font-mono-receipt font-extrabold text-xs sm:text-sm text-slate-400 tabular-nums whitespace-nowrap">
                        {member.isTied ? `=#${member.rank}` : `#${member.rank}`}
                        {!!delta&&<span className={delta>0?'block text-[#c8ff00]':'block text-rose-400'} aria-label={(delta>0?'Up ':'Down ')+Math.abs(delta)}>{delta>0?'↑':'↓'}{Math.abs(delta)}</span>}
                      </span>}
                      <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-lg shrink-0">
                        {member.avatarEmoji || '⚡'}
                      </span>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className={`font-bold truncate transition-colors group-hover:text-[#c8ff00] group-hover:underline ${isFiltered ? 'text-[#c8ff00]' : 'text-white'}`}>
                            {member.displayName}
                          </span>
                          {isMe && (
                            <span className="text-[10px] font-mono-receipt uppercase px-1.5 py-0.5 rounded bg-[#c8ff00] text-black font-bold shrink-0">
                              You
                            </span>
                          )}
                        </div>
                        {showSlipBar && (
                          <div className="flex items-center gap-[3px] w-full" aria-hidden="true">
                            {member.score.count === 0 ? (
                              <span className="h-1.5 flex-1 rounded-full bg-slate-400/15" />
                            ) : (
                              <>
                                {Array.from({ length: member.score.hits }).map((_, i) => (
                                  <span key={`h-${i}`} className="h-1.5 flex-1 min-w-0 rounded-full bg-emerald-400" />
                                ))}
                                {Array.from({ length: member.score.missed }).map((_, i) => (
                                  <span key={`m-${i}`} className="h-1.5 flex-1 min-w-0 rounded-full bg-rose-400" />
                                ))}
                                {Array.from({ length: member.score.pending }).map((_, i) => (
                                  <span key={`p-${i}`} className="h-1.5 flex-1 min-w-0 rounded-full bg-slate-400/30" />
                                ))}
                              </>
                            )}
                          </div>
                        )}
                        <p className="text-xs text-slate-400 tabular-nums leading-tight truncate">
                          <span className="whitespace-nowrap">
                            {member.score.count} {member.score.count === 1 ? 'pick' : 'picks'}
                          </span>
                          {showSlipBar && (member.score.hits > 0 || member.score.missed > 0) && (
                            <>
                              {' · '}
                              <span>
                                {member.score.hits}/{member.score.count} hit
                              </span>
                              <span className="sr-only">
                                {`, ${member.score.missed} missed, ${member.score.pending} pending`}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className={`${scoringOpen ? 'w-11' : ''} text-right shrink-0`}>
                      <div className="font-mono-receipt text-lg font-extrabold text-[#c8ff00] leading-none tabular-nums">
                        {scoringOpen ? member.score.total : getUsedCredits(predictions, member.uid, memberCount) + '/' + MAX_SLIP_CREDITS}
                      </div>
                      <div className="text-[10px] uppercase text-slate-500">
                        {!scoringOpen ? 'credits spent' : Math.abs(member.score.total) === 1 ? 'pt' : 'pts'}
                      </div>
                    </div>
                    <span className="sr-only">
                      {isFiltered ? ' (showing picks, press to show all players)' : ' (view picks)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenMemberReceipt(member)}
                    aria-label={`View ${member.displayName}'s receipt card`}
                    title="View Receipt Card"
                    className="shrink-0 p-2 rounded-xl bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00]"
                  >
                    <Receipt size={16} />
                  </button>
                </li>
              );
            })}
          </ol>
          {showSlipBar && (
            <div className="flex items-center justify-center gap-4 pt-3 text-xs text-slate-400" aria-hidden="true">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-1.5 rounded-full bg-emerald-400" />
                Hit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-1.5 rounded-full bg-rose-400" />
                Missed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-1.5 rounded-full bg-slate-400/30" />
                Pending
              </span>
            </div>
          )}
          {scoringOpen && <Awards members={members} predictions={predictions} penalty={latePenaltyValue}/>}
        </section>

        {/* League Predictions Feed */}
        <section id="league-calls" className="lg:col-span-7 squircle bg-[#12121d] border border-white/10 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="font-display text-xl font-extrabold text-white">
              Everyone&apos;s 2027 Calls
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {memberFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setMemberFilter('all')}
                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-full bg-[#c8ff00]/15 border border-[#c8ff00]/40 text-xs font-bold text-[#c8ff00] hover:bg-[#c8ff00]/25 transition-colors"
                >
                  Show all
                  <span aria-hidden="true">×</span>
                </button>
              )}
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

          {scoringOpen && <StatusFilter value={status} onChange={setStatus}/>}
          {filteredPredictions.length === 0 ? (
            <div className="text-center py-8 space-y-2.5">
              <p className="text-sm text-slate-400">
                No predictions match this filter yet.
              </p>
              {(memberFilter !== 'all' || categoryFilter !== 'all' || status !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setMemberFilter('all');
                    setCategoryFilter('all');
                    setStatus('all');
                  }}
                  className="inline-flex items-center px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-[#c8ff00] transition-colors"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredPredictions.map((pred) => {
                const tierInfo = CONFIDENCE_TIERS[pred.tier] || CONFIDENCE_TIERS.safe;
                const canScore = scoringOpen && (isHost || pred.uid === currentUser.uid);
                const isAuthor = pred.uid === currentUser.uid;
                const vetoUids = Array.isArray(pred.vetoUids) ? pred.vetoUids : [];
                const hasVotedVeto = vetoUids.includes(currentUser.uid);
                const vetoed = isPredictionVetoed(pred, memberCount);
                const canVoteVeto = !vetoed && !isAuthor && memberCount > 1 && isVetoWindowOpen(pred);
                const earned = getPredictionPoints(pred, memberCount);
                const displayAuthor = memberNameByUid.get(pred.uid) || pred.authorName;

                return (
                  <li
                    id={'call-'+pred.id} tabIndex={-1}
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
                          <button
                            type="button"
                            onClick={() => handleToggleMemberFilter(pred.uid, { scroll: true })}
                            aria-pressed={memberFilter === pred.uid}
                            title={memberFilter === pred.uid ? 'Show all players' : `Show only ${displayAuthor}'s picks`}
                            className={`font-bold text-left rounded-sm transition-colors hover:text-[#c8ff00] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00] ${
                              memberFilter === pred.uid ? 'text-[#c8ff00] underline' : 'text-white'
                            }`}
                          >
                            {displayAuthor}
                          </button>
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

                        <History pred={pred} members={members}/>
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
                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/5">
                        {canScore&&!vetoed&&<Outcomes isHost={isHost} pred={pred} update={onUpdatePrediction}/>}
                        {canVoteVeto && (
                          <button
                            type="button"
                            onClick={() => onToggleVeto?.(pred)}
                            aria-pressed={hasVotedVeto}
                            title={`Majority (${vetoThreshold}) vetoes this pick as too obvious (closes after 5 Jan)`}
                            className={`ml-auto inline-flex items-center justify-center gap-1 sm:gap-1.5 min-h-[34px] px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold leading-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00] ${
                              vetoed
                                ? 'bg-rose-500/30 text-rose-200 border border-rose-500/60'
                                : hasVotedVeto
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                                : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-rose-500/15 hover:text-rose-200'
                            }`}
                          >
                            <Ban size={13} className="shrink-0" aria-hidden="true" />
                            <span className="btn-label-trim">
                              {vetoed
                                ? 'Vetoed'
                                : hasVotedVeto
                                ? 'You voted'
                                : 'Too Obvious'}
                            </span>
                            <span className="btn-label-trim font-mono-receipt text-[11px] opacity-80">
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
        subtitle="Manage your league settings."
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

          {scoringOpen && <div className="p-3.5 rounded-xl bg-black/35 border border-white/10 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white flex items-center gap-1.5">
                {editUnlocked ? (
                  <Unlock size={14} className="text-amber-300" />
                ) : (
                  <Lock size={14} className="text-[#c8ff00]" />
                )}
                {editUnlocked ? 'Slips manually unlocked' : 'Slips locked'}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {editUnlocked
                  ? 'Players can still add or edit picks after 1 Jan.'
                  : 'Late entries and eligible veto replacements are still allowed.'}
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
          </div>}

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

      {/* Share / Invite Modal */}
      <ModernDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={`Invite to ${league?.name || 'league'}`}
        subtitle="Send the invite link or code to your group chat."
      >
        <div className="space-y-3">
          {league?.code && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-black/40 border border-white/15">
              <div>
                <div className="text-[11px] font-mono-receipt uppercase tracking-wider text-slate-400">
                  Invite code
                </div>
                <div className="font-mono-receipt text-2xl font-extrabold tracking-widest text-[#c8ff00] leading-tight">
                  {league.code}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition-colors"
              >
                {copiedCode ? <Check size={14} className="text-emerald-400" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copiedCode ? 'Copied' : 'Copy code'}
              </button>
            </div>
          )}

          {canNativeShare && (
            <button
              type="button"
              onClick={handleShareInviteLink}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm transition-colors"
            >
              <Share2 size={16} aria-hidden="true" />
              Share invite link
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyInviteLink}
            className={`w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold transition-colors ${
              canNativeShare
                ? 'bg-white/5 hover:bg-white/10 border border-white/10 text-white'
                : 'bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold'
            }`}
          >
            {copiedLink ? <Check size={16} className="text-emerald-400" aria-hidden="true" /> : <Link2 size={16} className={canNativeShare ? 'text-[#c8ff00]' : ''} aria-hidden="true" />}
            {copiedLink ? 'Link copied!' : 'Copy invite link'}
          </button>
        </div>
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

    </div>
  );
}
