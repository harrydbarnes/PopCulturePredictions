import React, { useState } from 'react';
import { Plus, Sparkles, Trash2, CheckCircle2, XCircle, Clock, Flame } from 'lucide-react';
import { CATEGORIES, CONFIDENCE_TIERS, getCategoryById, getPredictionPoints } from '../lib/scoring';

const PROMPTS_2027 = [
  { category: 'music', emoji: '🎵', tier: 'bold', text: 'Rihanna finally announces a 2027 stadium world tour' },
  { category: 'film', emoji: '🎬', tier: 'safe', text: 'A video game adaptation crosses $1B at the global box office' },
  { category: 'drama', emoji: '💔', tier: 'bold', text: 'Hollywood power couple splits right before awards season' },
  { category: 'death', emoji: '💀', tier: 'safe', text: 'Major legacy social media platform shuts down for good' },
  { category: 'gaming', emoji: '🎮', tier: 'wildcard', text: 'Half-Life 3 gets a surprise teaser trailer' },
  { category: 'awards', emoji: '🏆', tier: 'bold', text: 'A debut artist sweeps all 4 main Grammy categories' },
];

export default function PredictionBuilder({
  predictions,
  currentUser,
  onAddPrediction,
  onDeletePrediction,
  onOpenReceipt,
}) {
  const [text, setText] = useState('');
  const [categoryId, setCategoryId] = useState('music');
  const [tier, setTier] = useState('bold');
  const [submitting, setSubmitting] = useState(false);

  const myPredictions = predictions.filter((p) => p.uid === currentUser.uid);
  const selectedCategory = getCategoryById(categoryId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onAddPrediction({
        text: trimmed,
        category: selectedCategory.id,
        emoji: selectedCategory.emoji,
        tier,
      });
      setText('');
    } finally {
      setSubmitting(false);
    }
  };

  const applyPrompt = (prompt) => {
    setCategoryId(prompt.category);
    setTier(prompt.tier);
    setText(prompt.text);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Composer */}
      <section className="lg:col-span-5 squircle bg-[#12121d] border border-white/10 p-6 shadow-xl">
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

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Emoji Category Tag Picker */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              1. Pick an Emoji Tag
            </label>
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
          </div>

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
                className="w-full pl-12 pr-4 py-3 rounded-xl bg-black/40 border border-white/15 text-white placeholder:text-slate-500 focus:outline-none focus:border-[#c8ff00] transition-colors resize-none text-sm"
              />
            </div>
            <div className="flex justify-between text-xs text-slate-500 mt-1">
              <span>Tagged with {selectedCategory.emoji} {selectedCategory.label}</span>
              <span>{text.length}/180</span>
            </div>
          </div>

          {/* Confidence Tier */}
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              3. Confidence Tier (Points on Hit)
            </span>
            <div className="grid grid-cols-3 gap-2">
              {Object.values(CONFIDENCE_TIERS).map((t) => (
                <label
                  key={t.id}
                  className="tier-option cursor-pointer rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col items-center text-center transition-colors hover:bg-white/[0.06]"
                >
                  <input
                    type="radio"
                    name="confidence-tier"
                    value={t.id}
                    checked={tier === t.id}
                    onChange={() => setTier(t.id)}
                    className="sr-only"
                  />
                  <span className="text-xs font-mono-receipt font-bold text-[#c8ff00]">{t.badge}</span>
                  <span className="text-sm font-bold text-white mt-0.5">{t.label}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={!text.trim() || submitting}
            className="w-full py-3.5 px-5 rounded-xl bg-[#c8ff00] hover:bg-[#d8ff4d] disabled:opacity-40 text-black font-display font-extrabold text-base flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
          >
            <Plus size={18} strokeWidth={3} />
            Add to My 2027 Receipt
          </button>
        </form>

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
                className="text-left text-xs px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition-colors"
              >
                {p.emoji} {p.text.slice(0, 34)}...
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Right: My Predictions List */}
      <section className="lg:col-span-7 squircle bg-[#12121d] border border-white/10 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <span className="text-xs font-mono-receipt uppercase tracking-widest text-slate-400">
              Your 2027 Lineup ({myPredictions.length})
            </span>
            <h2 className="font-display text-2xl font-extrabold text-white mt-0.5">
              {currentUser.displayName}&apos;s Picks
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenReceipt}
            className="px-4 py-2 rounded-full bg-[#ff3b6b] hover:bg-[#ff527d] text-white font-bold text-sm transition-colors shadow-lg shadow-[#ff3b6b]/20"
          >
            Preview Receipt Card
          </button>
        </div>

        {myPredictions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-slate-400">
            <p className="text-lg font-semibold text-white mb-1">Your 2027 receipt is empty</p>
            <p className="text-sm">
              <span className="lg:hidden">Add your first prediction above to start earning points.</span>
              <span className="hidden lg:inline">Add your first prediction on the left to start earning points.</span>
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {myPredictions.map((pred) => {
              const tierInfo = CONFIDENCE_TIERS[pred.tier] || CONFIDENCE_TIERS.safe;
              const earned = getPredictionPoints(pred);
              return (
                <li
                  key={pred.id}
                  className="group flex items-start gap-3.5 p-4 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-white/20 transition-colors"
                >
                  <span
                    className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-xl shrink-0"
                    aria-hidden="true"
                  >
                    {pred.emoji}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm sm:text-base font-medium text-white leading-snug">
                      {pred.text}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <span className="text-[11px] font-mono-receipt font-bold px-2 py-0.5 rounded-md bg-white/10 text-[#c8ff00]">
                        {tierInfo.label.toUpperCase()} ({tierInfo.badge})
                      </span>
                      {pred.status === 'hit' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300">
                          <CheckCircle2 size={12} /> HIT (+{earned} pts)
                        </span>
                      )}
                      {pred.status === 'missed' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300">
                          <XCircle size={12} /> MISSED
                        </span>
                      )}
                      {pred.status === 'pending' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white/5 text-slate-400">
                          <Clock size={12} /> PENDING
                        </span>
                      )}
                      {pred.loneWolf && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300">
                          <Flame size={12} /> LONE WOLF +2
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeletePrediction(pred.id)}
                    aria-label="Delete prediction"
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
