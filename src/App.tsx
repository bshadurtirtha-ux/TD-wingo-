import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GameScreen,
  INITIAL_COINS,
  PersistedProgress,
  PlayMode,
  loadProgress,
  saveProgress,
} from './game/wingoEngine';
import { soundEngine } from './game/soundEngine';
import { ParticleBurstHandle, ParticleCanvas } from './game/ParticleCanvas';
import { TitleScreen } from './game/TitleScreen';
import { WingoTable } from './game/WingoTable';
import { GameModals } from './game/GameModals';

export default function App() {
  const [progress, setProgress] = useState<PersistedProgress>(() => loadProgress());
  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [mode, setMode] = useState<PlayMode>('ARCADE');
  const [tableSessionKey, setTableSessionKey] = useState<number>(1);
  const particleRef = useRef<ParticleBurstHandle | null>(null);

  // Sync sound engine mute state on mount and updates
  useEffect(() => {
    soundEngine.setMuted(progress.muted);
  }, [progress.muted]);

  // Persist progress changes to localStorage
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  const handleUpdateProgress = useCallback(
    (updater: (prev: PersistedProgress) => PersistedProgress) => {
      setProgress((prev) => updater(prev));
    },
    []
  );

  const handleToggleMute = useCallback(() => {
    setProgress((prev) => {
      const nextMuted = !prev.muted;
      soundEngine.setMuted(nextMuted);
      if (!nextMuted) {
        soundEngine.playChipClick(1);
      }
      return { ...prev, muted: nextMuted };
    });
  }, []);

  const handleToggleLanguage = useCallback(() => {
    soundEngine.playChipClick(0);
    setProgress((prev) => ({
      ...prev,
      language: prev.language === 'EN' ? 'HI' : 'EN',
    }));
  }, []);

  const handleStartGame = useCallback((selectedMode: PlayMode) => {
    soundEngine.playChipClick(2);
    setMode(selectedMode);
    setProgress((prev) => {
      // If starting Arcade with 0 coins, auto-refill 1,000 virtual coins
      if (selectedMode === 'ARCADE' && prev.coins <= 0) {
        return { ...prev, coins: INITIAL_COINS, currentStreak: 0 };
      }
      return prev;
    });
    setScreen('PLAYING');
  }, []);

  const handleSwitchMode = useCallback((nextMode: PlayMode) => {
    setMode(nextMode);
    if (nextMode === 'ARCADE') {
      setProgress((prev) =>
        prev.coins <= 0 ? { ...prev, coins: INITIAL_COINS, currentStreak: 0 } : prev
      );
    }
    setScreen('PLAYING');
  }, []);

  const handleResetBankroll = useCallback(() => {
    soundEngine.playScanShimmer();
    setProgress((prev) => ({
      ...prev,
      coins: INITIAL_COINS,
      currentStreak: 0,
    }));
    setTableSessionKey((k) => k + 1);
    setScreen('PLAYING');
  }, []);

  const handleReturnTitle = useCallback(() => {
    soundEngine.playChipClick(-1);
    setScreen('TITLE_MENU');
  }, []);

  const handleParticleBurst = useCallback(
    (x: number, y: number, colors: string[], count?: number) => {
      particleRef.current?.burst(x, y, colors, count);
    },
    []
  );

  return (
    <>
      <ParticleCanvas ref={particleRef} />

      {screen === 'TITLE_MENU' ? (
        <TitleScreen
          mode={mode}
          onSelectMode={setMode}
          onStart={handleStartGame}
          progress={progress}
          muted={progress.muted}
          onToggleMute={handleToggleMute}
          language={progress.language}
          onToggleLanguage={handleToggleLanguage}
        />
      ) : (
        <WingoTable
          key={tableSessionKey}
          mode={mode}
          onSwitchMode={handleSwitchMode}
          progress={progress}
          onUpdateProgress={handleUpdateProgress}
          muted={progress.muted}
          onToggleMute={handleToggleMute}
          language={progress.language}
          onToggleLanguage={handleToggleLanguage}
          onPause={() => setScreen((s) => (s === 'PAUSED' ? 'PLAYING' : 'PAUSED'))}
          onBankrupt={() => setScreen('GAME_OVER')}
          onParticleBurst={handleParticleBurst}
        />
      )}

      {(screen === 'PAUSED' || screen === 'GAME_OVER') && (
        <GameModals
          kind={screen}
          mode={mode}
          progress={progress}
          language={progress.language}
          onResume={() => setScreen('PLAYING')}
          onSwitchMode={handleSwitchMode}
          onResetBankroll={handleResetBankroll}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </>
  );
}
