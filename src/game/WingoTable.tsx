import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Volume2,
  VolumeX,
  RotateCw,
  Sparkles,
  Trash2,
  Repeat,
  Check,
  X,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  BetTarget,
  CHIP_VALUES,
  COPY,
  Language,
  PersistedProgress,
  PlacedBet,
  PlayMode,
  RoundRecord,
  WingoPrediction,
  WingoPrimaryColor,
  WingoSize,
  betKey,
  computeWingoPrediction,
  drawFairArcadeNumber,
  evaluateBetPayout,
  generateCurrentPeriod,
  getWingoNumberInfo,
  incrementPeriodString,
} from './wingoEngine';
import { SpinCommand, WingoWheel } from './WingoWheel';
import { soundEngine } from './soundEngine';

const BACKDROP_URL = '/src/assets/images/wingo_table_backdrop_1797281296504.jpg';

interface WingoTableProps {
  mode: PlayMode;
  onSwitchMode: (mode: PlayMode) => void;
  progress: PersistedProgress;
  onUpdateProgress: (updater: (prev: PersistedProgress) => PersistedProgress) => void;
  muted: boolean;
  onToggleMute: () => void;
  language: Language;
  onToggleLanguage: () => void;
  onPause: () => void;
  onBankrupt: () => void;
  onParticleBurst: (x: number, y: number, colors: string[], count?: number) => void;
}

interface SpinOutcomeBanner {
  period: string;
  number: number;
  mode: PlayMode;
  wagered?: number;
  payout?: number;
  net?: number;
  prediction?: WingoPrediction | null;
  loggedVerdict?: 'HIT' | 'MISS' | null;
}

export function WingoTable({
  mode,
  onSwitchMode,
  progress,
  onUpdateProgress,
  muted,
  onToggleMute,
  language,
  onToggleLanguage,
  onPause,
  onBankrupt,
  onParticleBurst,
}: WingoTableProps) {
  const t = COPY[language];

  // 1-Minute Synced Clock & Period Input
  const [secondsLeft, setSecondsLeft] = useState<number>(() => 60 - new Date().getSeconds());
  const [periodInput, setPeriodInput] = useState<string>(() => generateCurrentPeriod());
  const [imgFailed, setImgFailed] = useState(false);

  // Spin & Wheel State
  const [spinCommand, setSpinCommand] = useState<SpinCommand | null>(null);
  const [isSpinning, setIsSpinning] = useState(false);
  const [highlightedNumber, setHighlightedNumber] = useState<number | null>(null);
  const [jackpotShake, setJackpotShake] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  // Arcade Wager State
  const [selectedChip, setSelectedChip] = useState<number>(50);
  const [bets, setBets] = useState<PlacedBet[]>([]);
  const [lastRoundBets, setLastRoundBets] = useState<PlacedBet[]>([]);
  const [scannedPrediction, setScannedPrediction] = useState<WingoPrediction | null>(null);

  // Outcome Panel State
  const [outcome, setOutcome] = useState<SpinOutcomeBanner | null>(null);

  // Refs to hold active spin context cleanly without stale closures
  const activeSpinMetaRef = useRef<{
    period: string;
    mode: PlayMode;
    bets: PlacedBet[];
    prediction: WingoPrediction | null;
  } | null>(null);
  const spinCounterRef = useRef<number>(0);

  const totalWager = useMemo(
    () => bets.reduce((sum, b) => sum + b.amount, 0),
    [bets]
  );

  // Show temporary non-blocking notice
  const showNotice = useCallback((msg: string) => {
    setFeedbackNotice(msg);
  }, []);

  useEffect(() => {
    if (!feedbackNotice) return;
    const timer = window.setTimeout(() => setFeedbackNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [feedbackNotice]);

  // 1-Minute Synced Countdown & Automatic Period Rollover
  useEffect(() => {
    let lastSec = 60 - new Date().getSeconds();
    const interval = window.setInterval(() => {
      const sec = 60 - new Date().getSeconds();
      setSecondsLeft(sec);
      if (sec <= 5 && sec !== lastSec) {
        soundEngine.playCountdownTick();
      }
      if (sec === 60 && lastSec !== 60) {
        setPeriodInput((prev) => incrementPeriodString(prev));
        setScannedPrediction(null);
      }
      lastSec = sec;
    }, 500);
    return () => window.clearInterval(interval);
  }, []);

  // History Tape Management (max 8 items, matches user's original Wingo logic)
  const addHistoryNumber = useCallback(
    (num: number) => {
      soundEngine.playChipClick(num % 4);
      onUpdateProgress((prev) => {
        const next = [...prev.historyTape, num].slice(-8);
        return { ...prev, historyTape: next };
      });
      setScannedPrediction(null);
    },
    [onUpdateProgress]
  );

  const clearHistoryTape = useCallback(() => {
    soundEngine.playChipClick(-2);
    onUpdateProgress((prev) => ({ ...prev, historyTape: [] }));
    setScannedPrediction(null);
  }, [onUpdateProgress]);

  // Arcade Wager Placement
  const placeBet = useCallback(
    (target: BetTarget, explicitAmount?: number) => {
      if (isSpinning) return;
      const chipAmt = explicitAmount ?? selectedChip;
      if (chipAmt <= 0) return;

      const available = progress.coins - totalWager;
      if (available < chipAmt) {
        showNotice(t.insufficientCoins);
        soundEngine.playLossThud();
        return;
      }

      soundEngine.playChipClick(target.kind === 'NUMBER' ? 2 : 0);
      const key = betKey(target);
      setBets((prev) => {
        const idx = prev.findIndex((b) => betKey(b.target) === key);
        if (idx >= 0) {
          const clone = [...prev];
          clone[idx] = { ...clone[idx], amount: clone[idx].amount + chipAmt };
          return clone;
        }
        return [...prev, { id: key, target, amount: chipAmt }];
      });
    },
    [isSpinning, progress.coins, selectedChip, showNotice, t.insufficientCoins, totalWager]
  );

  const clearAllBets = useCallback(() => {
    if (isSpinning || bets.length === 0) return;
    soundEngine.playChipClick(-2);
    setBets([]);
  }, [bets.length, isSpinning]);

  const repeatPreviousBets = useCallback(() => {
    if (isSpinning || lastRoundBets.length === 0) return;
    const needed = lastRoundBets.reduce((s, b) => s + b.amount, 0);
    if (needed > progress.coins) {
      showNotice(t.insufficientCoins);
      soundEngine.playLossThud();
      return;
    }
    soundEngine.playChipClick(1);
    setBets(lastRoundBets.map((b) => ({ ...b })));
  }, [isSpinning, lastRoundBets, progress.coins, showNotice, t.insufficientCoins]);

  // Run AI Pattern Scan (in Arcade Mode, reveals prediction hint before spin)
  const runPatternScan = useCallback(() => {
    const period = periodInput.trim();
    if (!period) {
      showNotice(t.enterPeriodError);
      return;
    }
    const pred = computeWingoPrediction(period, progress.historyTape);
    setScannedPrediction(pred);
    soundEngine.playScanShimmer();
  }, [periodInput, progress.historyTape, showNotice, t.enterPeriodError]);

  const followScannedPick = useCallback(() => {
    if (!scannedPrediction || isSpinning) return;
    const info = scannedPrediction.info;
    // Place chip on predicted Primary Color + Big/Small if bankroll allows
    const chip = selectedChip;
    const available = progress.coins - totalWager;
    if (available < chip) {
      showNotice(t.insufficientCoins);
      return;
    }
    placeBet({ kind: 'COLOR', value: info.primaryColor }, chip);
    if (available >= chip * 2) {
      placeBet({ kind: 'SIZE', value: info.bigSmall }, chip);
    }
  }, [isSpinning, placeBet, progress.coins, scannedPrediction, selectedChip, showNotice, t.insufficientCoins, totalWager]);

  // Trigger Wheel Spin (handles BOTH Predictor Mode and Arcade Mode)
  const triggerSpin = useCallback(() => {
    if (isSpinning) return;
    const period = periodInput.trim();
    if (!period) {
      showNotice(t.enterPeriodError);
      return;
    }

    if (mode === 'PREDICTOR') {
      const pred = computeWingoPrediction(period, progress.historyTape);
      setScannedPrediction(pred);
      setOutcome(null);
      setIsSpinning(true);
      soundEngine.playScanShimmer();

      activeSpinMetaRef.current = {
        period,
        mode: 'PREDICTOR',
        bets: [],
        prediction: pred,
      };
      spinCounterRef.current += 1;
      setSpinCommand({
        id: spinCounterRef.current,
        targetNumber: pred.number,
        durationMs: 2600,
      });
      return;
    }

    // ARCADE MODE
    if (bets.length === 0) {
      showNotice(t.needBetError);
      return;
    }

    const wagered = bets.reduce((s, b) => s + b.amount, 0);
    if (wagered > progress.coins) {
      showNotice(t.insufficientCoins);
      return;
    }

    const drawn = drawFairArcadeNumber(scannedPrediction);
    setLastRoundBets(bets.map((b) => ({ ...b })));
    setOutcome(null);
    setIsSpinning(true);

    // Deduct wager immediately upon spin commit
    onUpdateProgress((prev) => ({
      ...prev,
      coins: Math.max(0, prev.coins - wagered),
    }));

    activeSpinMetaRef.current = {
      period,
      mode: 'ARCADE',
      bets: bets.map((b) => ({ ...b })),
      prediction: scannedPrediction,
    };

    spinCounterRef.current += 1;
    setSpinCommand({
      id: spinCounterRef.current,
      targetNumber: drawn,
      durationMs: 2800,
    });
  }, [
    bets,
    isSpinning,
    mode,
    onUpdateProgress,
    periodInput,
    progress.coins,
    progress.historyTape,
    scannedPrediction,
    showNotice,
    t.enterPeriodError,
    t.insufficientCoins,
    t.needBetError,
  ]);

  // Called when WingoWheel physically settles on the winning segment
  const handleSpinComplete = useCallback(
    (landedNumber: number, wheelCenter: { x: number; y: number }) => {
      const meta = activeSpinMetaRef.current;
      setIsSpinning(false);
      setHighlightedNumber(landedNumber);

      if (!meta) return;
      const info = getWingoNumberInfo(landedNumber);

      if (meta.mode === 'PREDICTOR') {
        soundEngine.playWinChord(landedNumber === 0 || landedNumber === 5);
        const burstColors = [info.hex, '#e5b94b', '#fff5cc'];
        if (info.secondaryHex) burstColors.push(info.secondaryHex);
        onParticleBurst(wheelCenter.x, wheelCenter.y, burstColors, 34);

        const rec: RoundRecord = {
          id: `${Date.now()}-${landedNumber}`,
          period: meta.period,
          number: landedNumber,
          info,
          mode: 'PREDICTOR',
          predictedNumber: landedNumber,
          predictionHit: null,
          timestamp: Date.now(),
        };

        setOutcome({
          period: meta.period,
          number: landedNumber,
          mode: 'PREDICTOR',
          prediction: meta.prediction,
          loggedVerdict: null,
        });

        onUpdateProgress((prev) => ({
          ...prev,
          recentRounds: [rec, ...prev.recentRounds].slice(0, 20),
        }));
        return;
      }

      // ARCADE MODE payout resolution
      const wagered = meta.bets.reduce((s, b) => s + b.amount, 0);
      const payout = meta.bets.reduce((s, b) => s + evaluateBetPayout(b, landedNumber), 0);
      const net = payout - wagered;
      const hitExact = meta.bets.some(
        (b) => b.target.kind === 'NUMBER' && b.target.value === landedNumber
      );

      if (payout > 0) {
        const isJackpot = hitExact || payout >= wagered * 3.5;
        soundEngine.playWinChord(isJackpot);
        const burstColors = [info.hex, '#e5b94b', '#fff4c2'];
        if (info.secondaryHex) burstColors.push(info.secondaryHex);
        onParticleBurst(wheelCenter.x, wheelCenter.y, burstColors, isJackpot ? 56 : 32);

        if (isJackpot) {
          setJackpotShake(true);
          window.setTimeout(() => setJackpotShake(false), 380);
        }
      } else {
        soundEngine.playLossThud();
      }

      const rec: RoundRecord = {
        id: `${Date.now()}-${landedNumber}`,
        period: meta.period,
        number: landedNumber,
        info,
        mode: 'ARCADE',
        wagered,
        payout,
        net,
        predictedNumber: meta.prediction?.number,
        timestamp: Date.now(),
      };

      setOutcome({
        period: meta.period,
        number: landedNumber,
        mode: 'ARCADE',
        wagered,
        payout,
        net,
        prediction: meta.prediction,
      });

      setBets([]);
      setScannedPrediction(null);
      setPeriodInput((prev) => incrementPeriodString(prev));

      let coinsAfter = 0;
      onUpdateProgress((prev) => {
        coinsAfter = prev.coins + payout;
        const won = payout > 0;
        const nextStreak = won ? prev.currentStreak + 1 : 0;
        return {
          ...prev,
          coins: coinsAfter,
          highScore: Math.max(prev.highScore, coinsAfter),
          currentStreak: nextStreak,
          bestStreak: Math.max(prev.bestStreak, nextStreak),
          roundsPlayed: prev.roundsPlayed + 1,
          winsCount: prev.winsCount + (won ? 1 : 0),
          historyTape: [...prev.historyTape, landedNumber].slice(-8),
          recentRounds: [rec, ...prev.recentRounds].slice(0, 20),
        };
      });

      // Trigger Bankrupt modal cleanly after short beat so player sees the final landing
      window.setTimeout(() => {
        if (coinsAfter <= 0) {
          onBankrupt();
        }
      }, 950);
    },
    [onBankrupt, onParticleBurst, onUpdateProgress]
  );

  // Predictor Hit/Miss Feedback Logging
  const logPredictorVerdict = useCallback(
    (verdict: 'HIT' | 'MISS') => {
      if (!outcome || outcome.mode !== 'PREDICTOR' || outcome.loggedVerdict) return;
      if (verdict === 'HIT') {
        soundEngine.playWinChord(false);
      } else {
        soundEngine.playChipClick(-1);
      }
      setOutcome((prev) => (prev ? { ...prev, loggedVerdict: verdict } : prev));
      onUpdateProgress((prev) => {
        const updatedRounds = [...prev.recentRounds];
        if (updatedRounds.length > 0 && updatedRounds[0].period === outcome.period) {
          updatedRounds[0] = {
            ...updatedRounds[0],
            predictionHit: verdict === 'HIT',
          };
        }
        return {
          ...prev,
          predictorHits: prev.predictorHits + (verdict === 'HIT' ? 1 : 0),
          predictorMisses: prev.predictorMisses + (verdict === 'MISS' ? 1 : 0),
          historyTape:
            verdict === 'HIT'
              ? [...prev.historyTape, outcome.number].slice(-8)
              : prev.historyTape,
          recentRounds: updatedRounds,
        };
      });
      setPeriodInput((prev) => incrementPeriodString(prev));
    },
    [onUpdateProgress, outcome]
  );

  // Keyboard shortcuts (Space to spin, 0-9 quick number pick, M mute, Esc pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (e.key === 'Escape') {
        e.preventDefault();
        onPause();
        return;
      }
      if (isTyping) return;

      if (e.key === ' ') {
        e.preventDefault();
        triggerSpin();
      } else if (e.key.toLowerCase() === 'm') {
        onToggleMute();
      } else if (/^[0-9]$/.test(e.key)) {
        const num = Number(e.key);
        if (mode === 'PREDICTOR') {
          addHistoryNumber(num);
        } else {
          placeBet({ kind: 'NUMBER', value: num });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addHistoryNumber, mode, onPause, onToggleMute, placeBet, triggerSpin]);

  // Derived stats for HUD & Predictor trend summary
  const predictorTotal = progress.predictorHits + progress.predictorMisses;
  const predictorRate =
    predictorTotal > 0 ? Math.round((progress.predictorHits / predictorTotal) * 100) : null;

  const tapeBigCount = progress.historyTape.filter((n) => n >= 5).length;
  const tapeSmallCount = progress.historyTape.length - tapeBigCount;

  const betAmountFor = (target: BetTarget) => {
    const key = betKey(target);
    return bets.find((b) => b.id === key)?.amount ?? 0;
  };

  const wheelStatusLabel = isSpinning
    ? mode === 'PREDICTOR'
      ? t.analysing
      : t.spinning
    : outcome
      ? t.aiDone
      : t.ready;

  const outcomeInfo = outcome ? getWingoNumberInfo(outcome.number) : null;

  return (
    <div
      className={`relative min-h-screen w-full overflow-x-hidden bg-[#06110e] text-[#f3efe4] flex flex-col ${
        jackpotShake ? 'animate-jackpot-shake' : ''
      }`}
    >
      {/* Subtle Parlor Velvet Backdrop */}
      {!imgFailed ? (
        <img
          src={BACKDROP_URL}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-30"
        />
      ) : null}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#040c0a]/88 via-[#071512]/78 to-[#040a08]/95"
      />

      {/* Perimeter Game HUD (Unobtrusive, Tabular Numerals, Zero Pill Islands) */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-4 border-b border-[#d4af37]/20 bg-[#071310]/85 px-4 py-3 sm:px-8">
        {/* Left: Compact Game Mark + Mode Toggle */}
        <div className="flex items-center gap-4">
          <span className="font-display text-base sm:text-lg font-bold tracking-wider text-[#f2d074] whitespace-nowrap shrink-0">
            WINGO ROYALE
          </span>

          <div
            className="inline-flex items-center rounded-lg bg-[#0d1f1a] p-0.5 border border-[#d4af37]/20"
            role="tablist"
            aria-label="Table Mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'ARCADE'}
              disabled={isSpinning}
              onClick={() => {
                soundEngine.playChipClick(0);
                onSwitchMode('ARCADE');
              }}
              className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                mode === 'ARCADE'
                  ? 'bg-[#e5b94b] text-[#09120f]'
                  : 'text-[#bfb9a8] hover:text-white'
              }`}
            >
              {t.arcadeMode}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'PREDICTOR'}
              disabled={isSpinning}
              onClick={() => {
                soundEngine.playChipClick(1);
                onSwitchMode('PREDICTOR');
              }}
              className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                mode === 'PREDICTOR'
                  ? 'bg-[#e5b94b] text-[#09120f]'
                  : 'text-[#bfb9a8] hover:text-white'
              }`}
            >
              {t.predictorMode}
            </button>
          </div>
        </div>

        {/* Center: Live 1-Minute Synced Countdown */}
        <div className="flex items-center gap-3 text-sm tabular-nums">
          <span className="text-[#9fa8a0] text-xs font-medium">1-Min Clock</span>
          <span
            className={`font-mono text-base font-bold ${
              secondsLeft <= 10 ? 'text-[#f59e0b]' : 'text-[#10b981]'
            }`}
          >
            {String(secondsLeft).padStart(2, '0')}s
          </span>
          {secondsLeft <= 10 && (
            <span className="text-xs font-semibold text-[#f59e0b]">Closing</span>
          )}
        </div>

        {/* Right: Bankroll / Hit Rate + Utility Icons */}
        <div className="flex items-center gap-4 tabular-nums">
          <div className="hidden sm:flex items-center gap-3 text-xs text-[#b8b19f]">
            {mode === 'ARCADE' ? (
              <>
                <span>
                  Coins{' '}
                  <strong className="font-mono text-sm text-[#f2d074]">
                    {(progress.coins - totalWager).toLocaleString()}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Streak <strong className="font-mono text-sm text-[#f3efe4]">{progress.currentStreak}</strong>
                </span>
              </>
            ) : (
              <>
                <span>
                  Hit Rate{' '}
                  <strong className="font-mono text-sm text-[#10b981]">
                    {predictorRate !== null ? `${predictorRate}%` : '—'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Logged{' '}
                  <strong className="font-mono text-sm text-[#f3efe4]">
                    {progress.predictorHits}/{predictorTotal}
                  </strong>
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLanguage}
              className="h-9 min-w-[40px] px-2.5 rounded-lg border border-[#d4af37]/25 bg-[#0d1e19] text-xs font-semibold text-[#dfd6be] hover:border-[#e5b94b] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              aria-label="Toggle language"
            >
              {language}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="h-9 w-9 flex items-center justify-center rounded-lg border border-[#d4af37]/25 bg-[#0d1e19] text-[#dfd6be] hover:border-[#e5b94b] hover:text-white transition-colors cursor-pointer"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute / Unmute (M)"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onPause}
              className="h-9 w-9 flex items-center justify-center rounded-lg border border-[#d4af37]/25 bg-[#0d1e19] text-[#dfd6be] hover:border-[#e5b94b] hover:text-white transition-colors cursor-pointer"
              aria-label="Pause game"
              title="Pause (Esc)"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bankroll Summary Strip */}
      <div className="relative z-20 flex sm:hidden items-center justify-between border-b border-[#d4af37]/15 bg-[#091713]/90 px-4 py-2 text-xs text-[#b8b19f] tabular-nums">
        {mode === 'ARCADE' ? (
          <>
            <span>
              Coins{' '}
              <strong className="font-mono text-sm text-[#f2d074]">
                {(progress.coins - totalWager).toLocaleString()}
              </strong>
            </span>
            <span>
              Wager <strong className="font-mono text-sm text-[#f3efe4]">{totalWager}</strong> · Streak{' '}
              <strong className="font-mono text-sm text-[#10b981]">{progress.currentStreak}</strong>
            </span>
          </>
        ) : (
          <>
            <span>
              Hit Rate{' '}
              <strong className="font-mono text-sm text-[#10b981]">
                {predictorRate !== null ? `${predictorRate}%` : '—'}
              </strong>
            </span>
            <span>
              Hits <strong className="font-mono text-sm text-[#f3efe4]">{progress.predictorHits}</strong> /{' '}
              {predictorTotal}
            </span>
          </>
        )}
      </div>

      {/* Main Game Arena: Full-Width 2-Column Casino Layout */}
      <main className="relative z-10 mx-auto w-full max-w-[1320px] flex-1 px-4 py-5 sm:px-8 lg:py-7 flex items-center">
        <div className="grid w-full grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-start">
          {/* LEFT STAGE (5 cols): Precision Gilded Lottery Wheel & Result Reveal */}
          <section
            aria-label="Lottery Wheel Stage"
            className="lg:col-span-5 flex flex-col items-center"
          >
            <WingoWheel
              spinCommand={spinCommand}
              onSpinComplete={handleSpinComplete}
              statusLabel={wheelStatusLabel}
              highlightedNumber={highlightedNumber}
              predictedHintNumber={mode === 'ARCADE' ? (scannedPrediction?.number ?? null) : null}
            />

            {/* Primary Spin Action Controls */}
            <div className="mt-6 w-full max-w-[380px] flex flex-col gap-3">
              <button
                type="button"
                disabled={isSpinning}
                onClick={triggerSpin}
                className="min-h-[52px] w-full rounded-xl bg-gradient-to-b from-[#f4d47c] to-[#d4a234] px-6 py-3 text-base font-bold text-[#09120f] shadow-[0_8px_24px_rgba(229,185,75,0.28)] hover:brightness-105 active:scale-[0.985] transition-all flex items-center justify-center gap-2.5 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
              >
                <RotateCw className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
                <span>{mode === 'PREDICTOR' ? t.analyseAndSpin : t.spinWheel}</span>
              </button>

              {mode === 'ARCADE' && (
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={runPatternScan}
                  className="min-h-[44px] w-full rounded-xl border border-[#d4af37]/35 bg-[#0d1e19]/90 px-4 py-2.5 text-sm font-semibold text-[#f0d890] hover:border-[#e5b94b] hover:bg-[#132922] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{t.scanPattern}</span>
                </button>
              )}
            </div>

            {/* Inline Validation / Feedback Toast */}
            {feedbackNotice && (
              <div
                role="status"
                className="mt-3 w-full max-w-[380px] rounded-lg border border-[#f59e0b]/45 bg-[#2a1f0b]/90 px-4 py-2.5 text-center text-xs font-semibold text-[#fde68a]"
              >
                {feedbackNotice}
              </div>
            )}

            {/* Outcome / Prediction Reveal Readout */}
            <div className="mt-5 w-full max-w-[380px] rounded-xl border border-[#d4af37]/20 bg-[#0b1814]/90 p-4 text-center">
              {isSpinning ? (
                <p className="text-sm text-[#d6ccb2] py-2">{t.scanningMsg}</p>
              ) : outcome && outcomeInfo ? (
                <div className="flex flex-col items-center gap-3">
                  <div className="flex items-center justify-center gap-2 text-xs text-[#9fa8a0] font-mono tabular-nums">
                    <span>Period {outcome.period}</span>
                    {outcome.mode === 'ARCADE' && typeof outcome.net === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            outcome.payout && outcome.payout > 0
                              ? 'text-[#10b981] font-bold'
                              : 'text-[#f87171] font-semibold'
                          }
                        >
                          {outcome.payout && outcome.payout > 0
                            ? `${t.payoutWon} +${outcome.payout.toLocaleString()}`
                            : `${t.payoutMissed} (${outcome.net.toLocaleString()})`}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Clean Structured Result Row (Color + Text, Never Hue-Only) */}
                  <div className="grid w-full grid-cols-3 divide-x divide-[#d4af37]/15 border-y border-[#d4af37]/15 py-2.5">
                    <div className="px-2">
                      <div className="text-[11px] text-[#9fa8a0] mb-0.5">Size</div>
                      <div
                        className="text-sm font-bold tracking-wide"
                        style={{
                          color: outcomeInfo.bigSmall === 'BIG' ? '#f59e0b' : '#38bdf8',
                        }}
                      >
                        {outcomeInfo.bigSmall}
                      </div>
                    </div>
                    <div className="px-2">
                      <div className="text-[11px] text-[#9fa8a0] mb-0.5">Color</div>
                      <div
                        className="text-sm font-bold tracking-wide leading-tight"
                        style={{ color: outcomeInfo.hex }}
                      >
                        {outcomeInfo.colorLabel}
                      </div>
                    </div>
                    <div className="px-2">
                      <div className="text-[11px] text-[#9fa8a0] mb-0.5">Number</div>
                      <div className="font-mono text-base font-bold text-[#f2d074] tabular-nums">
                        {outcome.number}
                      </div>
                    </div>
                  </div>

                  {/* Transparent Formula Breakdown & Hit/Miss Logger for Predictor Mode */}
                  {outcome.mode === 'PREDICTOR' && outcome.prediction && (
                    <div className="w-full space-y-3">
                      <div className="text-[11px] font-mono text-[#a6b0a8] tabular-nums">
                        Sum {outcome.prediction.periodSum} + Last3 {outcome.prediction.lastDigits} + Hist{' '}
                        {outcome.prediction.histSum} = Mod 10 →{' '}
                        <strong className="text-[#f2d074]">{outcome.prediction.number}</strong>
                      </div>

                      {!outcome.loggedVerdict ? (
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => logPredictorVerdict('HIT')}
                            className="min-h-[40px] rounded-lg border border-[#10b981]/45 bg-[#0a261d] px-3 py-2 text-xs font-semibold text-[#6ee7b7] hover:bg-[#10382b] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{t.hitBtn}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => logPredictorVerdict('MISS')}
                            className="min-h-[40px] rounded-lg border border-[#e11d48]/45 bg-[#290d16] px-3 py-2 text-xs font-semibold text-[#fda4af] hover:bg-[#3a1320] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>{t.missBtn}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="text-xs font-semibold text-[#d6ccb2]">
                          {outcome.loggedVerdict === 'HIT'
                            ? 'Recorded as Hit · Period advanced'
                            : 'Recorded as Miss · Period advanced'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[#a6b0a8] py-1.5">
                  {mode === 'PREDICTOR' ? t.predictorIdle : t.placeWagerPrompt}
                </p>
              )}
            </div>
          </section>

          {/* RIGHT STAGE (7 cols): Interactive Felt Controls & Pattern Panel */}
          <section
            aria-label={mode === 'ARCADE' ? 'Arcade Wager Felt' : 'AI Period Predictor Controls'}
            className="lg:col-span-7 rounded-2xl border border-[#d4af37]/25 bg-[#0b1915]/92 p-5 sm:p-7 space-y-6"
          >
            {/* Period Number Row (Always Visible in Both Modes) */}
            <div>
              <div className="flex items-center justify-between gap-3 mb-2">
                <label
                  htmlFor="period-input"
                  className="text-xs font-semibold tracking-wide text-[#cfc6b0]"
                >
                  {t.periodLabel}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playChipClick(0);
                      setPeriodInput(generateCurrentPeriod());
                      setScannedPrediction(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#b7c0b8] hover:text-[#f2d074] transition-colors cursor-pointer"
                    title="Sync to current minute period"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Sync</span>
                  </button>
                  <span className="text-[#4a5750]" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playChipClick(1);
                      setPeriodInput((prev) => incrementPeriodString(prev));
                      setScannedPrediction(null);
                    }}
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-[#b7c0b8] hover:text-[#f2d074] transition-colors cursor-pointer"
                    title="Increment Period by 1"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Next</span>
                  </button>
                </div>
              </div>

              <input
                id="period-input"
                type="text"
                inputMode="numeric"
                value={periodInput}
                onChange={(e) => {
                  setPeriodInput(e.target.value);
                  setScannedPrediction(null);
                }}
                placeholder={t.periodPlaceholder}
                className="w-full min-h-[46px] rounded-xl border border-[#d4af37]/30 bg-[#07110e] px-4 py-2.5 font-mono text-base font-semibold tracking-wider text-[#f7f2e3] placeholder:text-[#66736c] focus:border-[#e5b94b] focus:outline-none tabular-nums"
              />
            </div>

            {/* AI Pattern Scan Preview Strip (Arcade Mode when user runs scan) */}
            {mode === 'ARCADE' && scannedPrediction && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5b94b]/35 bg-[#16271f] px-4 py-3">
                <div className="text-xs sm:text-sm text-[#e7dfc8] tabular-nums">
                  <span className="text-[#e5b94b] font-semibold mr-2">AI Scan:</span>
                  <strong className="font-mono text-base text-white mr-2">
                    {scannedPrediction.number}
                  </strong>
                  <span className="text-[#9fa8a0]" aria-hidden="true">
                    ·
                  </span>{' '}
                  <strong
                    style={{
                      color: scannedPrediction.info.bigSmall === 'BIG' ? '#f59e0b' : '#38bdf8',
                    }}
                  >
                    {scannedPrediction.info.bigSmall}
                  </strong>{' '}
                  <span className="text-[#9fa8a0]" aria-hidden="true">
                    ·
                  </span>{' '}
                  <strong style={{ color: scannedPrediction.info.hex }}>
                    {scannedPrediction.info.colorLabel}
                  </strong>
                </div>
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={followScannedPick}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#e5b94b] text-xs font-bold text-[#09120f] hover:brightness-105 transition-all whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  Follow Pick
                </button>
              </div>
            )}

            {/* MODE-SPECIFIC INTERACTION BOARD */}
            {mode === 'ARCADE' ? (
              <div className="space-y-6">
                {/* Chip Selector & Wager Utilities */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#d4af37]/15 pt-5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#b8b19f] mr-1">Chip</span>
                    {CHIP_VALUES.map((val) => {
                      const active = selectedChip === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            soundEngine.playChipClick(CHIP_VALUES.indexOf(val));
                            setSelectedChip(val);
                          }}
                          className={`h-11 w-11 rounded-full font-mono text-xs font-bold tabular-nums transition-transform cursor-pointer border-2 border-dashed ${
                            active
                              ? 'scale-105 bg-[#e5b94b] text-[#09120f] border-[#fff4c2] shadow-[0_0_16px_rgba(229,185,75,0.45)]'
                              : 'bg-[#122620] text-[#e8dfc9] border-[#d4af37]/45 hover:border-[#e5b94b]'
                          }`}
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#9fa8a0] tabular-nums">
                      {t.wagerTotal}:{' '}
                      <strong className="font-mono text-sm text-[#f2d074]">{totalWager}</strong>
                    </span>
                    <button
                      type="button"
                      disabled={isSpinning || lastRoundBets.length === 0}
                      onClick={repeatPreviousBets}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#d4af37]/25 bg-[#10211c] text-[#dcd4be] hover:border-[#e5b94b] disabled:opacity-35 transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span>{t.repeatBet}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSpinning || bets.length === 0}
                      onClick={clearAllBets}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#d4af37]/25 bg-[#10211c] text-[#dcd4be] hover:border-[#f87171] hover:text-[#fca5a5] disabled:opacity-35 transition-colors inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t.clearBets}</span>
                    </button>
                  </div>
                </div>

                {/* Color Wagers (Green 2x, Violet 4.5x, Red 2x) */}
                <div>
                  <div className="text-xs font-semibold text-[#b8b19f] mb-2.5">
                    Color Wager
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    {(
                      [
                        {
                          value: 'GREEN' as WingoPrimaryColor,
                          label: 'Green',
                          odds: '2x',
                          sub: '1 · 3 · 7 · 9',
                          bg: 'bg-[#09382a] hover:bg-[#0c4836]',
                          border: 'border-[#10b981]/50',
                          accent: 'text-[#6ee7b7]',
                        },
                        {
                          value: 'VIOLET' as WingoPrimaryColor,
                          label: 'Violet',
                          odds: '4.5x',
                          sub: '0 · 5',
                          bg: 'bg-[#2a1242] hover:bg-[#381858]',
                          border: 'border-[#a855f7]/55',
                          accent: 'text-[#d8b4fe]',
                        },
                        {
                          value: 'RED' as WingoPrimaryColor,
                          label: 'Red',
                          odds: '2x',
                          sub: '2 · 4 · 6 · 8',
                          bg: 'bg-[#3d0e1c] hover:bg-[#4f1224]',
                          border: 'border-[#f43f5e]/50',
                          accent: 'text-[#fda4af]',
                        },
                      ] as const
                    ).map((item) => {
                      const amt = betAmountFor({ kind: 'COLOR', value: item.value });
                      return (
                        <button
                          key={item.value}
                          type="button"
                          disabled={isSpinning}
                          onClick={() => placeBet({ kind: 'COLOR', value: item.value })}
                          className={`relative min-h-[68px] rounded-xl border px-3 py-3 text-left transition-all active:scale-[0.98] cursor-pointer disabled:opacity-55 ${item.bg} ${
                            amt > 0
                              ? 'border-[#f2d074] ring-1 ring-[#f2d074]/60'
                              : item.border
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-sm font-bold text-white">{item.label}</span>
                            <span className={`font-mono text-xs font-bold ${item.accent}`}>
                              {item.odds}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between">
                            <span className="font-mono text-[11px] text-[#c4ccc7]">
                              {item.sub}
                            </span>
                            {amt > 0 && (
                              <span className="font-mono text-xs font-bold text-[#f2d074] tabular-nums">
                                {amt}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Big / Small Wagers (2x) */}
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      {
                        value: 'BIG' as WingoSize,
                        label: 'Big',
                        range: '5 – 9',
                        accent: 'text-[#fbbf24]',
                        bg: 'bg-[#2b200a] hover:bg-[#3a2b0e]',
                        border: 'border-[#f59e0b]/45',
                      },
                      {
                        value: 'SMALL' as WingoSize,
                        label: 'Small',
                        range: '0 – 4',
                        accent: 'text-[#7dd3fc]',
                        bg: 'bg-[#0b2535] hover:bg-[#103349]',
                        border: 'border-[#38bdf8]/45',
                      },
                    ] as const
                  ).map((item) => {
                    const amt = betAmountFor({ kind: 'SIZE', value: item.value });
                    return (
                      <button
                        key={item.value}
                        type="button"
                        disabled={isSpinning}
                        onClick={() => placeBet({ kind: 'SIZE', value: item.value })}
                        className={`min-h-[56px] rounded-xl border px-4 py-3 flex items-center justify-between transition-all active:scale-[0.98] cursor-pointer disabled:opacity-55 ${item.bg} ${
                          amt > 0
                            ? 'border-[#f2d074] ring-1 ring-[#f2d074]/60'
                            : item.border
                        }`}
                      >
                        <div>
                          <span className="text-sm font-bold text-white mr-2">{item.label}</span>
                          <span className={`font-mono text-xs ${item.accent}`}>{item.range}</span>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          {amt > 0 ? (
                            <span className="text-sm font-bold text-[#f2d074]">{amt}</span>
                          ) : (
                            <span className="text-xs font-semibold text-[#c4ccc7]">2x</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Exact Number 0-9 Grid (9x Payout) */}
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-semibold text-[#b8b19f]">
                      Exact Number · 9x Payout
                    </span>
                    <span className="text-[11px] text-[#8d9991] font-mono">Keys 0–9</span>
                  </div>
                  <div className="grid grid-cols-5 gap-2.5">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
                      const info = getWingoNumberInfo(num);
                      const amt = betAmountFor({ kind: 'NUMBER', value: num });
                      const isHint = scannedPrediction?.number === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          disabled={isSpinning}
                          onClick={() => placeBet({ kind: 'NUMBER', value: num })}
                          className={`relative min-h-[56px] rounded-xl border flex flex-col items-center justify-center transition-all active:scale-95 cursor-pointer disabled:opacity-55 ${
                            amt > 0
                              ? 'border-[#f2d074] bg-[#1a2f26] ring-1 ring-[#f2d074]/60'
                              : isHint
                                ? 'border-[#e5b94b]/75 bg-[#152821]'
                                : 'border-[#d4af37]/20 bg-[#0e1f1a] hover:border-[#d4af37]/55 hover:bg-[#132923]'
                          }`}
                        >
                          <span
                            className="font-mono text-lg font-bold leading-none"
                            style={{ color: info.hex }}
                          >
                            {num}
                          </span>
                          <span className="mt-1 font-mono text-[10px] text-[#b4bdb7] tabular-nums">
                            {amt > 0 ? `${amt}` : info.secondaryColor ? 'V+' + info.secondaryColor[0] : info.primaryColor[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact History Tape Footer in Arcade Mode */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d4af37]/15 pt-4 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#9fa8a0] mr-1">{t.historyLabel}:</span>
                    {progress.historyTape.length === 0 ? (
                      <span className="text-[#6f7b74]">{t.none}</span>
                    ) : (
                      progress.historyTape.map((n, i) => {
                        const inf = getWingoNumberInfo(n);
                        return (
                          <span key={`${n}-${i}`} className="inline-flex items-center gap-1.5 font-mono">
                            <strong style={{ color: inf.hex }}>{n}</strong>
                            {i < progress.historyTape.length - 1 && (
                              <span className="text-[#56635c]" aria-hidden="true">
                                →
                              </span>
                            )}
                          </span>
                        );
                      })
                    )}
                  </div>
                  {progress.historyTape.length > 0 && (
                    <button
                      type="button"
                      onClick={clearHistoryTape}
                      className="text-xs font-medium text-[#f87171] hover:text-[#fecaca] transition-colors cursor-pointer"
                    >
                      {t.clear}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* PREDICTOR MODE PANEL */
              <div className="space-y-6">
                {/* 0-9 Recent Results Input Grid (Exact user workflow) */}
                <div className="border-t border-[#d4af37]/15 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-semibold text-[#cfc6b0]">
                      {t.recentHint}
                    </span>
                    <span className="text-[11px] font-mono text-[#8d9991]">
                      {progress.historyTape.length}/8
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-2.5">
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
                      const info = getWingoNumberInfo(num);
                      return (
                        <button
                          key={num}
                          type="button"
                          disabled={isSpinning}
                          onClick={() => addHistoryNumber(num)}
                          className="min-h-[54px] rounded-xl border border-[#d4af37]/25 bg-[#0f211c] hover:border-[#e5b94b] hover:bg-[#152e27] active:scale-95 transition-all flex flex-col items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          <span
                            className="font-mono text-lg font-bold leading-none"
                            style={{ color: info.hex }}
                          >
                            {num}
                          </span>
                          <span className="mt-1 text-[10px] font-semibold text-[#aeb8b1]">
                            {info.bigSmall === 'BIG' ? 'BIG' : 'SML'} ·{' '}
                            {info.secondaryColor ? `V+${info.secondaryColor[0]}` : info.primaryColor[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active History Tape Display */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d4af37]/15 bg-[#07110e] px-4 py-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[#9fa8a0]">{t.historyLabel}:</span>
                      {progress.historyTape.length === 0 ? (
                        <span className="font-mono text-[#6a766f]">{t.none}</span>
                      ) : (
                        progress.historyTape.map((n, idx) => {
                          const inf = getWingoNumberInfo(n);
                          return (
                            <span key={`${n}-${idx}`} className="inline-flex items-center gap-2 font-mono text-sm">
                              <strong style={{ color: inf.hex }}>{n}</strong>
                              {idx < progress.historyTape.length - 1 && (
                                <span className="text-[#56635c]" aria-hidden="true">
                                  →
                                </span>
                              )}
                            </span>
                          );
                        })
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={clearHistoryTape}
                      disabled={progress.historyTape.length === 0}
                      className="text-xs font-semibold text-[#f87171] hover:text-[#fecaca] disabled:opacity-35 transition-colors cursor-pointer"
                    >
                      {t.clear}
                    </button>
                  </div>
                </div>

                {/* Real Computed Tape Summary (Zero Hallucinated Metrics) */}
                <div className="grid grid-cols-3 gap-4 border-y border-[#d4af37]/15 py-4 text-center tabular-nums">
                  <div>
                    <div className="text-[11px] text-[#9fa8a0]">History Sum</div>
                    <div className="font-mono text-lg font-bold text-[#f2d074]">
                      {progress.historyTape.length > 0
                        ? progress.historyTape.reduce((a, b) => a + b, 0)
                        : 7}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#9fa8a0]">Tape Big / Small</div>
                    <div className="font-mono text-lg font-bold text-[#f3efe4]">
                      <span className="text-[#f59e0b]">{tapeBigCount}</span>
                      <span className="text-[#5f6c65] mx-1">/</span>
                      <span className="text-[#38bdf8]">{tapeSmallCount}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#9fa8a0]">Logged Hits</div>
                    <div className="font-mono text-lg font-bold text-[#10b981]">
                      {progress.predictorHits}
                      <span className="text-xs text-[#8d9991] font-normal">/{predictorTotal}</span>
                    </div>
                  </div>
                </div>

                {/* Recent Spins & Predictions Table */}
                <div>
                  <div className="text-xs font-semibold text-[#b8b19f] mb-2.5">
                    Recent Round Ledger
                  </div>
                  {progress.recentRounds.length === 0 ? (
                    <p className="text-xs text-[#7c8881] py-3">
                      No spins recorded yet. Run AI Analyse &amp; Spin to log your first period.
                    </p>
                  ) : (
                    <div className="max-h-[190px] overflow-y-auto divide-y divide-[#d4af37]/10 text-xs tabular-nums">
                      {progress.recentRounds.slice(0, 8).map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-3 py-2 font-mono"
                        >
                          <span className="text-[#9fa8a0] truncate">{r.period}</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span
                              className="font-bold"
                              style={{ color: r.info.bigSmall === 'BIG' ? '#f59e0b' : '#38bdf8' }}
                            >
                              {r.info.bigSmall}
                            </span>
                            <span className="font-semibold" style={{ color: r.info.hex }}>
                              {r.info.primaryColor}
                            </span>
                            <span className="w-5 text-right font-bold text-[#f2d074]">
                              {r.number}
                            </span>
                            <span className="w-14 text-right font-sans text-[11px]">
                              {r.mode === 'PREDICTOR' ? (
                                r.predictionHit === true ? (
                                  <span className="text-[#10b981] font-semibold">Hit</span>
                                ) : r.predictionHit === false ? (
                                  <span className="text-[#f87171] font-semibold">Miss</span>
                                ) : (
                                  <span className="text-[#7c8881]">Logged</span>
                                )
                              ) : r.payout && r.payout > 0 ? (
                                <span className="text-[#10b981] font-semibold">+{r.payout}</span>
                              ) : (
                                <span className="text-[#7c8881]">{r.net ?? 0}</span>
                              )}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
