import React, { useMemo, useState } from 'react';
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
} from 'lucide-react';
import {
  CATEGORIES,
  CONFIDENCE_TIERS,
  REACTION_TYPES,
  calculateMemberScore,
  getPredictionPoints,
  getVetoThreshold,
  isPredictionVetoed,
} from '../lib/scoring';

export default function LeagueBoard({
  league,
  leagues = [],
  onSelectLeague,
  members,
  predictions,
  currentUser,
  onUpdatePrediction,
  onToggleVeto,
  onToggleReaction,
  onOpenMemberReceipt,
  onOpenCreateLeague,
  onOpenJoinLeague,
  onNotify,
}) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');

  const isHost = league?.createdBy === currentUser?.uid;
  const memberCount = members.length;
  const vetoThreshold = getVetoThreshold(memberCount);

  const memberNameByUid = useMemo(() => {
    const map = new Map();
    members.forEach((m) => map.set(m.uid, m.displayName));
    return map;
  }, [members]);

  const rankedMembers = useMemo(() => {
    return members
      .map((member) => ({
        ...member,
        score: calculateMemberScore(member, predictions, memberCount),
      }))
      .sort((a, b) => b.score.total - a.score.total || b.score.hits - a.score.hits);
  }, [members, predictions, memberCount]);

  const filteredPredictions = useMemo(() => {
    return predictions.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (memberFilter !== 'all' && p.uid !== memberFilter) return false;
      return true;
    });
  }, [predictions, categoryFilter, memberFilter]);

  const handleCopyCode = async () => {
    if (!league?.code) return;
    try {
      await navigator.clipboard.writeText(league.code);
      setCopiedCode(true);
      onNotify?.(`Copied league code ${league.code}`);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyInviteLink = async () => {
    if (!league?.code) return;
    const url = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(league.code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onNotify?.('Copied invite link! Send it to your group chat.');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const cycleStatus = (pred, nextStatus) => {
    onUpdatePrediction(pred.id, {
      status: nextStatus,
      loneWolf: nextStatus === 'hit' ? pred.loneWolf : false,
    });
  };

  const toggleLoneWolf = (pred) => {
    if (pred.status !== 'hit') return;
    onUpdatePrediction(pred.id, { loneWolf: !pred.loneWolf });
  };

  return (
    <div className="space-y-6">
      {/* League Header Banner */}
      <section className="squircle bg-gradient-to-r from-[#161627] via-[#1b142c] to-[#121a2a] border border-white/10 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-mono-receipt uppercase tracking-widest text-[#c8ff00]">
            <Users size={14} />
            Active 2027 League ({members.length} Players)
          </div>
          {leagues.length > 1 && onSelectLeague ? (
            <div className="mt-1.5 flex items-center gap-2">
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
            </div>
          ) : (
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1 truncate">
              {league?.name || '2027 League'}
            </h2>
          )}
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
            <div className="flex items-center gap-2">
              <Trophy size={18} className="text-[#c8ff00]" />
              <h3 className="font-display text-xl font-extrabold text-white">Leaderboard</h3>
            </div>
            <p className="text-xs font-mono-receipt text-slate-400 mt-1">
              Early Lock +1 · Lone Wolf +2
            </p>
          </div>

          <ol className="space-y-2.5">
            {rankedMembers.map((member, index) => {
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
                    <span className="w-7 text-center font-mono-receipt font-extrabold text-sm text-slate-400">
                      #{index + 1}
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
                        {member.score.hits} hits · {member.score.pending} pending · {member.score.count} picks
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="font-mono-receipt text-lg font-extrabold text-[#c8ff00] leading-none">
                        {member.score.total}
                      </div>
                      <div className="text-[10px] uppercase text-slate-500">pts</div>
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

          {/* Emoji Category Filter Bar */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto snap-x pb-2 mb-4">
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
            {CATEGORIES.map((cat) => (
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
                {cat.emoji} {cat.label}
              </button>
            ))}
          </div>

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
                              <Ban size={12} /> Vetoed · Too Obvious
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
                    {(canScore || (!isAuthor && memberCount > 1)) && (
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
                                <Flame size={13} /> Lone Wolf +2
                              </button>
                            )}
                          </>
                        )}

                        {!isAuthor && memberCount > 1 && (
                          <button
                            type="button"
                            onClick={() => onToggleVeto?.(pred)}
                            aria-pressed={hasVotedVeto}
                            title={`Majority (${vetoThreshold}) vetoes this pick as too obvious`}
                            className={`ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                              hasVotedVeto
                                ? 'bg-rose-500/25 text-rose-200 border border-rose-500/50'
                                : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-rose-500/15 hover:text-rose-200'
                            }`}
                          >
                            <Ban size={13} />
                            {hasVotedVeto ? 'Vetoed' : 'Too Obvious'}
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
    </div>
  );
}
