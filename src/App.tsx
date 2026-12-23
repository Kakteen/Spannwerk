import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { LobbyView } from './components/LobbyView';
import { OutcomeModal } from './components/OutcomeModal';
import { sound } from './game/audio';
import { BridgeGameEngine } from './game/engine';
import { TOTAL_LOBBY_LEVELS, getHighestUnlockedIndex } from './game/lobbyLayout';
import { loadSavedData, persistSavedData } from './game/storage';
import { HudSnapshot, SavedData } from './game/types';

type AppView = 'title' | 'lobby' | 'playing';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BridgeGameEngine | null>(null);

  const [saved, setSaved] = useState<SavedData>(() => loadSavedData());
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'lobby' : 'title';
  });
  const [activeLevelIndex, setActiveLevelIndex] = useState<number>(0);
  const [snapshot, setSnapshot] = useState<HudSnapshot | null>(null);
  const [lobbyFocusIndex, setLobbyFocusIndex] = useState<number | undefined>(undefined);
  const [newlyUnlockedIndex, setNewlyUnlockedIndex] = useState<number | null>(null);
  const highestBeforePlayRef = useRef<number>(getHighestUnlockedIndex(saved.progress));

  // Sync audio mute state on initial load
  useEffect(() => {
    sound.setMuted(saved.muted);
  }, [saved.muted]);

  // Globally disable browser zoom (Ctrl+wheel, trackpad pinch, touch pinch, +/- shortcuts)
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };
    const onGesture = (e: Event) => {
      e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        ['+', '-', '=', '_', '0', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Digit0'].includes(
          e.key
        ) ||
        ((e.ctrlKey || e.metaKey) &&
          ['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Digit0'].includes(e.code))
      ) {
        e.preventDefault();
      }
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('gesturestart', onGesture);
    window.addEventListener('gesturechange', onGesture);
    window.addEventListener('gestureend', onGesture);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('gesturestart', onGesture);
      window.removeEventListener('gesturechange', onGesture);
      window.removeEventListener('gestureend', onGesture);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Keep body data-state accurate for automation / focus hygiene
  useEffect(() => {
    if (view === 'title') {
      document.body.dataset.state = 'title';
    } else if (view === 'lobby') {
      document.body.dataset.state = 'lobby';
    }
  }, [view]);

  // Mount & cleanly dispose 2D BridgeGameEngine only while playing a level
  useEffect(() => {
    if (view !== 'playing') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new BridgeGameEngine(
      canvas,
      (next) => {
        setSnapshot(next);
      },
      { initialLevelIndex: activeLevelIndex, startImmediately: true }
    );
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
      setSnapshot(null);
    };
  }, [view, activeLevelIndex]);

  const handleEnterLobby = useCallback(() => {
    const latest = loadSavedData();
    setSaved(latest);
    setNewlyUnlockedIndex(null);
    setLobbyFocusIndex(getHighestUnlockedIndex(latest.progress));
    setView('lobby');
  }, []);

  const handlePlayLevel = useCallback((index: number) => {
    const latest = loadSavedData();
    highestBeforePlayRef.current = getHighestUnlockedIndex(latest.progress);
    setSaved(latest);
    setNewlyUnlockedIndex(null);
    setActiveLevelIndex(index);
    setView('playing');
  }, []);

  const handleReturnToLobby = useCallback(() => {
    const latest = loadSavedData();
    const newHighest = getHighestUnlockedIndex(latest.progress);
    const unlocked =
      activeLevelIndex >= 0 &&
      activeLevelIndex < TOTAL_LOBBY_LEVELS &&
      newHighest > highestBeforePlayRef.current &&
      newHighest < TOTAL_LOBBY_LEVELS
        ? newHighest
        : null;
    setSaved(latest);
    setNewlyUnlockedIndex(unlocked);
    setLobbyFocusIndex(
      activeLevelIndex === -1
        ? -1
        : unlocked != null
          ? Math.max(0, unlocked - 1)
          : activeLevelIndex
    );
    setView('lobby');
  }, [activeLevelIndex]);

  const handleReturnToTitle = useCallback(() => {
    const latest = loadSavedData();
    setSaved(latest);
    setNewlyUnlockedIndex(null);
    setView('title');
  }, []);

  const handleToggleMuteLobby = useCallback(() => {
    setSaved((prev) => {
      const next = { ...prev, muted: !prev.muted };
      sound.setMuted(next.muted);
      persistSavedData(next);
      return next;
    });
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden select-none">
      {view !== 'playing' ? (
        <LobbyView
          isTitleMode={view === 'title'}
          progress={saved.progress}
          muted={saved.muted}
          initialFocusIndex={lobbyFocusIndex}
          newlyUnlockedIndex={newlyUnlockedIndex}
          onEnterLobby={handleEnterLobby}
          onPlayLevel={handlePlayLevel}
          onToggleMute={handleToggleMuteLobby}
        />
      ) : (
        <>
          {/* Isolated full-bleed 2D physics canvas */}
          <canvas
            ref={canvasRef}
            data-testid="game-canvas"
            className="w-full h-full cursor-crosshair"
            aria-label="Spannwerk Brückenbau-Spielfeld"
          />

          {snapshot && (
            <GameHud
              snapshot={snapshot}
              onSelectTool={(t) => engineRef.current?.setTool(t)}
              onToggleSim={() => {
                if (snapshot.mode === 'build') engineRef.current?.startSimulation();
                else engineRef.current?.stopSimulation();
              }}
              onUndo={() => engineRef.current?.undo()}
              onRedo={() => engineRef.current?.redo()}
              onClear={() => engineRef.current?.clearBridge()}
              onToggleStress={() => engineRef.current?.toggleStress()}
              onToggleGrid={() => engineRef.current?.toggleGrid()}
              onToggleGhost={() => engineRef.current?.toggleGhost()}
              onLoadReference={() => engineRef.current?.loadReferenceBridge()}
              onToggleSpeed={() => engineRef.current?.toggleSpeed()}
              onToggleMute={() => engineRef.current?.toggleMute()}
              onTogglePause={() => engineRef.current?.togglePause()}
              onOpenLevels={handleReturnToLobby}
              onZoomIn={() => engineRef.current?.zoomBy(1.18)}
              onZoomOut={() => engineRef.current?.zoomBy(1 / 1.18)}
              onResetCamera={() => engineRef.current?.fitCamera()}
              onUpdateHydraulic={(id, patch) => engineRef.current?.updateHydraulic(id, patch)}
              onDeleteSelectedHydraulic={() => engineRef.current?.deleteSelectedHydraulic()}
              onDeselectHydraulic={() => engineRef.current?.selectHydraulic(null)}
              onSetHydraulicTargetLive={(id, target) =>
                engineRef.current?.setHydraulicTargetLive(id, target)
              }
            />
          )}

          {snapshot &&
            (snapshot.screen === 'paused' ||
              snapshot.screen === 'victory' ||
              snapshot.screen === 'failed') && (
              <OutcomeModal
                snapshot={snapshot}
                onResume={() => engineRef.current?.togglePause()}
                onContinueBuild={() => engineRef.current?.stopSimulation()}
                onRetrySim={() => engineRef.current?.startSimulation()}
                onNextLevel={() => engineRef.current?.nextLevel()}
                onOpenLevels={handleReturnToLobby}
                onTitle={handleReturnToTitle}
              />
            )}
        </>
      )}
    </main>
  );
}
