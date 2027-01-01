import {History} from './Activity'
import {Outcomes,StatusFilter} from './Outcomes'
import {isBefore2027Lock, matchesStatus} from '../lib/scoring'
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Plus, Sparkles, Trash2, CheckCircle2, XCircle, Flame, Ban, Pencil, Check, X, Lock, KeyRound } from 'lucide-react';
import {
  CATEGORIES,
  CATCHUP_MIN_PICKS,
  CONFIDENCE_TIERS,
  MAX_SLIP_CREDITS,
  VETO_GRACE_MS, timeLeft, calculateMemberScore,
  formatPossessive,
  getCategoryById,
  getPredictionPoints,
  getUsedCredits, getPotentialPoints,
  isAttenboroughDeathPick,
  isPredictionVetoed,
  timestampToMs,
} from '../lib/scoring';
import ModernDialog from './ModernDialog';

const AttenboroughShameModal = lazy(() => import('./AttenboroughShameModal'));

const PROMPTS_2027 = [
  { category: 'music', emoji: '🎵', tier: 'bold', text: 'Rihanna finally announces a 2027 stadium world tour' },
  { category: 'film', emoji: '🎬', tier: 'safe', text: 'A video game adaptation crosses $1B at the global box office' },
  { category: 'drama', emoji: '💔', tier: 'bold', text: 'Liam and Noel Gallagher have a public feud that makes BBC News' },
  { category: 'couples', emoji: '💍', tier: 'bold', text: 'Timothée Chalamet and Kylie Jenner get engaged before the end of 2027' },
  { category: 'sport', emoji: '⚽', tier: 'bold', text: 'Man Utd finish below 8th in the 2026/27 Premier League table' },
  { category: 'tech', emoji: '🤖', tier: 'safe', text: 'An AI-generated influencer lands a major luxury brand deal' },
  { category: 'world', emoji: '🌍', tier: 'wildcard', text: 'A viral meme accidentally sparks an actual parliamentary debate' },
  { category: 'gaming', emoji: '🎮', tier: 'wildcard', text: 'Half-Life 3 gets a surprise teaser trailer' },
];

export default function PredictionBuilder({
  predictions,
  currentUser,
  memberCount = 1,
  leagueName = '',
  isLocked = false,
  vetoGrace = { active: false, days: 0, hours: 0 },
  showRecoveryNudge = false,
  recoveryCode, onCopyCode, copiedCode,
  onDismissRecoveryNudge,
  onAddPrediction,
  onEditPrediction,
  onDeletePrediction,
  onClearPredictions,
  onOpenReceipt,activity,leagueId,late,lateRemaining,catchUp,catchUpRemaining,penalty,isHost,members,
}) {
  const key='pc27:draft:'+currentUser.uid+':'+(leagueId||'staging')
  const [draft]=useState(()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}})
  const scoringOpen = !isBefore2027Lock()
  const [status,setStatus]=useState('all')
  const [expanded,expand]=useState(false)
  const [text, setText] = useState(draft.text??'');
  const [categoryId, setCategoryId] = useState(draft.categoryId??'music');
  const [tier, setTier] = useState(draft.tier??'bold');
  const [submitting, setSubmitting] = useState(false);
  const [shameStep, setShameStep] = useState(-1);
  const [shameSource, setShameSource] = useState('add');
  const [editingId, setEditingId] = useState(isLocked ? null : draft.editingId ?? null);
  const [editText, setEditText] = useState(isLocked ? '' : draft.editText ?? '');
  const [editCategoryId, setEditCategoryId] = useState(draft.editCategoryId??'music');
  const [editTier, setEditTier] = useState(draft.editTier??'bold');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [budgetOutOfView, setBudgetOutOfView] = useState(false);
  const [composerInView, setComposerInView] = useState(true);

  const budgetCardRef = useRef(null);
  const composerRef = useRef(null);
  const deleteResetRef = useRef(null);

  useEffect(()=>{
    try{if(text||editingId)localStorage.setItem(key,JSON.stringify({text,categoryId,tier,editingId,editText,editCategoryId,editTier}))
    else localStorage.removeItem(key)}catch{/* Optional browser storage */}
  },[text,categoryId,tier,editingId,editText,editCategoryId,editTier,key])
  useEffect(() => {
    if (isLocked) {
      setEditingId(null);
      setEditText('');
    }
  }, [isLocked]);
  const myPredictions = predictions.filter((p) => p.uid === currentUser.uid);
  const potential=myPredictions.reduce((sum,p)=>sum+getPotentialPoints(p,memberCount),0);
  const selectedCategory = getCategoryById(categoryId);
  const usedCredits = getUsedCredits(predictions, currentUser.uid, memberCount);
  const remainingCredits = Math.min(Math.max(0, MAX_SLIP_CREDITS - usedCredits),isLocked&&!late&&!catchUp?vetoGrace.allowanceCredits||0:12);
  const [showCode,setShowCode]=useState(false)
  const full=usedCredits===12&&(!isLocked||late||catchUp)
  const visible=myPredictions.filter(p=>matchesStatus(p,status,memberCount))
  const selectedTier = CONFIDENCE_TIERS[tier] || CONFIDENCE_TIERS.safe;
  const selectedTierCost = selectedTier.cost || 1;
  const canAffordSelectedTier = remainingCredits >= selectedTierCost;
  const canAddPick = late || catchUp || !isLocked || Boolean(vetoGrace?.active);
  const lockedScore = !canAddPick && calculateMemberScore(members.find(m => m.uid === currentUser.uid) || currentUser, predictions, memberCount, penalty);
  const showPreview = !!text.trim() && canAddPick && canAffordSelectedTier && remainingCredits > 0;
  const afterSubmitCredits = Math.max(0, remainingCredits - selectedTierCost);
  const usedPercent = Math.min(100, (usedCredits / MAX_SLIP_CREDITS) * 100);
  const previewPercent = showPreview
    ? Math.min(100 - usedPercent, (selectedTierCost / MAX_SLIP_CREDITS) * 100)
    : 0;
  const hitsZero = showPreview && afterSubmitCredits === 0;
  const showFloatingBudget = !full && canAddPick && budgetOutOfView && composerInView;

  useEffect(() => {
    return () => {
      if (deleteResetRef.current) clearTimeout(deleteResetRef.current);
    };
  }, []);

  // Auto-step-down to highest affordable tier if remaining credits drop below current selection
  useEffect(() => {
    if (remainingCredits <= 0) return;
    const currentCost = CONFIDENCE_TIERS[tier]?.cost || 1;
    if (remainingCredits < currentCost) {
      const fallback = Object.values(CONFIDENCE_TIERS)
        .filter((t) => t.cost <= remainingCredits)
        .sort((a, b) => b.cost - a.cost)[0];
      if (fallback) {
        setTier(fallback.id);
      }
    }
  }, [remainingCredits, tier]);

  // Show compact floating bottom pill only when top Slip Budget card scrolls out of view while still in composer
  useEffect(() => {
    const budgetEl = budgetCardRef.current;
    const composerEl = composerRef.current;
    if (!budgetEl || !composerEl || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const budgetObserver = new IntersectionObserver(
      ([entry]) => {
        setBudgetOutOfView(!entry.isIntersecting && entry.boundingClientRect.top < 88);
      },
      { threshold: 0, rootMargin: "-88px 0px 0px" }
    );

    const composerObserver = new IntersectionObserver(
      ([entry]) => {
        setComposerInView(entry.isIntersecting);
      },
      { threshold: 0, rootMargin: '0px 0px -100px 0px' }
    );

    budgetObserver.observe(budgetEl);
    composerObserver.observe(composerEl);

    return () => {
      budgetObserver.disconnect();
      composerObserver.disconnect();
    };
  }, [canAddPick]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting || !canAddPick) return;

    if (isAttenboroughDeathPick(trimmed, selectedCategory.id)) {
      setShameSource('add');
      setShameStep(0);
      return;
    }

    if (!canAffordSelectedTier) return;

    setSubmitting(true);
    try {
      const saved=await onAddPrediction({
        text: trimmed,
        category: selectedCategory.id,
        emoji: selectedCategory.emoji,
        tier,
      });
      if (saved) {
        setText(current => current === text ? '' : current);
        expand(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const startEditing = (pred) => {
    if (isLocked) return;
    setConfirmDeleteId(null);
    setEditingId(pred.id);
    setEditText(pred.text);
    setEditCategoryId(pred.category || 'wildcard');
    setEditTier(pred.tier || 'bold');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditText('');
  };

  const handleDeleteClick = (predId) => {
    if (confirmDeleteId === predId) {
      if (deleteResetRef.current) clearTimeout(deleteResetRef.current);
      setConfirmDeleteId(null);
      onDeletePrediction(predId);
      return;
    }
    setConfirmDeleteId(predId);
    if (deleteResetRef.current) clearTimeout(deleteResetRef.current);
    deleteResetRef.current = setTimeout(() => {
      setConfirmDeleteId((prev) => (prev === predId ? null : prev));
    }, 3500);
  };

  const handleSaveEdit = async (pred) => {
    const trimmed = editText.trim();
    if (!trimmed || savingEdit || isLocked) return;
    if (isAttenboroughDeathPick(trimmed, editCategoryId)) {
      setShameSource('edit');
      setShameStep(0);
      return;
    }
    const nextCat = getCategoryById(editCategoryId);
    const oldCost = CONFIDENCE_TIERS[pred.tier]?.cost || 1;
    const nextCost = CONFIDENCE_TIERS[editTier]?.cost || 1;
    if (nextCost > remainingCredits + oldCost) {
      return;
    }
    if (trimmed === pred.text && editCategoryId === pred.category && editTier === pred.tier) {
      cancelEditing();
      return;
    }
    setSavingEdit(true);
    try {
      const saved=await onEditPrediction?.(pred.id, {
        text: trimmed,
        category: nextCat.id,
        emoji: nextCat.emoji,
        tier: editTier,
      });
      if(saved!==false)cancelEditing();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleShameNext = () => {
    setShameStep((prev) => {
      if (prev >= 4) {
        if (shameSource === 'edit') {
          cancelEditing();
        } else {
          setText('');
        }
        return -1;
      }
      return prev + 1;
    });
  };

  const applyPrompt = (prompt) => {
    setCategoryId(prompt.category);
    const promptCost = CONFIDENCE_TIERS[prompt.tier]?.cost || 1;
    if (remainingCredits >= promptCost) {
      setTier(prompt.tier);
    } else if (remainingCredits >= 1) {
      setTier('safe');
    }
    setText(prompt.text);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {shameStep >= 0 && (
        <Suspense fallback={null}>
          <AttenboroughShameModal stepIndex={shameStep} onNext={handleShameNext} />
        </Suspense>
      )}

      {/* Left: Composer */}
      <div className="lg:col-span-5 min-w-0 space-y-4">
      {!canAddPick && <section className="squircle bg-[#12121d] border border-white/10 p-5 space-y-3">
        <h2 className="font-display text-lg"><Lock className="inline text-[#c8ff00]" size={18}/> Your predictions are locked in</h2>
        <p className="text-sm text-slate-300">{lockedScore.count} {lockedScore.count === 1 ? 'pick' : 'picks'} · {usedCredits} {usedCredits === 1 ? "credit" : "credits"} spent · {lockedScore.potential} pts possible</p>
        {lockedScore.count > 0 && <button type="button" className="text-[#c8ff00] font-bold min-h-11" onClick={onOpenReceipt}>View receipt →</button>}
      </section>}
      {full&&<section className="squircle border border-[#c8ff00]/30 bg-[#12121d] p-5 space-y-3">
        <h2 className="font-display text-xl text-[#c8ff00]">You’re all set.</h2>
        <p>{myPredictions.filter(p=>!isPredictionVetoed(p,memberCount)).length} picks · 12 credits spent · {potential} pts possible</p>
        <button type="button" className="bg-[#c8ff00] text-black p-3 rounded-xl font-bold w-full" onClick={onOpenReceipt}>Print my receipt</button>
        <button type="button" className="w-full rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 py-3 text-sm font-bold" aria-controls="pick-composer" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?'Hide prediction form':'Show prediction form'}</button>
      </section>}
      {full && activity}
      {canAddPick && <section id="pick-composer" hidden={full && !expanded} ref={composerRef} className="squircle bg-[#12121d] border border-white/10 p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <span className="text-xs font-mono-receipt uppercase tracking-widest text-[#c8ff00]">
              2027 Slip Builder
            </span>
            <h2 className="font-display text-2xl font-extrabold text-white mt-0.5">
              Drop a Prediction
            </h2>
          </div>
          <span className="text-2xl" aria-hidden="true">
            {selectedCategory.emoji}
          </span>
        </div>

        {/* 5-day post-deadline veto grace / 1 Jan catch-up banner */}
        {late && <p>Late entry · {lateRemaining} left · {penalty ? penalty + " pts overall" : "No penalty"}</p>}
        {catchUp && !late && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-100 text-xs leading-snug">
            <span className="font-bold text-amber-300">Catch-up window · {catchUpRemaining} left.</span>{' '}
            You had fewer than {CATCHUP_MIN_PICKS} picks before lock, so you can fill up to all {MAX_SLIP_CREDITS} credits until midnight UTC tonight.
          </div>
        )}
        {isLocked && !late && !catchUp && vetoGrace?.active && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-100 text-xs leading-snug">
            <span className="font-bold text-amber-300">{remainingCredits} replacement credits · Next expiry</span>{' '}
            {timeLeft(vetoGrace.endsAtMs - Date.now())} remaining.
          </div>
        )}

        {remainingCredits===0&&<span className="ink-mark mb-3">12 / 12 · Slip full!</span>}
        {/* Credits Budget Bar */}
        <div ref={budgetCardRef} className="mb-5 p-3.5 rounded-xl bg-black/35 border border-white/10">
          <div className="flex items-center justify-between gap-2 text-xs font-mono-receipt mb-2">
            <span className="uppercase tracking-wider text-slate-400">{potential} pts possible</span>
            <span
              key={`${tier}-${remainingCredits}-${isLocked}`}
              className={`budget-number-pop tabular-nums font-bold ${
                remainingCredits === 0 || hitsZero ? 'text-rose-400' : 'text-[#c8ff00]'
              }`}
            >
              {showPreview ? (
                <>
                  {remainingCredits} → {afterSubmitCredits} credits left
                </>
              ) : (
                <>
                  {remainingCredits} / {MAX_SLIP_CREDITS} credits left
                </>
              )}
            </span>
          </div>
          <div className="relative h-2 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`budget-bar-fill absolute inset-y-0 left-0 rounded-full ${
                remainingCredits === 0 ? 'bg-rose-400' : 'bg-[#c8ff00]'
              }`}
              style={{ width: `${usedPercent}%` }}
            />
            {showPreview && (
              <div
                className={`budget-bar-preview absolute inset-y-0 rounded-r-full ${
                  hitsZero ? 'is-max' : ''
                }`}
                style={{ left: `${usedPercent}%`, width: `${previewPercent}%` }}
              />
            )}
          </div>
          <p className="text-[11px] text-slate-400 mt-2">
            {remainingCredits === 0
              ? (isLocked ? 'That’s your lot. Make it count!' : 'That’s your lot. Make it count! Delete a pick to free up credits.')
              : hitsZero
              ? `${selectedTier.label} (−${selectedTierCost}cr) uses your last ${selectedTierCost === 1 ? 'credit' : 'credits'} of ${MAX_SLIP_CREDITS}.`
              : `${MAX_SLIP_CREDITS} credits to fill your slip. Play it safe for more picks, or go big for fewer.`}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Emoji Category Tag Picker */}
          <fieldset className="border-0 p-0 m-0 min-w-0">
            <legend className="block w-full text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              1. Pick an Emoji Tag
            </legend>
            <div className="grid grid-cols-4 gap-2">
              {CATEGORIES.map((cat) => {
                const active = cat.id === categoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(cat.id)}
                    aria-pressed={active}
                    className={`flex flex-col items-center justify-center py-2.5 px-1 rounded-xl border text-xs font-semibold transition-all ${
                      active
                        ? 'bg-[#c8ff00]/15 border-[#c8ff00] text-white scale-[1.02]'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="text-lg leading-none mb-1">{cat.emoji}</span>
                    <span className="truncate max-w-full">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Prediction Input */}
          <div>
            <label htmlFor="prediction-text" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              2. Your 2027 Call
            </label>
            <div className="relative">
              <span
                className="absolute left-3.5 top-3.5 text-xl select-none pointer-events-none"
                aria-hidden="true"
              >
                {selectedCategory.emoji}
              </span>
              <textarea
                id="prediction-text"
                rows={3}
                maxLength={180}
                required
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="What is going to happen in 2027?"
                className="w-full pl-12 pr-4 py-3 rounded-xl bg-black/40 border border-white/15 text-white placeholder:text-slate-500 focus:outline-none focus:border-[#c8ff00] transition-colors resize-none text-base sm:text-sm"
              />
            </div>
            <div className="flex justify-between text-xs text-slate-500 mt-1">
              <span>Tagged with {selectedCategory.emoji} {selectedCategory.label}</span>
              <span>{text.length}/180</span>
            </div>
          </div>

          {/* Confidence Tier */}
          <fieldset className="border-0 p-0 m-0 min-w-0">
            <legend className="sr-only">3. Confidence Tier</legend>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span aria-hidden="true" className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                3. Confidence Tier
              </span>
              <span
                key={`chip-${tier}-${remainingCredits}`}
                className={`budget-number-pop text-[11px] font-mono-receipt font-bold px-2.5 py-0.5 rounded-full border tabular-nums ${
                  remainingCredits === 0 || hitsZero
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                    : 'bg-[#c8ff00]/10 border-[#c8ff00]/30 text-[#c8ff00]'
                }`}
              >
                {showPreview
                  ? `${remainingCredits} → ${afterSubmitCredits} cr left`
                  : `${remainingCredits} / ${MAX_SLIP_CREDITS} cr left`}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mb-2">
              Points shown are awarded if your call comes true.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {Object.values(CONFIDENCE_TIERS).map((t) => {
                const affordable = remainingCredits >= t.cost;
                return (
                  <label
                    key={t.id}
                    className={`tier-option rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col items-center text-center ${
                      affordable ? 'cursor-pointer hover:bg-white/[0.06]' : 'opacity-40 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="radio"
                      name="confidence-tier"
                      value={t.id}
                      checked={tier === t.id}
                      disabled={!affordable}
                      onChange={() => setTier(t.id)}
                      className="sr-only"
                    />
                    <span className="text-xs font-mono-receipt font-bold text-[#c8ff00]">{t.badge}</span>
                    <span className="text-sm font-bold text-white mt-0.5">{t.label}</span>
                    <span className="text-[10px] font-mono-receipt text-slate-400 mt-1">
                      {t.cost} {t.cost === 1 ? 'credit' : 'credits'}
                    </span>
                  </label>
                );
              })}
            </div>
            {!canAffordSelectedTier && (
              <p className="text-xs text-rose-400 mt-2">
                {remainingCredits === 0
                  ? `You have used all ${MAX_SLIP_CREDITS} credits! Delete a pick to free up space.`
                  : `Not enough credits for ${selectedTier.label}. Choose a lower tier or remove a pick.`}
              </p>
            )}
          </fieldset>

          <button
            type="submit"
            disabled={!text.trim() || submitting || !canAffordSelectedTier || !canAddPick}
            className="w-full py-3.5 px-3 sm:px-4 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] disabled:opacity-40 text-black font-display font-extrabold text-[13px] sm:text-base flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.99]"
          >
            {remainingCredits === 0 ? (
              'No Credits Left'
            ) : (
              <>
                <Plus size={17} strokeWidth={3} className="shrink-0" />
                <span className="tabular-nums">
                  {isLocked && !late && !catchUp && vetoGrace?.active
                    ? `Replace (−${selectedTierCost}cr · ${afterSubmitCredits} cr left)`
                    : `Add Pick · −${selectedTierCost}cr (${afterSubmitCredits} cr left)`}
                </span>
              </>
            )}
          </button>
        </form>

        {/* Floating Bottom Credit Pill (visible when top Slip Budget card scrolls off screen) */}
        <div
          role="status"
          aria-live="polite"
          aria-hidden={!showFloatingBudget}
          className={`floating-budget-pill ${
            showFloatingBudget ? 'is-visible' : ''
          } fixed left-1/2 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 pointer-events-none w-[calc(100%-2rem)] max-w-[390px] rounded-2xl bg-[#12121d]/95 backdrop-blur-md border ${
            remainingCredits === 0 || hitsZero ? 'border-rose-500/45' : 'border-[#c8ff00]/35'
          } px-4 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.65)]`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-mono-receipt mb-1.5">
            <span className="text-slate-300 font-semibold truncate">
              {remainingCredits === 0 ? (
                'Full · '+potential+' pts possible'
              ) : (
                <>
                  {potential} pts possible
                </>
              )}
            </span>
            <span
              key={`float-${tier}-${remainingCredits}`}
              className={`budget-number-pop tabular-nums font-extrabold shrink-0 ${
                remainingCredits === 0 || hitsZero ? 'text-rose-400' : 'text-[#c8ff00]'
              }`}
            >
              {showPreview
                ? `${remainingCredits} → ${afterSubmitCredits} credits left`
                : `${remainingCredits} / ${MAX_SLIP_CREDITS} credits left`}
            </span>
          </div>
          <div className="relative h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`budget-bar-fill absolute inset-y-0 left-0 rounded-full ${
                remainingCredits === 0 ? 'bg-rose-400' : 'bg-[#c8ff00]'
              }`}
              style={{ width: `${usedPercent}%` }}
            />
            {showPreview && (
              <div
                className={`budget-bar-preview absolute inset-y-0 rounded-r-full ${
                  hitsZero ? 'is-max' : ''
                }`}
                style={{ left: `${usedPercent}%`, width: `${previewPercent}%` }}
              />
            )}
          </div>
        </div>

        {/* Quick Inspiration */}
        <div className="mt-6 pt-5 border-t border-white/10">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
            <Sparkles size={14} className="text-[#ff3b6b]" />
            Need inspiration? Tap to load
          </div>
          <div className="flex flex-wrap gap-2">
            {PROMPTS_2027.map((p, i) => (
              <button
                key={i}
                type="button"
                onClick={() => applyPrompt(p)}
                className="flex items-start gap-2 text-left text-xs leading-snug px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition-colors"
              >
                <span className="shrink-0" aria-hidden="true">{p.emoji}</span>
                <span>{p.text}</span>
              </button>
            ))}
          </div>
        </div>
      </section>}
      {!full && activity}
      </div>
      {/* Right: My Predictions List */}
      <section className="lg:col-span-7 squircle bg-[#12121d] border border-white/10 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <span className="text-xs font-mono-receipt uppercase tracking-widest text-slate-400">
              Your 2027 Lineup ({myPredictions.length})
            </span>
            <h2 className="font-display text-2xl font-extrabold text-white mt-0.5">
              {formatPossessive(currentUser.displayName)} Picks
            </h2>
            {canAddPick && (
              <p className="text-xs text-slate-400 mt-1">
                {leagueId
                  ? 'Each pick saves automatically.'
                  : 'Drafts save on this device until you join a league.'}
                {leagueId && !scoringOpen && ' Picks lock on 1 January. You can mark hits and misses from then.'}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isLocked && myPredictions.length > 0 && onClearPredictions && (
              <button
                type="button"
                onClick={() => setClearConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/40 text-slate-300 hover:text-rose-300 font-semibold text-xs transition-colors"
              >
                <Trash2 size={13} />
                Clear picks
              </button>
            )}
            {canAddPick && <button
              type="button"
              onClick={onOpenReceipt}
              className="px-4 py-2 rounded-full bg-[#ff3b6b] hover:bg-[#ff527d] text-white font-bold text-sm transition-colors shadow-lg shadow-[#ff3b6b]/20"
            >
              Print receipt
            </button>}
          </div>
        </div>

        {showRecoveryNudge && leagueId && myPredictions.length > 0 && <div className="border-y border-white/10 py-3 text-sm">
          <p className="font-bold flex items-center gap-2"><KeyRound size={16}/>Keep your slip safe</p>
          {showCode && <p className="mt-1 text-slate-300">Switching phones or browsers? Save your private recovery code to get your picks back. Keep it out of the group chat.</p>}
          {showCode && <div className="mt-3 rounded-xl bg-black/40 p-3 flex flex-wrap items-center justify-between gap-2">
            <code className="select-all font-mono-receipt text-[#c8ff00]">{recoveryCode}</code>
            <button type="button" className="bg-white/10 rounded-lg px-3 py-2" onClick={onCopyCode}>{copiedCode?'Copied':'Copy'}</button>
          </div>}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="py-3 text-[#c8ff00] font-bold" aria-expanded={showCode} onClick={()=>setShowCode(v=>!v)}>{showCode?'Hide code':'View code'}</button>
            <button type="button" className="py-3 text-slate-300" onClick={onDismissRecoveryNudge}>I’ve saved it</button>
          </div>
        </div>}
        {scoringOpen && leagueId && myPredictions.length > 0 && <StatusFilter value={status} onChange={setStatus}/>}
        {myPredictions.length&&!visible.length?<p>No matching picks.</p>:myPredictions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-slate-400">
            <p className="text-lg font-semibold text-white mb-1">{canAddPick ? 'Your 2027 receipt is empty' : 'No predictions submitted'}</p>
            {canAddPick && <p className="text-sm">
              <span className="lg:hidden">Add your first prediction above to start earning points.</span>
              <span className="hidden lg:inline">Add your first prediction on the left to start earning points.</span>
            </p>}
          </div>
        ) : (
          <ul className="space-y-3">
            {visible.map((pred) => {
              const tierInfo = CONFIDENCE_TIERS[pred.tier] || CONFIDENCE_TIERS.safe;
              const vetoed = isPredictionVetoed(pred, memberCount);
              const earned = getPredictionPoints(pred, memberCount);
              const editAvailableCredits = remainingCredits + (tierInfo.cost || 1);
              const isEditing = !isLocked && editingId === pred.id;
              return (
                <li
                  key={pred.id}
                  className={`group p-2 sm:p-4 break-words rounded-2xl border transition-colors ${
                    isEditing ? '' : 'flex items-start gap-1 sm:gap-3.5 max-[380px]:flex-wrap'
                  } ${
                    vetoed
                      ? 'bg-rose-500/5 border-rose-500/30 opacity-75'
                      : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-lg shrink-0"
                            aria-hidden="true"
                          >
                            {getCategoryById(editCategoryId).emoji}
                          </span>
                          <span className="text-xs font-bold uppercase tracking-wider text-[#c8ff00]">
                            Edit pick
                          </span>
                        </div>
                        <span className="text-[11px] font-mono-receipt text-slate-400 shrink-0">
                          {editText.length}/180
                        </span>
                      </div>

                      <textarea
                        aria-label="Edit prediction"
                        rows={3}
                        maxLength={180}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-black/50 border border-[#c8ff00] text-white text-base sm:text-sm focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ff00] resize-none"
                        autoFocus
                      />

                      {/* Inline Emoji Tag Picker */}
                      <div className="flex flex-wrap gap-1.5">
                        {CATEGORIES.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setEditCategoryId(cat.id)}
                            aria-pressed={editCategoryId === cat.id}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                              editCategoryId === cat.id
                                ? 'bg-[#c8ff00]/15 border-[#c8ff00] text-white'
                                : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                            }`}
                          >
                            <span>{cat.emoji}</span>
                            <span>{cat.label}</span>
                          </button>
                        ))}
                      </div>

                      {/* Inline Confidence Tier Picker */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {Object.values(CONFIDENCE_TIERS).map((t) => {
                          const affordable = editAvailableCredits >= t.cost;
                          const active = editTier === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              disabled={!affordable}
                              onClick={() => setEditTier(t.id)}
                              className={`whitespace-nowrap px-2 py-1.5 rounded-lg border text-center text-[11px] font-bold transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                                active
                                  ? 'bg-[#c8ff00]/15 border-[#c8ff00] text-white'
                                  : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                              }`}
                            >
                              {t.label} · {t.cost}cr
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(pred)}
                          disabled={savingEdit || !editText.trim()}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#c8ff00] hover:bg-[#d8ff4d] disabled:opacity-50 text-black text-xs font-bold"
                        >
                          <Check size={13} /> {savingEdit ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditing}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold"
                        >
                          <X size={13} /> Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <span
                        className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-xl shrink-0"
                        aria-hidden="true"
                      >
                        {pred.emoji}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p
                          className={`text-sm sm:text-base font-medium leading-snug ${
                            vetoed ? 'line-through text-slate-400' : 'text-white'
                          }`}
                        >
                          {pred.text}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          <span className="text-[11px] font-mono-receipt font-bold px-2 py-0.5 rounded-md bg-white/10 text-[#c8ff00]">
                            {tierInfo.label.toUpperCase()} ({tierInfo.badge} · {tierInfo.cost}cr)
                          </span>
                          {vetoed ? (
                            (() => {
                              const vetoedMs = timestampToMs(pred.vetoedAt) || timestampToMs(pred.updatedAt);
                              const hasRefund = vetoGrace.active && vetoGrace.refunds.some(r => r.id === pred.id);
                              const remMs = isLocked && hasRefund && vetoedMs ? vetoedMs + VETO_GRACE_MS - Date.now() : 0;
                              return (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 leading-tight">
                                  <Ban size={12} className="shrink-0" />
                                  {remMs > 0
                                    ? `VETOED · ${timeLeft(remMs)} TO REPLACE FREE`
                                    : 'VETOED (TOO OBVIOUS · CREDITS REFUNDED)'}
                                </span>
                              );
                            })()
                          ) : (
                            <>
                              {pred.status === 'hit' && (
                                <span className="whitespace-nowrap inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300">
                                  <CheckCircle2 size={12} /> HIT (+{earned} {Math.abs(earned) === 1 ? 'pt' : 'pts'})
                                </span>
                              )}
                              {pred.status === 'missed' && (
                                <span className="whitespace-nowrap inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300">
                                  <XCircle size={12} /> MISSED
                                </span>
                              )}
                              {pred.loneWolf && (
                                <span className="whitespace-nowrap inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300">
                                  <Flame size={12} /> LONE WOLF +1
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      {leagueId&&!isEditing&&<History pred={pred} members={members}/>}
                      {scoringOpen && leagueId && !vetoed && !isEditing && <Outcomes isHost={isHost} pred={pred} update={onEditPrediction}/>}
                      </div>
                      {!isLocked && (
                        <div className="flex items-center gap-2 shrink-0 max-[380px]:basis-full max-[380px]:justify-end">
                          {!vetoed && confirmDeleteId !== pred.id && (
                            <button
                              type="button"
                              onClick={() => startEditing(pred)}
                              aria-label="Edit prediction"
                              className="p-2 rounded-lg text-slate-500 hover:text-[#c8ff00] hover:bg-[#c8ff00]/10 transition-colors"
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteClick(pred.id)}
                            aria-label={confirmDeleteId === pred.id ? 'Tap again to delete' : 'Delete prediction'}
                            className={`rounded-lg transition-colors ${
                              confirmDeleteId === pred.id
                                ? 'delete-confirm w-20 min-h-11 px-1 py-1.5 bg-rose-500 text-black text-[11px] font-bold'
                                : 'p-2 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10'
                            }`}
                          >
                            {confirmDeleteId === pred.id ? 'Tap again to delete' : <Trash2 size={16} />}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Clear Picks Confirmation Modal */}
      <ModernDialog
        open={clearConfirmOpen}
        onClose={() => {
          if (!clearing) setClearConfirmOpen(false);
        }}
        title="Clear all picks?"
        subtitle={`Remove all ${myPredictions.length} pick${myPredictions.length === 1 ? '' : 's'} from ${leagueName || 'this league'}.`}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-300 leading-relaxed">
            All <span className="font-bold text-[#c8ff00]">{MAX_SLIP_CREDITS} credits</span> will be refunded so you can start fresh. Your name, emoji, recovery code, and league membership stay safe.
          </p>
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={clearing}
              onClick={() => setClearConfirmOpen(false)}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-bold text-sm transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={clearing}
              onClick={async () => {
                if (clearing) return;
                setClearing(true);
                try {
                  await onClearPredictions?.();
                  cancelEditing();
                  setClearConfirmOpen(false);
                } catch {
                  // Error toast already shown by parent
                } finally {
                  setClearing(false);
                }
              }}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-display font-extrabold text-sm transition-colors disabled:opacity-50"
            >
              {clearing ? 'Clearing...' : `Clear ${myPredictions.length} pick${myPredictions.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </ModernDialog>
    </div>
  );
}
