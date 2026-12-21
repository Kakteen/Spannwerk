import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { LevelSelectModal } from './components/LevelSelectModal';
import { OutcomeModal } from './components/OutcomeModal';
import { TitleScreen } from './components/TitleScreen';
import { BridgeGameEngine } from './game/engine';
import { HudSnapshot } from './game/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BridgeGameEngine | null>(null);
  const [snapshot, setSnapshot] = useState<HudSnapshot | null>(null);
  const [levelsOpen, setLevelsOpen] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new BridgeGameEngine(canvas, (next) => {
      setSnapshot(next);
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleSelectLevel = (idx: number) => {
    setLevelsOpen(false);
    engineRef.current?.startGame(idx);
  };

  return (
    <main className="relative w-full h-full overflow-hidden select-none">
      {/* Isolated full-bleed canvas surface */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="w-full h-full cursor-crosshair"
        aria-label="Spannwerk Brückenbau-Spielfeld"
      />

      {snapshot && snapshot.screen === 'title' && (
        <TitleScreen
          onStart={() => engineRef.current?.startGame()}
          onOpenLevels={() => setLevelsOpen(true)}
        />
      )}

      {snapshot && snapshot.screen !== 'title' && (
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
          onOpenLevels={() => setLevelsOpen(true)}
        />
      )}

      {snapshot &&
        (snapshot.screen === 'paused' ||
          snapshot.screen === 'victory' ||
          snapshot.screen === 'failed') &&
        !levelsOpen && (
          <OutcomeModal
            snapshot={snapshot}
            onResume={() => engineRef.current?.togglePause()}
            onContinueBuild={() => engineRef.current?.stopSimulation()}
            onRetrySim={() => engineRef.current?.startSimulation()}
            onNextLevel={() => engineRef.current?.nextLevel()}
            onOpenLevels={() => setLevelsOpen(true)}
            onTitle={() => engineRef.current?.returnToTitle()}
          />
        )}

      {snapshot && levelsOpen && (
        <LevelSelectModal
          currentIndex={snapshot.levelIndex}
          progress={snapshot.levelProgress}
          onSelect={handleSelectLevel}
          onClose={() => setLevelsOpen(false)}
        />
      )}
    </main>
  );
}
