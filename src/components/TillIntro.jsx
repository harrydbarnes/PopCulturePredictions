import { useEffect, useRef, useState } from 'react';
import ModernDialog from './ModernDialog';
import { CONFIDENCE_TIERS } from '../lib/scoring';

const VETO_PLAYERS = [
  { name: 'Alex', emoji: '🦊' },
  { name: 'Sam', emoji: '😎' },
  { name: 'Jo', emoji: '🍿' },
];

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function TillIntro({ close, play, join, create, hasLeague, penalty }) {
  const [page, go] = useState(0);
  const [tier, select] = useState(CONFIDENCE_TIERS.bold);
  const [votes, setVotes] = useState(0);
  const start = useRef(null);

  useEffect(() => {
    if (page !== 2 || prefersReducedMotion()) return undefined;
    const timers = [
      setTimeout(() => setVotes(1), 850),
      setTimeout(() => setVotes(2), 1550),
      setTimeout(() => setVotes(3), 2150),
    ];
    return () => timers.forEach(clearTimeout);
  }, [page]);

  const title = [
    'You heard it here first.',
    'Spend your 12 credits.',
    'Too obvious?',
    'Go your own way.',
    'Keep the receipt.',
  ][page];
  const copy = [
    'Predict what will happen in 2027. Give your mates something they can check. Whoever scores the most points wins.',
    'Try a tier for the Oasis call. Bigger risks cost more credits and earn more points if you’re right. A miss scores zero.',
    'A majority of the other players can veto an unscored pick through 5 January. Credits come back immediately. You have five days from the veto to replace it if picks are locked.',
    'Mark your own hits and misses. Claim +1 only for a completely unique hit. Same outcome with different wording or extra detail? No bonus. The host has the final say.',
    'Lock in before 1 January 2027. ' +
      (penalty
        ? 'Late penalty: ' + penalty + (penalty === -1 ? ' point' : ' points') + ' per player. '
        : 'No late penalty. ') +
      'Share your slip and come back to score it throughout the year.',
  ][page];
  const call = 'Oasis release a new album';
  const button = 'rounded-xl bg-white/10 px-3 py-3 text-sm font-bold';
  const primary = button + ' flex-1 !bg-[#c8ff00] text-black';
  function move(i) {
    go(i);
    if (i === 2) setVotes(prefersReducedMotion() ? VETO_PLAYERS.length : 0);
  }
  return (
    <ModernDialog
      open
      onClose={close}
      title={
        <span className="flex items-center gap-2 text-sm">
          <img
            className="rounded-lg"
            width="32"
            height="32"
            alt=""
            src={import.meta.env.BASE_URL + 'icon-27.jpg'}
          />
          PopCulture 2027
        </span>
      }
    >
      <div
        onTouchStart={(e) => {
          start.current = e.touches[0];
        }}
        onTouchEnd={(e) => {
          const t = e.changedTouches[0],
            s = start.current;
          if (!s) return;
          const d = s.clientX - t.clientX;
          if (Math.abs(d) > 65 && Math.abs(d) > Math.abs(s.clientY - t.clientY))
            move(Math.max(0, Math.min(4, page + Math.sign(d))));
        }}
      >
        <div className="flex gap-1 mb-3">
          {Array.from({length:5}).map((_, i) => (
            <button key={i} aria-label={'Step ' + (i + 1)} onClick={() => move(i)} className="flex-1 py-2">
              <span className={'block h-1 rounded ' + (i <= page ? 'bg-[#c8ff00]' : 'bg-white/20')} />
            </button>
          ))}
        </div>
        <div key={page} className="till-stage font-mono-receipt">
          {page === 1 ? (
            <div className="w-full px-3 text-center">
              <p className="text-xs mb-4">{call}</p>
              <div className="flex gap-1">
                {Object.values(CONFIDENCE_TIERS).map((t) => (
                  <button
                    key={t.id}
                    aria-pressed={tier === t}
                    className={tier === t ? primary : button + ' flex-1'}
                    onClick={() => select(t)}
                  >
                    {t.label}
                    <br />
                    {t.cost}cr
                    <br />+{t.points}pt
                  </button>
                ))}
              </div>
              <p className="mt-4 text-xs" aria-live="polite">
                {12 - tier.cost} credits left
              </p>
            </div>
          ) : page === 3 ? (
            <div className="text-xs space-y-3">
              <p>Alex · A new Bond is cast</p>
              <p>Sam · A Bond casting in June</p>
              <p className="text-rose-300">Same event · No bonus</p>
              <p>You · {call}</p>
              <b className="ink-mark">HIT · LONE WOLF +1</b>
            </div>
          ) : page === 2 ? (
            <div className="w-full flex flex-col items-center gap-3.5 py-1 relative">
              <div className="relative w-full flex justify-center">
                <div className="till-paper">
                  <b>POPCULTURE / 27</b>
                  <hr />
                  A film wins an Oscar
                  <hr />
                  {votes >= 2
                    ? 'Majority hit · Refunded'
                    : votes === 1
                    ? '1 / 2 votes needed'
                    : 'Players voting…'}
                  <div className="till-code" />
                </div>
                {votes >= 2 && (
                  <b className="ink-mark till-veto-stamp absolute bottom-5 right-3 sm:right-6">
                    VETOED · REFUNDED
                  </b>
                )}
              </div>
              <div
                className="flex items-center justify-center gap-3 w-full"
                role="group"
                aria-label="Player veto votes"
              >
                {VETO_PLAYERS.map((player, idx) => {
                  const votedNo = votes > idx;
                  return (
                    <div key={player.name} className="flex flex-col items-center gap-1 min-w-[66px]">
                      <div className="relative">
                        <span
                          aria-hidden="true"
                          className={`flex h-11 w-11 items-center justify-center rounded-full border-2 text-lg transition-colors duration-200 ${
                            votedNo
                              ? 'border-rose-500/80 bg-rose-500/20'
                              : 'border-white/20 bg-white/10'
                          }`}
                        >
                          {player.emoji}
                        </span>
                        <span
                          className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 inline-flex items-center justify-center min-w-[34px] h-[18px] px-1.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${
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
                              <span className="till-dot h-1 w-1 rounded-full bg-current" aria-hidden="true" />
                              <span className="till-dot h-1 w-1 rounded-full bg-current" aria-hidden="true" />
                              <span className="till-dot h-1 w-1 rounded-full bg-current" aria-hidden="true" />
                            </span>
                          )}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-300 mt-1">{player.name}</span>
                    </div>
                  );
                })}
              </div>
              <span className="sr-only" aria-live="polite">
                {votes >= 2 ? 'Majority voted no. Pick vetoed and credits refunded.' : ''}
              </span>
            </div>
          ) : (
            <>
              <div className="till-paper">
                <b>POPCULTURE / 27</b>
                <hr />
                {call}
                <hr />
                {tier.label + ' · ' + tier.cost + 'cr · +' + tier.points + ' if right'}
                <div className="till-code" />
              </div>
              <b className="ink-mark absolute bottom-6 right-4">
                {page === 4 ? 'ON RECORD' : 'CALLED IT'}
              </b>
            </>
          )}
        </div>
        <div aria-live="polite">
          <h3 className="font-display font-extrabold text-xl mt-4">{title}</h3>
          <p className="text-sm text-slate-300 mt-2 mb-4">{copy}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {page > 0 && (
            <button className={button} onClick={() => move(page - 1)}>
              Back
            </button>
          )}
          {page < 4 ? (
            <button className={primary} onClick={() => move(page + 1)}>
              {page === 3 ? 'Print sample receipt' : 'Next →'}
            </button>
          ) : (
            <>
              {!hasLeague && (
                <>
                  <button className={button} onClick={join}>
                    Join
                  </button>
                  <button className={button} onClick={create}>
                    Create
                  </button>
                </>
              )}
              <button className={primary} onClick={play}>
                Start picking
              </button>
            </>
          )}
        </div>
      </div>
    </ModernDialog>
  );
}
