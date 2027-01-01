import Printer from './Printer'
import {Review} from './Highlights'
import React, { useId, useEffect, useRef, useState } from 'react';
import { Download, Loader2, Share2, Sparkles } from 'lucide-react';
import {
  BONUS_POINTS,
  CONFIDENCE_TIERS,
  RECEIPT_THEMES,
  calculateMemberScore, isBefore2027Lock,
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
  onMakePick,
}) {
  const [themeId, setThemeId] = useState(member?.receiptTheme || 'wrapped');
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const scoringOpen = !isBefore2027Lock();
  const reviewAvailable = Date.now() >= Date.UTC(2027, 11, 1);
  const [showReview, setReview] = useState(true);
  const review = reviewAvailable && showReview;
  const [detached,setDetached]=useState(false)
  const cache=useRef(null)
  const codeId = useId();
  const [includeCode,setInclude]=useState(false)
  const [message,notify]=useState('')
  const [retry,setRetry]=useState('')
  useEffect(()=>{import('html2canvas').catch(()=>{})},[])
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

  const signature=JSON.stringify([member,memberPreds,scoringOpen,score,themeId,review,includeCode,league?.name,league?.id,review&&members,review&&predictions])
  async function prepare(){
    await document.fonts.ready
    const canvas=await renderCanvas()
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    if(!blob)throw Error('Image unavailable')
    const file=new File([blob],'PopCulture-2027.png',{type:'image/png'})
    cache.current={signature,file}
    return file
  }
  function cached(){return cache.current?.signature===signature?cache.current.file:null}
  async function handleDownload(){
    setDownloading(true);notify('')
    try{
      const file=cached()||await prepare()
      const link=document.createElement('a')
      link.href=URL.createObjectURL(file);link.download=file.name;link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),60000)
    }catch{notify('Could not save the image. Try Copy text.')}finally{setDownloading(false)}
  }
  async function handleNativeShare(){
    setSharing(true);notify('')
    try{
      const file=cached()||await prepare()
      if(!navigator.canShare?.({files:[file]})){notify('File sharing unavailable. Save PNG or copy the text.');return}
      await navigator.share({files:[file],title:'PopCulture 2027'})
      setRetry('')
    }catch(e){
      if(e.name==='NotAllowedError'&&cached()&&retry!==signature)setRetry(signature)
      else if(e.name!=='AbortError')notify('Could not share. Try Save PNG or Copy text.')
    }finally{setSharing(false)}
  }
  async function copyText(){
    try{
      await navigator.clipboard.writeText([member.displayName+' · PopCulture 2027 · '+(scoringOpen ? score.total+' pts' : score.potential+' pts possible'),...memberPreds.map(p=>p.text+' ('+CONFIDENCE_TIERS[p.tier].label+')')].join('\n'))
      notify('Predictions copied')
    }catch{notify('Clipboard unavailable. Try Save PNG.')}
  }

  if (isEmpty && onMakePick) {
    const hasPicks = predictions.some(p => p.uid === member.uid);
    return (
      <div id="receipt-share-controls" className="content-arrive squircle border border-white/10 p-6 text-center bg-[#12121d]">
        <p className="mb-4 text-sm text-slate-300">Your receipt will appear here once you have an active pick.</p>
        <button type="button" onClick={onMakePick} className="rounded-xl px-4 py-3 bg-[#c8ff00] text-black font-bold">
          {hasPicks ? 'Make a replacement pick' : 'Make your first prediction'}
        </button>
      </div>
    );
  }

  const receiptNode = (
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
              <span>#{includeCode&&league?.code||'SLIP-27'}</span>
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
                {scoringOpen ? formatPts(score.total) + ' LIVE' : '2027 PICKS'}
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
            <div className={scoringOpen ? 'flex justify-between' : 'flex justify-between text-base font-extrabold'} style={scoringOpen ? { color: style.muted } : undefined}>
              <span>MAX POTENTIAL</span>
              <span>{formatPts(score.potential)}</span>
            </div>
            {scoringOpen && <div className="flex justify-between text-base font-extrabold pt-1">
              <span>SCORE SO FAR</span>
              <span>{formatPts(score.total)}</span>
            </div>}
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
  );

  return (
    <div id="receipt-share-controls" className="content-arrive scroll-mt-32 flex flex-col items-center gap-3.5">
      {reviewAvailable&&isOwnCard&&!isEmpty&&<button type="button" aria-pressed={review} className="text-sm text-[#c8ff00] py-2" onClick={()=>setReview(!review)}>{review?'Show standard receipt':'View 2027 year in review'}</button>}
      {/* Theme Switcher (own card only) + Export */}
      <div className="w-full max-w-[390px] flex flex-col gap-2.5">
        {isOwnCard && (
          <div className="grid grid-cols-2 gap-2">
            {RECEIPT_THEMES.map((t) => (
              <button
                disabled={sharing||downloading} key={t.id}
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
        )}

        <div key={String(detached)} className={`flex items-center justify-center gap-2.5 ${detached?"budget-number-pop":""}`}>
          {canNativeShare && (
            <button
              type="button"
              onClick={handleNativeShare}
              disabled={sharing || downloading || isEmpty}
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-full bg-[#c8ff00] !text-black disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs uppercase tracking-wider transition-colors"
            >
              {sharing ? <Loader2 size={15} className="motion-safe:animate-spin" /> : <Share2 size={15} />}
              {sharing ? 'Preparing...' : retry===signature?'Tap to open share sheet':'Share Receipt'}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            disabled={sharing || downloading || isEmpty}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-full bg-white/10 !text-white disabled:opacity-40 disabled:cursor-not-allowed text-black font-bold text-xs uppercase tracking-wider transition-colors"
          >
            {downloading ? <Loader2 size={15} className="motion-safe:animate-spin" /> : <Download size={15} />}
            {downloading ? 'Saving…' : 'Save PNG'}
          </button>
        </div>

        {!isEmpty&&<div className="flex gap-3 justify-center flex-wrap text-sm">
          <button type="button" onClick={copyText}>Copy text</button>
          {isOwnCard&&league?.code&&<label htmlFor={codeId} className="inline-flex min-h-[44px] items-center gap-2"><input id={codeId} type="checkbox" checked={includeCode} disabled={sharing||downloading} onChange={e=>setInclude(e.target.checked)}/> Include private invite code</label>}
        </div>}
        <span role="status" className="text-center text-sm">{message}</span>
        {isEmpty && (
          <p className="text-center text-xs text-slate-400">
            {isOwnCard
              ? 'Add at least one pick in My Picks before sharing or saving your slip.'
              : `${member.displayName} hasn't added any picks yet.`}
          </p>
        )}
      </div>

      {isOwnCard ? (
        <Printer empty={isEmpty} onTear={()=>setDetached(true)}>
          {receiptNode}
        </Printer>
      ) : (
        <div className="w-full max-w-[390px]">
          <div className="receipt-sheet">
            {receiptNode}
          </div>
        </div>
      )}
    </div>
  );
}
