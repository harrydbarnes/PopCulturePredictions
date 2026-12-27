import Printer from './Printer'
import {Review} from './Highlights'
import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Share2, Sparkles } from 'lucide-react';
import {
  BONUS_POINTS,
  CONFIDENCE_TIERS,
  RECEIPT_THEMES,
  calculateMemberScore,
  formatPossessive,
  formatPts,
  formatShortPts,
  getPredictionPoints,
  isPredictionVetoed,
} from '../lib/scoring';

const THEME_STYLES = {
  thermal: {
    receiptBg: '#f7f5ee',
    text: '#111118',
    muted: '#57534e',
    border: 'rgba(17, 17, 24, 0.22)',
    heroBg: 'linear-gradient(135deg, #111118 0%, #27272a 100%)',
    heroText: '#f7f5ee',
    badgeBg: '#ff3b6b',
    badgeText: '#ffffff',
  },
  wrapped: {
    receiptBg: '#c8ff00',
    text: '#09090f',
    muted: '#2e3a00',
    border: 'rgba(9, 9, 15, 0.28)',
    heroBg: 'linear-gradient(135deg, #09090f 0%, #3b0764 55%, #ff3b6b 100%)',
    heroText: '#c8ff00',
    badgeBg: '#09090f',
    badgeText: '#c8ff00',
  },
  holo: {
    receiptBg: '#e0f2fe',
    text: '#0f172a',
    muted: '#334155',
    border: 'rgba(15, 23, 42, 0.2)',
    heroBg: 'linear-gradient(135deg, #0ea5e9 0%, #a855f7 50%, #ec4899 100%)',
    heroText: '#ffffff',
    badgeBg: '#0f172a',
    badgeText: '#38bdf8',
  },
  noir: {
    receiptBg: '#12121d',
    text: '#f8fafc',
    muted: '#94a3b8',
    border: 'rgba(248, 250, 252, 0.2)',
    heroBg: 'linear-gradient(135deg, #ff3b6b 0%, #7c3aed 100%)',
    heroText: '#ffffff',
    badgeBg: '#c8ff00',
    badgeText: '#09090f',
  },
};

const BARCODE_WEIGHTS = [2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 2, 1, 3, 1, 2, 3, 1, 2, 1];

export default function ReceiptShareCard({
  member,
  predictions,
  league,
  members = [],
  memberCount = 1,
  latePenaltyValue = BONUS_POINTS.LATE_PENALTY,
  isOwnCard = false,
  canSaveTheme = false,
  onSaveTheme,
}) {
  const [themeId, setThemeId] = useState(member?.receiptTheme || 'wrapped');
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [review,setReview]=useState(Date.now()>=Date.UTC(2027,11,1))
  const [detached,setDetached]=useState(false)
  const receiptRef = useRef(null);

  useEffect(() => {
    setThemeId(member?.receiptTheme || 'wrapped');
  }, [member?.uid, member?.receiptTheme]);

  if (!member) return null;

  const memberPreds = predictions.filter((p) => p.uid === member.uid && !isPredictionVetoed(p, memberCount));
  const score = calculateMemberScore(member, predictions, memberCount, latePenaltyValue);
  const style = THEME_STYLES[themeId] || THEME_STYLES.wrapped;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const isEmpty = memberPreds.length === 0;

  const handleSelectTheme = (nextThemeId) => {
    setThemeId(nextThemeId);
    if (canSaveTheme && nextThemeId !== member?.receiptTheme) {
      onSaveTheme?.(nextThemeId);
    }
  };

  const renderCanvas = async () => {
    const html2canvas = (await import('html2canvas')).default;
    return html2canvas(receiptRef.current, {
      scale: 2,
      backgroundColor: null,
      useCORS: true,
    });
  };

  const handleDownload = async () => {
    if (downloading || isEmpty || !receiptRef.current) return;
    setDownloading(true);
    try {
      const canvas = await renderCanvas();
      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `${member.displayName.replace(/[^a-z0-9]/gi, '_')}-2027-receipt.png`;
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  const handleNativeShare = async () => {
    if (sharing || isEmpty || !receiptRef.current || !canNativeShare) return;
    setSharing(true);
    const ownerLabel = isOwnCard ? 'My' : formatPossessive(member.displayName);
    try {
      const canvas = await renderCanvas();
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const filename = `${member.displayName.replace(/[^a-z0-9]/gi, '_')}-2027-receipt.png`;
      const file = blob ? new File([blob], filename, { type: 'image/png' }) : null;

      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${formatPossessive(member.displayName)} 2027 Pop Culture Receipt`,
          text: `${ownerLabel} 2027 Pop Culture Predictions (${formatShortPts(score.total)})`,
          files: [file],
        });
      } else {
        const ownerLabelInline = isOwnCard ? 'my' : formatPossessive(member.displayName);
        await navigator.share({
          title: `${formatPossessive(member.displayName)} 2027 Pop Culture Receipt`,
          text: `Check out ${ownerLabelInline} 2027 Pop Culture Predictions (${formatShortPts(score.total)})!`,
          url: window.location.href,
        });
      }
    } catch {
      // User cancelled share sheet
    } finally {
      setSharing(false);
    }
  };

  return (
    <div id="receipt-share-controls" className="scroll-mt-32 flex flex-col items-center gap-3.5">
      {isOwnCard&&!isEmpty&&<button type="button" aria-pressed={review} className="text-sm text-[#c8ff00] py-2" onClick={()=>setReview(!review)}>{review?'Show standard receipt':'View 2027 year in review'}</button>}
      {/* Theme Switcher + Export */}
      <div className="w-full max-w-[390px] flex flex-col gap-2.5">
        <div className="grid grid-cols-2 gap-2">
          {RECEIPT_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelectTheme(t.id)}
              aria-pressed={themeId === t.id}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors text-center ${
                themeId === t.id
                  ? 'bg-white text-black border-white'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
              }`}
            >
              {t.name}
            </button>
          ))}
        </div>

        <div key={String(detached)} className={`flex items-center justify-center gap-2.5 ${detached?"budget-number-pop":""}`}>
          {canNativeShare && (
            <button
              type="button"
              onClick={handleNativeShare}
              disabled={sharing || isEmpty}
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-full bg-[#ff3b6b] hover:bg-[#ff527d] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs uppercase tracking-wider transition-colors"
            >
              {sharing ? <Loader2 size={15} className="animate-spin" /> : <Share2 size={15} />}
              {sharing ? 'Preparing...' : 'Share Receipt'}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading || isEmpty}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-full bg-[#c8ff00] hover:bg-[#d8ff4d] disabled:opacity-40 disabled:cursor-not-allowed text-black font-bold text-xs uppercase tracking-wider transition-colors"
          >
            {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            {downloading ? 'Printing...' : 'Save PNG'}
          </button>
        </div>

        {isEmpty && (
          <p className="text-center text-xs text-slate-400">
            Add at least one pick in My Picks before sharing or saving your slip.
          </p>
        )}
      </div>

      <Printer empty={isEmpty} onTear={()=>setDetached(true)}>
      <div
        ref={receiptRef}
        className="w-full max-w-[390px] select-none drop-shadow-[0_24px_48px_rgba(0,0,0,0.6)]"
        style={{ '--receipt-bg': style.receiptBg }}
      >
        <div className="receipt-zig-top" />

        <div
          className="receipt-grain px-6 py-5"
          style={{
            backgroundColor: style.receiptBg,
            color: style.text,
          }}
        >
          {/* Graphic Header */}
          <div
            className="rounded-2xl p-4 mb-5 relative overflow-hidden"
            style={{
              background: style.heroBg,
              color: style.heroText,
            }}
          >
            <div className="flex items-center justify-between text-[10px] font-mono-receipt uppercase tracking-[0.2em] opacity-85">
              <span>OFFICIAL 2027 SLIP</span>
              <span>#{league?.code || 'POP27X'}</span>
            </div>
            <h3 className="font-display text-2xl font-extrabold tracking-tight leading-none mt-2 uppercase">
              {member.avatarEmoji} {formatPossessive(member.displayName)}
              <br />
              2027 RECEIPT
            </h3>
            <div className="mt-3 flex items-center justify-between text-xs font-mono-receipt">
              <span className="opacity-85 truncate max-w-[65%]">{league?.name || '2027 League'}</span>
              <span
                className="px-2 py-0.5 rounded font-bold text-[10px] uppercase"
                style={{ backgroundColor: style.badgeBg, color: style.badgeText }}
              >
                {formatPts(score.total)} LIVE
              </span>
            </div>
          </div>

          {isOwnCard && review && <Review members={members} predictions={predictions} penalty={latePenaltyValue} uid={member.uid}/>}
          {/* Meta line */}
          <div
            className="font-mono-receipt text-[11px] flex justify-between pb-3 mb-3 border-b border-dashed"
            style={{ borderColor: style.border, color: style.muted }}
          >
            <span># / PREDICTION</span>
            <span>PTS</span>
          </div>

          {/* Itemized Predictions */}
          {isEmpty ? (
            <p className="font-mono-receipt text-xs text-center py-6 opacity-70">
              NO 2027 CALLS PRINTED YET
            </p>
          ) : (
            <ol className="space-y-2.5 font-mono-receipt text-xs">
              {memberPreds.map((pred, idx) => {
                const tier = CONFIDENCE_TIERS[pred.tier] || CONFIDENCE_TIERS.safe;
                const earned = getPredictionPoints(pred, memberCount);
                return (
                  <li key={pred.id} className="flex items-start justify-between gap-3 leading-snug">
                    <div className="flex items-start gap-2 min-w-0">
                      <span className="opacity-60 shrink-0 tabular-nums">{String(idx + 1).padStart(2, '0')}</span>
                      <span className="shrink-0">{pred.emoji}</span>
                      <span className={pred.status === 'missed' ? 'line-through opacity-50' : 'font-semibold'}>
                        {pred.text}
                      </span>
                    </div>
                    <span className="shrink-0 font-bold tabular-nums whitespace-nowrap">
                      {pred.status === 'hit'
                        ? `✓ +${earned}${pred.loneWolf ? ' 🔥' : ''}`
                        : pred.status === 'missed'
                        ? '✕ 0'
                        : formatShortPts(tier.points)}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Totals Section */}
          <div
            className="font-mono-receipt text-xs mt-5 pt-3 border-t border-dashed space-y-1.5"
            style={{ borderColor: style.border }}
          >
            {score.latePenalty < 0 && (
              <div className="flex justify-between" style={{ color: style.muted }}>
                <span>LATE LOCK-IN PENALTY</span>
                <span>{formatPts(score.latePenalty)}</span>
              </div>
            )}
            <div className="flex justify-between" style={{ color: style.muted }}>
              <span>MAX POTENTIAL</span>
              <span>{formatPts(score.potential)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold pt-1">
              <span>SCORE SO FAR</span>
              <span>{formatPts(score.total)}</span>
            </div>
          </div>

          {/* Barcode Footer */}
          <div
            className="mt-5 pt-4 border-t border-dashed flex flex-col items-center gap-2"
            style={{ borderColor: style.border }}
          >
            <div className="flex items-stretch justify-center gap-[2px] h-10 w-full max-w-[240px]">
              {BARCODE_WEIGHTS.map((w, i) => (
                <div
                  key={i}
                  style={{
                    flex: w,
                    backgroundColor: i % 2 === 0 ? style.text : 'transparent',
                  }}
                />
              ))}
            </div>
            <div className="font-mono-receipt text-[10px] tracking-[0.22em] uppercase opacity-70 flex items-center gap-1">
              <Sparkles size={10} />
              POPCULTURE 2027 · LIVE SLIP
            </div>
          </div>
        </div>

        <div className="receipt-zig-bottom" />
      </div>
      </Printer>
    </div>
  );
}
