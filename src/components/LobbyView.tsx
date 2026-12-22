import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cog,
  Lock,
  Navigation,
  Play,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LEVEL_CHAPTERS } from '../game/levelGenerator';
import {
  HYDRAULIC_LEVEL_BASE_INDEX,
  HYDRAULIC_LEVELS,
  LEVELS,
  SECRET_LEVEL,
  SECRET_LEVEL_INDEX,
} from '../game/levels';
import {
  LEVEL_STATIONS,
  SECRET_STATION,
  getHighestUnlockedIndex,
  isLevelUnlocked,
} from '../game/lobbyLayout';
import { LobbySceneController } from '../game/lobbyScene';
import { formatCurrency } from '../game/rules';
import { LevelProgress, SEASONS, getLevelSeason } from '../game/types';

interface LobbyViewProps {
  isTitleMode: boolean;
  progress: Record<string, LevelProgress>;
  muted: boolean;
  initialFocusIndex?: number;
  newlyUnlockedIndex?: number | null;
  onEnterLobby: () => void;
  onPlayLevel: (index: number) => void;
  onToggleMute: () => void;
}

export function LobbyView({
  isTitleMode,
  progress,
  muted,
  initialFocusIndex,
  newlyUnlockedIndex,
  onEnterLobby,
  onPlayLevel,
  onToggleMute,
}: LobbyViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<LobbySceneController | null>(null);

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [approxLevel, setApproxLevel] = useState<number>(() => {
    if (initialFocusIndex === SECRET_LEVEL_INDEX) return 1;
    if (typeof initialFocusIndex === 'number' && initialFocusIndex >= HYDRAULIC_LEVEL_BASE_INDEX) {
      return getHighestUnlockedIndex(progress) + 1;
    }
    const idx =
      typeof initialFocusIndex === 'number'
        ? initialFocusIndex
        : getHighestUnlockedIndex(progress);
    return Math.min(LEVELS.length, Math.max(1, idx + 1));
  });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [hydModalOpen, setHydModalOpen] = useState(() => {
    return typeof initialFocusIndex === 'number' && initialFocusIndex >= HYDRAULIC_LEVEL_BASE_INDEX;
  });

  const hydStats = useMemo(() => {
    let completed = 0;
    let totalStars = 0;
    for (const lvl of HYDRAULIC_LEVELS) {
      const p = progress[lvl.id];
      if (p?.completed) {
        completed++;
        totalStars += p.stars;
      }
    }
    return { completed, totalStars };
  }, [progress]);

  const stats = useMemo(() => {
    let completed = 0;
    let totalStars = 0;
    for (const lvl of LEVELS) {
      const p = progress[lvl.id];
      if (p?.completed) {
        completed++;
        totalStars += p.stars;
      }
    }
    return { completed, totalStars };
  }, [progress]);

  // Single mount of Three.js scene
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const controller = new LobbySceneController(
      mount,
      progress,
      {
        onSelectLevel: (idx) => {
          setSelectedIndex(idx);
        },
        onCameraLevelChange: (lvlNum) => {
          setApproxLevel(lvlNum);
        },
      },
      {
        isTitleMode,
        initialFocusIndex,
        newlyUnlockedIndex,
      }
    );
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
    // Mount once for the lifetime of LobbyView
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync title mode flag without remounting WebGL
  useEffect(() => {
    controllerRef.current?.setTitleMode(isTitleMode);
  }, [isTitleMode]);

  // Sync progress changes & optional unlock animation
  useEffect(() => {
    controllerRef.current?.setProgress(progress, newlyUnlockedIndex);
  }, [progress, newlyUnlockedIndex]);

  // Keyboard shortcut: Enter/Space on title enters lobby; Escape closes preview card
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTitleMode && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onEnterLobby();
      } else if (!isTitleMode && e.key === 'Escape' && selectedIndex != null) {
        setSelectedIndex(null);
        controllerRef.current?.setSelectedLevel(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTitleMode, selectedIndex, onEnterLobby]);

  const handleCloseCard = () => {
    setSelectedIndex(null);
    controllerRef.current?.setSelectedLevel(null);
  };

  const handleJumpSlider = (lvlNum: number) => {
    setApproxLevel(lvlNum);
    controllerRef.current?.focusLevel(lvlNum - 1);
  };

  const handleJumpChapter = (chapterIndex: number) => {
    controllerRef.current?.focusChapter(chapterIndex);
    setApproxLevel(chapterIndex * 10 + 1);
  };

  const isSecretSelected = selectedIndex === SECRET_LEVEL_INDEX;
  const selectedLevel =
    selectedIndex != null
      ? isSecretSelected
        ? SECRET_LEVEL
        : LEVELS[selectedIndex]
      : null;
  const selectedStation =
    selectedIndex != null
      ? isSecretSelected
        ? SECRET_STATION
        : LEVEL_STATIONS[selectedIndex]
      : null;
  const selectedUnlocked =
    selectedIndex != null ? isLevelUnlocked(selectedIndex, progress) : false;
  const selectedProgress = selectedLevel ? progress[selectedLevel.id] : undefined;
  const activeChapter = Math.min(LEVEL_CHAPTERS.length - 1, Math.max(0, Math.floor((approxLevel - 1) / 10)));
  const activeRegion = Math.floor(activeChapter / 10); // 0: Klassik, 1: Wüste, 2: Dschungel
  const activeSeason = SEASONS[getLevelSeason(approxLevel - 1)];

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Frameless live-canvas Title overlay */}
      {isTitleMode && (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-9 pointer-events-none">
          <div className="flex flex-col items-center mt-1 md:mt-5 pointer-events-auto">
            <svg
              viewBox="0 0 420 112"
              className="w-[300px] sm:w-[390px] md:w-[440px] h-auto"
              role="img"
              aria-label="Spannwerk"
            >
              <g fill="none" stroke="#1e3a52" strokeLinecap="round" strokeLinejoin="round">
                <path d="M52 38 Q210 -8 368 38" strokeWidth="3.2" />
                <path d="M40 38 H380" strokeWidth="4.2" />
                <path
                  d="M98 38 L128 21 L158 38 L188 15 L210 38 L232 15 L262 38 L292 21 L322 38"
                  strokeWidth="2.1"
                  opacity="0.72"
                />
                <circle cx="40" cy="38" r="4.5" fill="#d9533c" stroke="#1e3a52" strokeWidth="2" />
                <circle cx="380" cy="38" r="4.5" fill="#d9533c" stroke="#1e3a52" strokeWidth="2" />
              </g>
              <text
                x="210"
                y="96"
                textAnchor="middle"
                fontFamily="'Bricolage Grotesque', system-ui, sans-serif"
                fontWeight="700"
                fontSize="62"
                letterSpacing="-1.5"
                fill="#142d42"
                stroke="rgba(255,255,255,0.88)"
                strokeWidth="6"
                paintOrder="stroke fill"
              >
                Spannwerk
              </text>
            </svg>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={onEnterLobby}
                className="hud-btn cursor-pointer inline-flex items-center gap-2 px-8 py-3 rounded-lg bg-[#e0533c] hover:bg-[#c8432e] text-white font-semibold text-base tracking-tight shadow-[0_8px_20px_rgba(224,83,60,0.38)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a52] focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                Spielen
              </button>
            </div>
          </div>

          <p
            className="text-sm font-medium text-white tracking-normal text-center"
            style={{ textShadow: '0 1px 4px rgba(12, 32, 50, 0.72)' }}
          >
            300 Level entlang der Level-Straße
          </p>
        </div>
      )}

      {/* Active 3D Lobby HUD */}
      {!isTitleMode && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
          {/* Top bar */}
          <div className="flex items-start justify-between gap-3">
            {/* Top-left: Title & Progress */}
            <div className="hud-panel pointer-events-auto rounded-xl px-3.5 py-2.5 flex items-center gap-3.5">
              <div>
                <div className="font-display text-lg font-bold text-[#142d42] leading-tight">
                  Spannwerk
                </div>
                <div className="text-xs font-medium text-[#52697e] tabular-nums leading-tight mt-0.5 whitespace-nowrap">
                  {stats.completed} / {LEVELS.length} geschafft · {stats.totalStars} Sterne
                </div>
              </div>
              <div className="h-7 w-px bg-[#1e3a52]/12 hidden sm:block" aria-hidden="true" />
              <div className="hidden sm:block text-xs text-[#496278] leading-tight">
                <div className="font-semibold text-[#142d42] whitespace-nowrap flex items-center gap-1.5">
                  <span>{LEVEL_CHAPTERS[activeChapter]?.name}</span>
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                    style={{
                      color: activeSeason.accentColor,
                      backgroundColor: activeSeason.badgeBg,
                    }}
                  >
                    {activeSeason.name}
                  </span>
                </div>
                <div className="tabular-nums mt-0.5">Level {approxLevel}</div>
              </div>
            </div>

            {/* Top-right: Hydraulic Pack, Camera & Audio utilities */}
            <div className="hud-panel pointer-events-auto rounded-xl p-1 flex items-center gap-0.5">
              <button
                type="button"
                data-testid="lobby-hydraulics-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setHydModalOpen((v) => !v);
                }}
                aria-label="Hydraulik-Level öffnen"
                title="10 Hydraulik-Speziallevel"
                className={`hud-btn cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  hydModalOpen
                    ? 'bg-[#163047] text-white'
                    : 'text-[#b45309] bg-[#f59e0b]/14 hover:bg-[#f59e0b]/25'
                }`}
              >
                <Cog className="w-3.5 h-3.5" />
                <span>Hydraulik</span>
                <span className={`font-mono text-[10px] ${hydModalOpen ? 'text-amber-300' : 'text-[#92400e]'}`}>
                  {hydStats.completed}/{HYDRAULIC_LEVELS.length}
                </span>
              </button>
              <button
                type="button"
                data-testid="lobby-jump-current"
                onClick={(e) => {
                  e.currentTarget.blur();
                  const cur = getHighestUnlockedIndex(progress);
                  controllerRef.current?.jumpToCurrent();
                  setSelectedIndex(cur);
                  setHydModalOpen(false);
                }}
                aria-label="Zum aktuellen Level"
                title="Zum aktuellen Level"
                className="hud-btn cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-[#1e3a52] hover:bg-[#1e3a52]/8 whitespace-nowrap"
              >
                <Navigation className="w-3.5 h-3.5 text-[#e0533c]" />
                <span className="hidden sm:inline">Aktuelles Level</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
                title="Ton"
                className="hud-btn cursor-pointer p-2 rounded-lg text-[#1e3a52] hover:bg-[#1e3a52]/8"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Hydraulic Pack Level Select Modal */}
          {hydModalOpen && (
            <div
              className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-6 pointer-events-auto bg-[#0c2032]/45 backdrop-blur-[2px]"
              onClick={() => setHydModalOpen(false)}
            >
              <div
                role="dialog"
                aria-label="Hydraulik-Level Auswahl"
                data-testid="hydraulics-modal"
                onClick={(e) => e.stopPropagation()}
                className="hud-panel w-full max-w-3xl max-h-[82vh] rounded-2xl p-4 sm:p-5 flex flex-col shadow-[0_24px_54px_rgba(12,32,50,0.42)]"
              >
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#1e3a52]/12">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#b45309]">
                      <Cog className="w-4 h-4" />
                      <span>Hydraulik-Spezial · {HYDRAULIC_LEVELS.length} Level</span>
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-[#142d42] leading-tight mt-0.5">
                      Hub-, Klapp- &amp; Höhenmechanik
                    </h2>
                    <p className="text-xs text-[#52697e] mt-0.5">
                      {hydStats.completed} / {HYDRAULIC_LEVELS.length} geschafft · {hydStats.totalStars} Sterne · Eigene Zylinder &amp; Stützen baubar
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHydModalOpen(false)}
                    aria-label="Schließen"
                    className="hud-btn cursor-pointer p-1.5 rounded-lg text-[#5c7388] hover:bg-[#1e3a52]/8"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="mt-3 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5 pr-1">
                  {HYDRAULIC_LEVELS.map((lvl, i) => {
                    const p = progress[lvl.id];
                    const elevDelta = lvl.elevation ? Math.abs(lvl.elevation.leftY - lvl.elevation.rightY) : 0;
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        data-testid={`hyd-level-card-${i + 1}`}
                        onClick={() => onPlayLevel(HYDRAULIC_LEVEL_BASE_INDEX + i)}
                        className="hud-btn cursor-pointer text-left rounded-xl p-3 border border-[#1e3a52]/12 bg-white/75 hover:bg-white hover:border-[#f59e0b]/70 transition flex flex-col gap-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold text-[#b45309]">
                              <span>H{i + 1}</span>
                              <span>·</span>
                              <span>{lvl.archetype ?? 'Hydraulik'}</span>
                              {elevDelta >= 0.2 && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#0369a1]">Δ{elevDelta.toFixed(1).replace('.', ',')}m</span>
                                </>
                              )}
                            </div>
                            <div className="font-display text-base font-bold text-[#142d42] leading-tight truncate mt-0.5">
                              {lvl.name}
                            </div>
                          </div>
                          {p?.completed ? (
                            <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
                              {[1, 2, 3].map((s) => (
                                <Star
                                  key={s}
                                  className={`w-3.5 h-3.5 ${
                                    p.stars >= s
                                      ? 'fill-[#f2a900] text-[#c78600]'
                                      : 'text-[#1e3a52]/20'
                                  }`}
                                />
                              ))}
                            </div>
                          ) : (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#f59e0b]/15 text-[#92400e] shrink-0">
                              Stufe {lvl.difficulty ?? i + 1}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#52697e] leading-snug line-clamp-1">
                          {lvl.subtitle}
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-[#335069] pt-1 border-t border-[#1e3a52]/8">
                          <span>{formatCurrency(lvl.budget)}</span>
                          <span>{lvl.hydraulics?.length ?? 0} Zylinder · {lvl.vehicles.length} Fzg.</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Floating Level Preview Card */}
          {selectedLevel && selectedStation && selectedIndex != null && (
            <div className="flex justify-center pointer-events-none mb-auto mt-auto pt-4 pb-2">
              <div
                role="dialog"
                aria-label={`Vorschau Level ${selectedStation.levelNumber}`}
                data-testid="lobby-preview-card"
                className={`pointer-events-auto w-full max-w-xs sm:max-w-sm rounded-xl p-5 shadow-[0_18px_40px_rgba(12,32,50,0.34)] ${
                  isSecretSelected
                    ? 'bg-[#17111c]/95 border border-[#dc2626]/60 text-[#fef2f2] backdrop-blur-md'
                    : 'hud-panel text-[#142d42]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div
                      className={`flex items-center gap-1.5 text-xs font-semibold ${
                        isSecretSelected ? 'text-[#f87171]' : 'text-[#52697e]'
                      }`}
                    >
                      <span>{isSecretSelected ? 'Geheim · Level -1' : `Level ${selectedStation.levelNumber}`}</span>
                      <span>·</span>
                      <span>{selectedStation.chapterName}</span>
                    </div>
                    <h2 className="font-display text-2xl font-bold leading-tight mt-0.5">
                      {selectedLevel.name}
                    </h2>
                    <div
                      className={`text-xs font-medium mt-0.5 ${
                        isSecretSelected ? 'text-[#fca5a5]' : 'text-[#b45309]'
                      }`}
                    >
                      {selectedLevel.subtitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseCard}
                    aria-label="Vorschau schließen"
                    className={`hud-btn cursor-pointer p-1.5 rounded-lg ${
                      isSecretSelected
                        ? 'text-[#fca5a5] hover:bg-white/10'
                        : 'text-[#5c7388] hover:bg-[#1e3a52]/8'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Status row */}
                <div
                  className={`flex items-center justify-between mt-3.5 py-3 border-y ${
                    isSecretSelected ? 'border-[#dc2626]/30' : 'border-[#1e3a52]/12'
                  }`}
                >
                  <div
                    className={`flex items-center gap-3 text-xs ${
                      isSecretSelected ? 'text-[#e5e7eb]' : 'text-[#496278]'
                    }`}
                  >
                    <div>
                      <div className={`text-[11px] ${isSecretSelected ? 'text-[#fca5a5]/80' : 'text-[#647b90]'}`}>
                        Budget
                      </div>
                      <div
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          isSecretSelected ? 'text-white' : 'text-[#142d42]'
                        }`}
                      >
                        {formatCurrency(selectedLevel.budget)}
                      </div>
                    </div>
                    <div
                      className={`h-6 w-px ${isSecretSelected ? 'bg-[#dc2626]/30' : 'bg-[#1e3a52]/12'}`}
                      aria-hidden="true"
                    />
                    <div>
                      <div className={`text-[11px] ${isSecretSelected ? 'text-[#fca5a5]/80' : 'text-[#647b90]'}`}>
                        Fahrzeuge
                      </div>
                      <div
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          isSecretSelected ? 'text-white' : 'text-[#142d42]'
                        }`}
                      >
                        {selectedLevel.vehicles.length}
                      </div>
                    </div>
                  </div>

                  {selectedProgress?.completed ? (
                    <div className="flex flex-col items-end">
                      <div className="flex items-center gap-1 text-xs font-semibold text-[#1c8e5a]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isSecretSelected ? 'Bezwungen' : 'Geschafft'}</span>
                      </div>
                      <div className="flex items-center gap-0.5 mt-0.5">
                        {[1, 2, 3].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              selectedProgress.stars >= s
                                ? 'fill-[#f2a900] text-[#c78600]'
                                : isSecretSelected
                                  ? 'text-white/20'
                                  : 'text-[#1e3a52]/20'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  ) : selectedUnlocked ? (
                    <span className={`text-xs font-semibold ${isSecretSelected ? 'text-[#ef4444]' : 'text-[#c94530]'}`}>
                      {isSecretSelected ? 'Extrem' : 'Bereit'}
                    </span>
                  ) : (
                    <div className="flex items-center gap-1 text-xs font-semibold text-[#64748b]">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Gesperrt</span>
                    </div>
                  )}
                </div>

                {selectedUnlocked ? (
                  <button
                    type="button"
                    data-testid="lobby-play-level"
                    onClick={() => onPlayLevel(selectedIndex)}
                    className={`hud-btn w-full cursor-pointer mt-4 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-white font-semibold text-sm ${
                      isSecretSelected
                        ? 'bg-[#dc2626] hover:bg-[#b91c1c] shadow-[0_6px_18px_rgba(220,38,38,0.45)]'
                        : 'bg-[#e0533c] hover:bg-[#c8432e] shadow-[0_6px_16px_rgba(224,83,60,0.3)]'
                    }`}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    {selectedProgress?.completed
                      ? 'Nochmal spielen'
                      : isSecretSelected
                        ? 'Herausforderung starten'
                        : 'Spielen'}
                  </button>
                ) : (
                  <div className="mt-4">
                    <button
                      type="button"
                      disabled
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#cbd5e1] text-[#475569] font-semibold text-sm cursor-not-allowed"
                    >
                      <Lock className="w-4 h-4" />
                      Erst Level {selectedStation.levelNumber - 1} abschließen
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Collapsible Bottom Road Navigator */}
          <div className="flex flex-col items-center gap-1.5 mt-auto">
            {!dockCollapsed && (
              <div className="hud-panel pointer-events-auto rounded-xl px-3.5 py-2.5 w-full max-w-3xl">
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-mono font-semibold text-[#52697e] tabular-nums whitespace-nowrap">
                    L1
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={LEVELS.length}
                    value={approxLevel}
                    data-testid="lobby-road-slider"
                    aria-label="Position entlang der Level-Straße"
                    onChange={(e) => handleJumpSlider(Number(e.target.value))}
                    className="flex-1 accent-[#e0533c] cursor-pointer h-1.5"
                  />
                  <span className="text-[11px] font-mono font-semibold text-[#52697e] tabular-nums whitespace-nowrap">
                    L{LEVELS.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDockCollapsed(true)}
                    aria-label="Navigation einklappen"
                    className="hud-btn cursor-pointer p-1 rounded text-[#5c7388] hover:bg-[#1e3a52]/8"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>

                {/* Biome Region Switcher + 10 Chapter Jump Tabs for Active Region */}
                <div className="flex items-center gap-1 mt-2">
                  {[
                    { region: 0, label: 'Klassik · 1–100', startChapter: 0 },
                    { region: 1, label: 'Wüste · 101–200', startChapter: 10 },
                    { region: 2, label: 'Dschungel · 201–300', startChapter: 20 },
                  ].map((r) => {
                    const isReg = activeRegion === r.region;
                    return (
                      <button
                        key={r.region}
                        type="button"
                        onClick={() => handleJumpChapter(r.startChapter)}
                        className={`hud-btn cursor-pointer px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          isReg
                            ? 'bg-[#e0533c] text-white'
                            : 'bg-[#1e3a52]/7 text-[#334d63] hover:bg-[#1e3a52]/14'
                        }`}
                      >
                        {r.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1 mt-1.5 overflow-x-auto pb-0.5">
                  {LEVEL_CHAPTERS.slice(activeRegion * 10, activeRegion * 10 + 10).map((ch) => {
                    const idx = ch.index;
                    const active = idx === activeChapter;
                    const startNum = idx * 10 + 1;
                    const endNum = startNum + 9;
                    return (
                      <button
                        key={ch.name}
                        type="button"
                        onClick={() => handleJumpChapter(idx)}
                        title={ch.name}
                        className={`hud-btn cursor-pointer px-2 py-1 rounded-md text-[11px] font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#163047] text-white'
                            : 'text-[#496278] hover:bg-[#1e3a52]/10'
                        }`}
                      >
                        {startNum}–{endNum}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {dockCollapsed ? (
              <button
                type="button"
                onClick={() => setDockCollapsed(false)}
                className="hud-panel hud-btn pointer-events-auto cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#142d42]"
              >
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Straße (Level {approxLevel})</span>
              </button>
            ) : (
              <p
                className="text-xs font-medium text-white text-center"
                style={{ textShadow: '0 1px 4px rgba(12, 32, 50, 0.72)' }}
              >
                Ziehen: Entlang der Straße · Schild klicken: Vorschau
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
