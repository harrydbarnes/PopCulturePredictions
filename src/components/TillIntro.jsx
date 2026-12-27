import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Flame,
  LogIn,
  PlusCircle,
  Sparkles,
  X,
  CheckCircle2,
  Receipt,
  Clock,
} from 'lucide-react';
import { attachDialogFallbacks, closeTopLayerDialog } from '../lib/modernUi';
import { CONFIDENCE_TIERS, MAX_SLIP_CREDITS } from '../lib/scoring';

const SLIDE_COUNT = 4;

const VETO_PLAYERS = [
  { name: 'Alex', emoji: '🦊' },
  { name: 'Sam', emoji: '😎' },
  { name: 'Jo', emoji: '🍿' },
];

const TIER_STYLES = {
  safe: {
    border: 'border-white/20',
    active: 'bg-[#c8ff00]/15 border-[#c8ff00] ring-1 ring-[#c8ff00]/40',
    badge: 'text-[#c8ff00]',
    bar: 'from-[#c8ff00] to-[#a3e635]',
    picks: 'Up to 12 picks',
  },
  bold: {
    border: 'border-[#c8ff00]/40',
    active: 'bg-amber-400/15 border-amber-300 ring-1 ring-amber-300/40',
    badge: 'text-amber-300',
    bar: 'from-[#c8ff00] to-amber-400',
    picks: 'Up to 6 picks',
  },
  wildcard: {
    border: 'border-[#ff3b6b]/45',
    active: 'bg-[#ff3b6b]/20 border-[#ff3b6b] ring-1 ring-[#ff3b6b]/40',
    badge: 'text-[#ff7096]',
    bar: 'from-amber-400 to-[#ff3b6b]',
    picks: 'Up to 4 picks',
  },
};

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function TillIntro({
  open = true,
  close,
  play,
  join,
  create,
  hasLeague = false,
  penalty = 0,
  welcomeLeagueName = '',
}) {
  const dialogRef = useRef(null);
  const trackRef = useRef(null);
  const closeRef = useRef(close);
  const titleId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedTierId, setSelectedTierId] = useState('bold');
  const [votes, setVotes] = useState(() => (prefersReducedMotion() ? VETO_PLAYERS.length : 0));
  const [announcement, setAnnouncement] = useState('');
  const settledIndexRef = useRef(0);
  const pendingTargetRef = useRef(null);
  const rafRef = useRef(0);
  const scrollTimerRef = useRef(null);

  useEffect(() => {
    closeRef.current = close;
  }, [close]);

  const selectedTier = CONFIDENCE_TIERS[selectedTierId] || CONFIDENCE_TIERS.bold;
  const selectedStyle = TIER_STYLES[selectedTier.id] || TIER_STYLES.bold;
  const remainingCredits = MAX_SLIP_CREDITS - selectedTier.cost;
  const spentScale = selectedTier.cost / MAX_SLIP_CREDITS;
  const absPenalty = Math.abs(penalty || 0);

  const getNearestSlideIndex = useCallback(() => {
    const track = trackRef.current;
    if (!track || !track.clientWidth) return 0;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    return Math.max(0, Math.min(SLIDE_COUNT - 1, idx));
  }, []);

  const resetVetoIfEntering = useCallback((nextIdx) => {
    if (nextIdx === 2) {
      setVotes(prefersReducedMotion() ? VETO_PLAYERS.length : 0);
    }
  }, []);

  const scrollToSlide = useCallback(
    (nextIndex, instant = false) => {
      const clamped = Math.max(0, Math.min(SLIDE_COUNT - 1, nextIndex));
      const track = trackRef.current;
      if (!track) return;
      pendingTargetRef.current = clamped;
      setActiveIndex(clamped);
      resetVetoIfEntering(clamped);
      const reduced = prefersReducedMotion();
      track.scrollTo({
        left: clamped * track.clientWidth,
        behavior: instant || reduced ? 'auto' : 'smooth',
      });
      if (instant || reduced) {
        pendingTargetRef.current = null;
        if (settledIndexRef.current !== clamped) {
          settledIndexRef.current = clamped;
          setAnnouncement(`Slide ${clamped + 1} of ${SLIDE_COUNT}`);
        }
      }
    },
    [resetVetoIfEntering]
  );

  // Native <dialog> listeners (uses ref so parent re-renders never rebind)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const detach = attachDialogFallbacks(dialog);
    const handleClose = () => closeRef.current?.();
    dialog.addEventListener('close', handleClose);
    return () => {
      detach();
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // Native <dialog> open/close lifecycle synced to open prop
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      settledIndexRef.current = 0;
      pendingTargetRef.current = null;
      try {
        dialog.showModal();
      } catch {
        // Ignore if already open or detached in an older WebView
      }
      requestAnimationFrame(() => {
        if (trackRef.current) {
          trackRef.current.scrollLeft = 0;
          trackRef.current.focus({ preventScroll: true });
        }
      });
    } else if (!open && dialog.open) {
      closeTopLayerDialog(dialog);
    }
  }, [open]);

  // Run the staggered 3-player veto vote when Slide 3 is active
  useEffect(() => {
    if (activeIndex !== 2 || prefersReducedMotion()) return undefined;
    const timers = [
      setTimeout(() => setVotes(1), 850),
      setTimeout(() => setVotes(2), 1550),
      setTimeout(() => setVotes(3), 2150),
    ];
    return () => timers.forEach(clearTimeout);
  }, [activeIndex]);

  // Track active slide via rAF scroll + scrollend (with debounced fallback)
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;

    const handleSettled = () => {
      const idx = getNearestSlideIndex();
      pendingTargetRef.current = null;
      setActiveIndex((prev) => {
        if (prev !== idx) resetVetoIfEntering(idx);
        return prev === idx ? prev : idx;
      });
      if (settledIndexRef.current !== idx) {
        settledIndexRef.current = idx;
        setAnnouncement(`Slide ${idx + 1} of ${SLIDE_COUNT}`);
      }
    };

    const supportsScrollEnd = 'onscrollend' in window;

    const onScroll = () => {
      if (pendingTargetRef.current === null && !rafRef.current) {
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = 0;
          const idx = getNearestSlideIndex();
          setActiveIndex((prev) => {
            if (prev !== idx) resetVetoIfEntering(idx);
            return prev === idx ? prev : idx;
          });
        });
      }
      if (!supportsScrollEnd) {
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = setTimeout(handleSettled, 120);
      }
    };

    track.addEventListener('scroll', onScroll, { passive: true });
    if (supportsScrollEnd) {
      track.addEventListener('scrollend', handleSettled);
    }

    return () => {
      track.removeEventListener('scroll', onScroll);
      if (supportsScrollEnd) {
        track.removeEventListener('scrollend', handleSettled);
      }
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, [getNearestSlideIndex, resetVetoIfEntering]);

  const dismissWith = (cb) => {
    if (dialogRef.current?.open) {
      closeTopLayerDialog(dialogRef.current);
    } else {
      close?.();
    }
    cb?.();
  };

  const slideLabels = ['Welcome', 'Credit budget', 'Fair play rules', 'Get started'];

  return (
    <dialog
      ref={dialogRef}
      {...{ closedby: 'any' }}
      className="modern-dialog max-h-[92dvh] overflow-y-auto overscroll-contain max-w-[min(94vw,28rem)]"
      aria-labelledby={titleId}
    >
      <div
        className="relative bg-gradient-to-b from-[#16162a] via-[#12121d] to-[#0e0e18] p-5 sm:p-6"
        role="region"
        aria-roledescription="carousel"
        aria-label="How PopCulture 2027 works (Option A preview)"
      >
        <h2 id={titleId} className="sr-only">
          How PopCulture 2027 works
        </h2>

        {/* Story Progress Markers + Preview badge + Skip */}
        <div className="flex items-center gap-3 mb-5">
          <nav className="flex-1 flex items-center gap-1.5" aria-label="Choose a slide">
            {slideLabels.map((label, idx) => {
              const isCurrent = idx === activeIndex;
              const isDone = idx < activeIndex;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => scrollToSlide(idx)}
                  aria-label={`Go to slide ${idx + 1}: ${label}`}
                  aria-current={isCurrent ? 'true' : undefined}
                  className="flex-1 py-2.5 -my-2.5 flex items-center group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c8ff00] rounded-full"
                >
                  <span
                    className={`block w-full rounded-full transition-all duration-300 ${
                      isCurrent
                        ? 'h-1.5 bg-[#c8ff00]'
                        : isDone
                        ? 'h-1 bg-[#c8ff00]/55 group-hover:bg-[#c8ff00]/80'
                        : 'h-1 bg-white/15 group-hover:bg-white/30'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          <span className="hidden min-[380px]:inline-flex items-center px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono-receipt uppercase tracking-wider text-slate-400">
            Preview
          </span>

          <button
            type="button"
            onClick={() => dismissWith()}
            aria-label="Skip intro"
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/5 hover:bg-white/15 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
          >
            Skip
            <X size={14} />
          </button>
        </div>

        {/* Scroll-Snap Slide Track */}
        <div
          ref={trackRef}
          tabIndex={0}
          role="group"
          aria-label="Intro slides"
          className="onboarding-track no-scrollbar -mx-1 px-1 outline-none"
        >
          {/* Slide 1: Welcome / Acid Lime Receipt + ON RECORD stamp */}
          <div
            role="group"
            aria-roledescription="slide"
            aria-label="1 of 4"
            className="onboarding-slide px-1 flex flex-col items-center text-center"
          >
            <div className="min-h-[208px] w-full flex items-center justify-center mb-4 relative">
              <div
                className="w-44 h-44 rounded-full bg-[#c8ff00]/12 blur-2xl absolute"
                aria-hidden="true"
              />
              <div className="ob-receipt-float relative w-48">
                <div className="feed-in rounded-2xl bg-[#c8ff00] text-[#09090f] p-3.5 shadow-[0_18px_40px_rgba(200,255,0,0.2)] text-left font-mono-receipt">
                  <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-widest opacity-80 border-b border-dashed border-black/25 pb-1.5 mb-2">
                    <span>2027 SLIP</span>
                    <span>#POP27X</span>
                  </div>
                  <div className="space-y-1.5 text-[10px] font-bold">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">🎵 Surprise album</span>
                      <span className="shrink-0">5pts</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">🎬 Oscars upset</span>
                      <span className="shrink-0">✓ +3</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 opacity-60">
                      <span className="truncate">⚽ Top 6 shock</span>
                      <span className="shrink-0">1pt</span>
                    </div>
                  </div>
                  <div className="mt-2.5 pt-1.5 border-t border-dashed border-black/25 flex justify-between text-[10px] font-extrabold">
                    <span>SCORE</span>
                    <span>3 PTS</span>
                  </div>
                </div>
                <b className="ink-mark ob-receipt-stamp absolute -bottom-3 -right-3">
                  ON RECORD
                </b>
              </div>
            </div>

            {welcomeLeagueName ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#c8ff00]/15 border border-[#c8ff00]/35 text-[11px] font-mono-receipt font-bold text-[#c8ff00] mb-2">
                <Sparkles size={12} /> Joined {welcomeLeagueName}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-receipt uppercase tracking-widest text-[#c8ff00] mb-2">
                <picture>
                  <source srcSet={`${import.meta.env.BASE_URL}icon-27-sm.webp`} type="image/webp" />
                  <img
                    src={`${import.meta.env.BASE_URL}icon-27-sm.webp`}
                    alt=""
                    width="18"
                    height="18"
                    className="rounded-md"
                  />
                </picture>
                PopCulture 2027
              </span>
            )}
            <h3 className="font-display text-2xl font-extrabold text-white leading-tight">
              {welcomeLeagueName ? `You're in!` : 'Predict. Compete. Keep the receipt.'}
            </h3>
            <p className="text-sm text-slate-300 mt-2 max-w-xs leading-relaxed">
              Call 2027&apos;s biggest moments, lock in before{' '}
              <span className="font-bold text-white whitespace-nowrap">1 Jan</span>, and settle the
              group chat debate once and for all.
            </p>
          </div>

          {/* Slide 2: Interactive 12-Credit Budget */}
          <div
            role="group"
            aria-roledescription="slide"
            aria-label="2 of 4"
            className="onboarding-slide px-1 flex flex-col items-center text-center"
          >
            <div className="min-h-[208px] w-full flex flex-col justify-center gap-3 px-1 mb-4">
              <div className="inline-flex self-center items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] text-slate-200 font-semibold">
                <span aria-hidden="true">🎸</span> Oasis release a new album
              </div>

              <div className="p-3.5 rounded-2xl bg-black/45 border border-white/10 text-left">
                <div className="flex items-center justify-between text-[11px] font-mono-receipt mb-2">
                  <span className="uppercase tracking-wider text-slate-400">
                    {selectedStyle.picks}
                  </span>
                  <span
                    className={`font-bold tabular-nums ${selectedStyle.badge}`}
                    aria-live="polite"
                  >
                    {remainingCredits} / {MAX_SLIP_CREDITS} left
                  </span>
                </div>
                <div className="relative h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full w-full rounded-full bg-gradient-to-r origin-left transition-transform duration-300 ease-out ${selectedStyle.bar}`}
                    style={{ transform: `scaleX(${spentScale})` }}
                  />
                </div>
                <p className="mt-2 text-[10px] font-mono-receipt text-slate-400">
                  Costs {selectedTier.cost}cr · Pays{' '}
                  <span className="text-white font-bold">+{selectedTier.points} {selectedTier.points === 1 ? 'pt' : 'pts'}</span>{' '}
                  if right · 0 if wrong
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Try a confidence tier">
                {Object.values(CONFIDENCE_TIERS).map((tier) => {
                  const style = TIER_STYLES[tier.id];
                  const isSelected = tier.id === selectedTier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedTierId(tier.id)}
                      className={`rounded-xl border p-2.5 flex flex-col items-center transition-colors ${
                        isSelected
                          ? style.active
                          : `bg-white/[0.04] hover:bg-white/[0.08] ${style.border}`
                      }`}
                    >
                      <span className={`font-mono-receipt text-xs font-extrabold ${style.badge}`}>
                        +{tier.points}
                        {tier.points === 1 ? 'pt' : 'pts'}
                      </span>
                      <span className="text-sm font-bold text-white mt-0.5">{tier.label}</span>
                      <span className="font-mono-receipt text-[10px] text-slate-400 mt-0.5">
                        {tier.cost}cr
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <span className="text-[11px] font-mono-receipt uppercase tracking-widest text-[#c8ff00] mb-2">
              Risk vs Reward
            </span>
            <h3 className="font-display text-2xl font-extrabold text-white leading-tight">
              Spend your 12 credits
            </h3>
            <p className="text-sm text-slate-300 mt-2 max-w-xs leading-relaxed">
              Tap a tier to try it. Higher confidence pays more if it lands, and a miss scores zero.
              Play it safe for more calls, or go big for fewer.
            </p>
          </div>

          {/* Slide 3: Automated 3-Avatar Veto + Lone Wolf + Bond Duplicate Example */}
          <div
            role="group"
            aria-roledescription="slide"
            aria-label="3 of 4"
            className="onboarding-slide px-1 flex flex-col items-center text-center"
          >
            <div className="min-h-[208px] w-full flex flex-col items-center justify-center gap-2.5 px-1 mb-4">
              <div className="relative w-full max-w-[290px] p-3 rounded-2xl bg-black/45 border border-white/10 text-left">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    &ldquo;A film wins an Oscar&rdquo;
                  </span>
                  {votes >= 2 ? (
                    <b className="ink-mark ob-veto-stamp shrink-0">VETOED</b>
                  ) : (
                    <span className="shrink-0 text-[10px] font-mono-receipt text-slate-400">
                      {votes === 1 ? '1/2 votes' : 'Voting…'}
                    </span>
                  )}
                </div>

                <div
                  className="flex items-center justify-center gap-4"
                  role="group"
                  aria-label="Player veto votes"
                >
                  {VETO_PLAYERS.map((player, idx) => {
                    const votedNo = votes > idx;
                    return (
                      <div
                        key={player.name}
                        className="flex flex-col items-center gap-1 min-w-[60px]"
                      >
                        <div className="relative">
                          <span
                            aria-hidden="true"
                            className={`flex h-10 w-10 items-center justify-center rounded-full border-2 text-lg transition-colors duration-200 ${
                              votedNo
                                ? 'border-rose-500/80 bg-rose-500/20'
                                : 'border-white/20 bg-white/10'
                            }`}
                          >
                            {player.emoji}
                          </span>
                          <span
                            className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 inline-flex items-center justify-center min-w-[34px] h-[17px] px-1.5 rounded-full text-[9px] font-extrabold border whitespace-nowrap ${
                              votedNo
                                ? 'till-vote-no bg-rose-500 border-rose-300/70 text-white'
                                : 'bg-[#12121d] border-white/25 text-slate-200'
                            }`}
                          >
                            {votedNo ? (
                              '✕ No'
                            ) : (
                              <span className="inline-flex items-center gap-0.5">
                                <span className="sr-only">{player.name} is voting</span>
                                <span
                                  className="till-dot h-1 w-1 rounded-full bg-current"
                                  aria-hidden="true"
                                />
                                <span
                                  className="till-dot h-1 w-1 rounded-full bg-current"
                                  aria-hidden="true"
                                />
                                <span
                                  className="till-dot h-1 w-1 rounded-full bg-current"
                                  aria-hidden="true"
                                />
                              </span>
                            )}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-300 mt-1">{player.name}</span>
                      </div>
                    );
                  })}
                </div>
                <span className="sr-only" aria-live="polite">
                  {votes >= 2 ? 'Majority voted no. Pick vetoed and credits refunded.' : ''}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-bold">
                  <Flame size={12} className="text-amber-300" /> Lone Wolf +1 pt
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-[11px] font-bold">
                  <CheckCircle2 size={12} className="text-emerald-300" /> Honour system
                </span>
              </div>

              <p className="text-[10px] font-mono-receipt text-slate-300 bg-white/[0.04] border border-white/10 rounded-full px-3 py-1 whitespace-nowrap">
                &ldquo;New Bond&rdquo; vs &ldquo;Bond in June&rdquo; = no bonus
              </p>
            </div>

            <span className="text-[11px] font-mono-receipt uppercase tracking-widest text-[#ff3b6b] mb-2">
              Fair Play Rules
            </span>
            <h3 className="font-display text-2xl font-extrabold text-white leading-tight">
              Keep it bold
            </h3>
            <p className="text-sm text-slate-300 mt-2 max-w-xs leading-relaxed">
              Mates can veto obvious shouts until{' '}
              <span className="font-bold text-white whitespace-nowrap">5 Jan</span> (free 5-day
              replacement after <span className="whitespace-nowrap">1 Jan</span>). A completely
              unique hit earns{' '}
              <span className="font-bold text-amber-300 whitespace-nowrap">+1 pt</span>. Similar
              calls don’t count, and the host has the final say.
            </p>
          </div>

          {/* Slide 4: Ready to Play / Action */}
          <div
            role="group"
            aria-roledescription="slide"
            aria-label="4 of 4"
            className="onboarding-slide px-1 flex flex-col items-center text-center"
          >
            <div className="min-h-[208px] w-full flex flex-col items-center justify-center mb-4">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#c8ff00]/25 via-[#ff3b6b]/20 to-[#38bdf8]/25 border border-white/15 flex items-center justify-center shadow-xl mb-3">
                <Receipt size={34} className="text-[#c8ff00]" />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-mono-receipt text-slate-300">
                <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10">
                  1. Add picks
                </span>
                <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10">
                  2. Share receipt
                </span>
                <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10">
                  3. Track all year
                </span>
              </div>
              <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-mono-receipt text-slate-300">
                <Clock size={12} className={absPenalty ? 'text-amber-300' : 'text-emerald-300'} />
                {absPenalty ? (
                  <span>
                    Late lock-in:{' '}
                    <span className="text-amber-300 font-bold whitespace-nowrap">
                      −{absPenalty} {absPenalty === 1 ? 'pt' : 'pts'}
                    </span>{' '}
                    per player
                  </span>
                ) : (
                  <span className="text-emerald-300">No late penalty in this league</span>
                )}
              </div>
            </div>

            <span className="text-[11px] font-mono-receipt uppercase tracking-widest text-[#c8ff00] mb-2">
              {hasLeague ? 'All set' : 'Your move'}
            </span>
            <h3 className="font-display text-2xl font-extrabold text-white leading-tight">
              {hasLeague ? 'Time to drop your calls' : 'Ready to play?'}
            </h3>
            <p className="text-sm text-slate-300 mt-2 max-w-xs leading-relaxed">
              No more digging through the group chat. Come back anytime to check every pick and
              track the table as 2027 unfolds.
            </p>

            <div className="w-full mt-5 space-y-2">
              {hasLeague ? (
                <button
                  type="button"
                  onClick={() => dismissWith(play)}
                  className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm transition-colors"
                >
                  Start Picking
                </button>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => dismissWith(join)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-sm transition-colors"
                    >
                      <LogIn size={15} /> Join Code
                    </button>
                    <button
                      type="button"
                      onClick={() => dismissWith(create)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 py-2.5 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black font-display font-extrabold text-sm transition-colors"
                    >
                      <PlusCircle size={15} /> Create
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissWith(play)}
                    className="w-full py-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
                  >
                    Just start picking for now
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <p className="sr-only" role="status" aria-live="polite">
          {announcement}
        </p>

        {/* Bottom Prev / Next Controls (Next hides on final slide where CTAs live) */}
        <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={activeIndex === 0}
            onClick={() => scrollToSlide(activeIndex - 1)}
            aria-label="Previous slide"
            className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed text-xs font-bold text-slate-200 transition-colors"
          >
            <ChevronLeft size={15} />
            Back
          </button>

          <span className="text-[11px] font-mono-receipt text-slate-400 tabular-nums">
            {activeIndex + 1} / {SLIDE_COUNT}
          </span>

          {activeIndex < SLIDE_COUNT - 1 ? (
            <button
              type="button"
              onClick={() => scrollToSlide(activeIndex + 1)}
              aria-label="Next slide"
              className="inline-flex items-center gap-1 min-h-[40px] px-4 py-2 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] text-black text-xs font-extrabold transition-colors"
            >
              Next
              <ChevronRight size={15} />
            </button>
          ) : (
            <span className="w-[74px]" aria-hidden="true" />
          )}
        </div>
      </div>
    </dialog>
  );
}
