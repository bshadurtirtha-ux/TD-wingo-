import { useEffect, useState } from 'react';
import { Volume2, VolumeX, Play, Sparkles } from 'lucide-react';
import { COPY, Language, PersistedProgress, PlayMode } from './wingoEngine';
import { WingoWheel } from './WingoWheel';

const BACKDROP_URL = '/src/assets/images/wingo_table_backdrop_1797281296504.jpg';

interface TitleScreenProps {
  mode: PlayMode;
  onSelectMode: (mode: PlayMode) => void;
  onStart: (mode: PlayMode) => void;
  progress: PersistedProgress;
  muted: boolean;
  onToggleMute: () => void;
  language: Language;
  onToggleLanguage: () => void;
}

export function TitleScreen({
  mode,
  onSelectMode,
  onStart,
  progress,
  muted,
  onToggleMute,
  language,
  onToggleLanguage,
}: TitleScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const t = COPY[language];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onStart(mode);
      } else if (e.key.toLowerCase() === 'm') {
        onToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onStart, onToggleMute]);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#06110e] text-[#f3efe4] flex flex-col justify-between">
      {/* Generated Casino Felt Backdrop with Fallback */}
      {!imgFailed ? (
        <img
          src={BACKDROP_URL}
          alt="Emerald velvet casino table surface with brass inlay"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 25%, #123c2f 0%, #091e18 55%, #040b09 100%)',
          }}
        />
      )}

      {/* Measured contrast scrim so text maintains >7:1 readability */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#040c0a]/85 via-[#071512]/55 to-[#040a08]/95"
      />

      {/* Minimal perimeter utility controls (top-right only) */}
      <div className="relative z-10 flex items-center justify-end gap-3 px-6 pt-5 sm:px-10">
        <button
          type="button"
          onClick={onToggleLanguage}
          className="h-10 min-w-[44px] px-3 rounded-lg border border-[#d4af37]/30 bg-[#0b1915]/80 text-xs font-semibold tracking-wide text-[#e8d9b0] hover:border-[#e5b94b] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Toggle language"
        >
          {language === 'EN' ? 'EN / हिं' : 'हिं / EN'}
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          className="h-10 w-10 flex items-center justify-center rounded-lg border border-[#d4af37]/30 bg-[#0b1915]/80 text-[#e8d9b0] hover:border-[#e5b94b] hover:text-white transition-colors shrink-0 cursor-pointer"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>

      {/* Center Stage: Title Lockup + Live Rotating Gilded Wheel */}
      <main className="relative z-10 mx-auto w-full max-w-[1160px] flex-1 flex items-center px-6 py-8 sm:px-10">
        <div className="grid w-full grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-12">
          {/* Left Column: Bespoke SVG Lockup & Start Controls */}
          <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left">
            {/* Bespoke Inline SVG Title Lockup */}
            <svg
              viewBox="0 0 420 118"
              className="w-full max-w-[390px] h-auto mb-5"
              role="img"
              aria-label="Wingo Royale — 1-Minute Lottery Wheel & Predictor"
            >
              <defs>
                <linearGradient id="titleGold" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#fff3c4" />
                  <stop offset="48%" stopColor="#e5b94b" />
                  <stop offset="100%" stopColor="#a67c22" />
                </linearGradient>
              </defs>
              {/* Art Deco Brass Crest Accent */}
              <path
                d="M 110 14 L 192 14 L 210 4 L 228 14 L 310 14"
                fill="none"
                stroke="url(#titleGold)"
                strokeWidth="1.5"
                strokeOpacity="0.75"
              />
              <polygon points="210,7 215,14 210,21 205,14" fill="url(#titleGold)" />

              <text
                x="210"
                y="62"
                textAnchor="middle"
                fill="url(#titleGold)"
                fontFamily="var(--font-display)"
                fontSize="44"
                fontWeight="800"
                letterSpacing="0.09em"
              >
                WINGO ROYALE
              </text>

              <line
                x1="70"
                y1="78"
                x2="350"
                y2="78"
                stroke="#d4af37"
                strokeOpacity="0.35"
                strokeWidth="1"
              />

              <text
                x="210"
                y="102"
                textAnchor="middle"
                fill="#d6ccb2"
                fontFamily="var(--font-sans)"
                fontSize="13"
                fontWeight="600"
                letterSpacing="0.22em"
              >
                WHEEL PREDICTOR &amp; TABLE
              </text>
            </svg>

            <p className="max-w-md text-[15px] leading-relaxed text-[#cfc8b6] mb-7">
              {language === 'EN'
                ? 'Spin the precision 10-segment Wingo wheel synced to the 1-minute period clock. Place virtual chip wagers on Color, Big/Small, and Exact Numbers, or switch directly to the deterministic AI Period Predictor.'
                : '1-minute synced Wingo lottery wheel ghumayein. Virtual chips se Color, Big/Small aur Exact Number par game khelein, ya seedha AI Period Predictor use karein.'}
            </p>

            {/* Mode Switcher */}
            <div
              className="inline-flex items-center p-1 rounded-xl bg-[#0c1c18]/90 border border-[#d4af37]/25 mb-6"
              role="radiogroup"
              aria-label="Game Mode"
            >
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'ARCADE'}
                onClick={() => onSelectMode('ARCADE')}
                className={`min-h-[44px] px-5 py-2.5 rounded-lg text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'ARCADE'
                    ? 'bg-[#e5b94b] text-[#0b1310] shadow-sm'
                    : 'text-[#d4ccb8] hover:text-white'
                }`}
              >
                {t.arcadeMode}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'PREDICTOR'}
                onClick={() => onSelectMode('PREDICTOR')}
                className={`min-h-[44px] px-5 py-2.5 rounded-lg text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'PREDICTOR'
                    ? 'bg-[#e5b94b] text-[#0b1310] shadow-sm'
                    : 'text-[#d4ccb8] hover:text-white'
                }`}
              >
                {t.predictorMode}
              </button>
            </div>

            {/* Primary Start CTA */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4 mb-7">
              <button
                type="button"
                onClick={() => onStart(mode)}
                className="group min-h-[52px] px-9 py-3.5 rounded-xl bg-gradient-to-b from-[#f4d47c] to-[#d4a234] text-[#0a120f] font-bold text-base tracking-wide shadow-[0_8px_28px_rgba(229,185,75,0.3)] hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {mode === 'ARCADE' ? (
                  <Play className="h-4 w-4 fill-current" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>{mode === 'ARCADE' ? t.startPlaying : t.enterPredictor}</span>
              </button>
            </div>

            {/* Quiet Unboxed Career Stats Line */}
            {progress.roundsPlayed > 0 && (
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-3 gap-y-1 text-xs text-[#b8b09c] tabular-nums">
                <span>
                  Bankroll <strong className="text-[#f3efe4]">{progress.coins.toLocaleString()}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  High Score <strong className="text-[#e5b94b]">{progress.highScore.toLocaleString()}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Best Streak <strong className="text-[#f3efe4]">{progress.bestStreak}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Rounds <strong className="text-[#f3efe4]">{progress.roundsPlayed}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Right Column: Live Gently Spinning Wheel Centerpiece */}
          <div className="lg:col-span-6 flex items-center justify-center">
            <WingoWheel
              spinCommand={null}
              statusLabel="WINGO 1M"
              highlightedNumber={null}
              predictedHintNumber={null}
              ambientIdle={true}
              sizeClass="w-[290px] h-[290px] sm:w-[360px] sm:h-[360px] lg:w-[410px] lg:h-[410px]"
            />
          </div>
        </div>
      </main>

      {/* Single Flat Control-Hint Footer Line */}
      <footer className="relative z-10 px-6 pb-5 text-center">
        <p className="text-xs tracking-wide text-[#9fa8a0] font-mono">{t.controlsHint}</p>
      </footer>
    </div>
  );
}
