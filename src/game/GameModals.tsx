import { Play, RotateCcw, Home, ArrowLeftRight } from 'lucide-react';
import { COPY, Language, PersistedProgress, PlayMode } from './wingoEngine';

interface GameModalsProps {
  kind: 'PAUSED' | 'GAME_OVER';
  mode: PlayMode;
  progress: PersistedProgress;
  language: Language;
  onResume: () => void;
  onSwitchMode: (mode: PlayMode) => void;
  onResetBankroll: () => void;
  onReturnTitle: () => void;
}

export function GameModals({
  kind,
  mode,
  progress,
  language,
  onResume,
  onSwitchMode,
  onResetBankroll,
  onReturnTitle,
}: GameModalsProps) {
  const t = COPY[language];
  const winRate =
    progress.roundsPlayed > 0
      ? Math.round((progress.winsCount / progress.roundsPlayed) * 100)
      : 0;
  const predictorTotal = progress.predictorHits + progress.predictorMisses;
  const predictorRate =
    predictorTotal > 0 ? Math.round((progress.predictorHits / predictorTotal) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#d4af37]/35 bg-[#0c1a16] p-7 shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-[#f3efe4]">
        <h2
          id="modal-title"
          className="font-display text-2xl font-bold tracking-wide text-[#f2d074] mb-2"
        >
          {kind === 'GAME_OVER' ? t.bankruptTitle : t.pausedTitle}
        </h2>

        <p className="text-sm text-[#c4beae] mb-6 leading-relaxed">
          {kind === 'GAME_OVER'
            ? t.bankruptSub
            : language === 'EN'
              ? 'The 1-minute period clock continues syncing in the background. Resume whenever you are ready.'
              : '1-minute period clock background mein sync hota rahega. Jab ready hon tab wapas khelein.'}
        </p>

        {/* Clean Tabular Session Summary */}
        <div className="grid grid-cols-2 gap-y-4 gap-x-6 border-y border-[#d4af37]/15 py-5 mb-6 tabular-nums">
          <div>
            <div className="text-xs text-[#9ca8a1]">Bankroll</div>
            <div className="text-lg font-mono font-bold text-[#f3efe4]">
              {progress.coins.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9ca8a1]">Peak Bankroll</div>
            <div className="text-lg font-mono font-bold text-[#e5b94b]">
              {progress.highScore.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9ca8a1]">Best Streak</div>
            <div className="text-lg font-mono font-bold text-[#f3efe4]">
              {progress.bestStreak}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9ca8a1]">
              {mode === 'ARCADE' ? 'Arcade Win Rate' : 'Predictor Hit Rate'}
            </div>
            <div className="text-lg font-mono font-bold text-[#10b981]">
              {mode === 'ARCADE'
                ? `${winRate}% (${progress.winsCount}/${progress.roundsPlayed})`
                : predictorTotal > 0
                  ? `${predictorRate}% (${progress.predictorHits}/${predictorTotal})`
                  : '—'}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-3">
          {kind === 'PAUSED' ? (
            <button
              type="button"
              onClick={onResume}
              className="min-h-[48px] w-full rounded-xl bg-gradient-to-b from-[#f4d47c] to-[#d4a234] px-5 py-3 text-sm font-bold text-[#0a120f] hover:brightness-105 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{t.resume}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onResetBankroll}
              className="min-h-[48px] w-full rounded-xl bg-gradient-to-b from-[#f4d47c] to-[#d4a234] px-5 py-3 text-sm font-bold text-[#0a120f] hover:brightness-105 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t.playAgain}</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSwitchMode(mode === 'ARCADE' ? 'PREDICTOR' : 'ARCADE')}
              className="min-h-[44px] rounded-xl border border-[#d4af37]/30 bg-[#12251f] px-4 py-2.5 text-xs font-semibold text-[#e6dec8] hover:border-[#e5b94b] hover:text-white transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>{mode === 'ARCADE' ? t.predictorMode : t.arcadeMode}</span>
            </button>

            {kind === 'PAUSED' && (
              <button
                type="button"
                onClick={onResetBankroll}
                className="min-h-[44px] rounded-xl border border-[#d4af37]/30 bg-[#12251f] px-4 py-2.5 text-xs font-semibold text-[#e6dec8] hover:border-[#e5b94b] hover:text-white transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.restartSession}</span>
              </button>
            )}

            {kind === 'GAME_OVER' && (
              <button
                type="button"
                onClick={onReturnTitle}
                className="min-h-[44px] rounded-xl border border-[#d4af37]/30 bg-[#12251f] px-4 py-2.5 text-xs font-semibold text-[#e6dec8] hover:border-[#e5b94b] hover:text-white transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Home className="h-3.5 w-3.5" />
                <span>{t.returnTitle}</span>
              </button>
            )}
          </div>

          {kind === 'PAUSED' && (
            <button
              type="button"
              onClick={onReturnTitle}
              className="min-h-[44px] w-full rounded-xl text-xs font-medium text-[#9fa8a0] hover:text-[#f3efe4] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Home className="h-3.5 w-3.5" />
              <span>{t.returnTitle}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
