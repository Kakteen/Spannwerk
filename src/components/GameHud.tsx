import {
  Activity,
  AlertTriangle,
  Anchor,
  Eraser,
  FastForward,
  Grid3X3,
  Lightbulb,
  Map,
  Maximize2,
  Move,
  Pause,
  Play,
  Redo2,
  Snowflake,
  Square,
  Star,
  Trash2,
  TrendingUp,
  Undo2,
  Volume2,
  VolumeX,
  Wand2,
  Waves,
  Wind,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { HYDRAULIC_SPEC, MATERIALS } from '../game/materials';
import { formatCurrency } from '../game/rules';
import {
  HudSnapshot,
  HydraulicTriggerMode,
  MaterialType,
  SEASONS,
  SpecialBadge,
  ToolType,
} from '../game/types';

function SpecialIcon({ kind }: { kind: SpecialBadge['kind'] }) {
  const cls = 'w-3 h-3 shrink-0';
  if (kind === 'wind') return <Wind className={cls} />;
  if (kind === 'slope' || kind === 'viaduct') return <TrendingUp className={cls} />;
  if (kind === 'ship') return <Anchor className={cls} />;
  if (kind === 'ruin') return <Wrench className={cls} />;
  if (kind === 'ice') return <Snowflake className={cls} />;
  if (kind === 'stars') return <Star className={cls} />;
  if (kind === 'flood' || kind === 'lock') return <Waves className={cls} />;
  return <Wind className={cls} />;
}

interface GameHudProps {
  snapshot: HudSnapshot;
  onSelectTool: (tool: ToolType) => void;
  onToggleSim: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onToggleStress: () => void;
  onToggleGrid: () => void;
  onToggleGhost: () => void;
  onLoadReference: () => void;
  onToggleSpeed: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onOpenLevels: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onResetCamera?: () => void;
  onUpdateHydraulic?: (
    id: string,
    patch: { minLength?: number; maxLength?: number; targetLength?: number; triggerMode?: HydraulicTriggerMode }
  ) => void;
  onDeleteSelectedHydraulic?: () => void;
  onDeselectHydraulic?: () => void;
  onSetHydraulicTargetLive?: (id: string, targetLength: number) => void;
}

function MaterialSwatch({ material }: { material: MaterialType }) {
  if (material === 'road') {
    return (
      <svg viewBox="0 0 28 14" className="w-7 h-3.5 shrink-0" aria-hidden="true">
        <rect x="1" y="3" width="26" height="8" rx="2" fill="#3f4954" stroke="#1e293b" strokeWidth="1.2" />
        <line x1="5" y1="7" x2="10" y2="7" stroke="#ffe082" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="14" y1="7" x2="19" y2="7" stroke="#ffe082" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (material === 'wood') {
    return (
      <svg viewBox="0 0 28 14" className="w-7 h-3.5 shrink-0" aria-hidden="true">
        <rect x="1" y="4" width="26" height="6" rx="1.5" fill="#b87a3d" stroke="#5c3917" strokeWidth="1.2" />
        <line x1="4" y1="6" x2="24" y2="6" stroke="#f3d6b0" strokeWidth="1" opacity="0.55" />
      </svg>
    );
  }
  if (material === 'steel') {
    return (
      <svg viewBox="0 0 28 14" className="w-7 h-3.5 shrink-0" aria-hidden="true">
        <rect x="1" y="3" width="26" height="8" rx="1.5" fill="#5c7388" stroke="#1e2f3d" strokeWidth="1.2" />
        <line x1="3" y1="5" x2="25" y2="5" stroke="#d9e4ee" strokeWidth="1" opacity="0.6" />
        <line x1="3" y1="9" x2="25" y2="9" stroke="#1a2632" strokeWidth="1" opacity="0.6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 14" className="w-7 h-3.5 shrink-0" aria-hidden="true">
      <path d="M2 5 Q14 13 26 5" fill="none" stroke="#2c3e4f" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="2.5" cy="5" r="2" fill="#94a3b8" stroke="#1e293b" strokeWidth="1" />
      <circle cx="25.5" cy="5" r="2" fill="#94a3b8" stroke="#1e293b" strokeWidth="1" />
    </svg>
  );
}

function HydraulicSwatch() {
  return (
    <svg viewBox="0 0 28 14" className="w-7 h-3.5 shrink-0" aria-hidden="true">
      <line x1="2" y1="7" x2="26" y2="7" stroke="#1e293b" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="14" y1="7" x2="25" y2="7" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="2" y="3.5" width="13" height="7" rx="1.6" fill={HYDRAULIC_SPEC.color} stroke="#0f172a" strokeWidth="1.1" />
      <rect x="13" y="2.8" width="2.8" height="8.4" rx="0.6" fill={HYDRAULIC_SPEC.accentColor} stroke="#0f172a" strokeWidth="0.9" />
    </svg>
  );
}

export function GameHud({
  snapshot,
  onSelectTool,
  onToggleSim,
  onUndo,
  onRedo,
  onClear,
  onToggleStress,
  onToggleGrid,
  onToggleGhost,
  onLoadReference,
  onToggleSpeed,
  onToggleMute,
  onTogglePause,
  onOpenLevels,
  onZoomIn,
  onZoomOut,
  onResetCamera,
  onUpdateHydraulic,
  onDeleteSelectedHydraulic,
  onDeselectHydraulic,
  onSetHydraulicTargetLive,
}: GameHudProps) {
  const isBuild = snapshot.mode === 'build';
  const budgetPct = Math.min(100, Math.round((snapshot.cost / Math.max(1, snapshot.budget)) * 100));
  const seasonInfo = SEASONS[snapshot.season];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Top perimeter row */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-left: Level & Budget cluster */}
        <div className="hud-panel pointer-events-auto rounded-xl px-3.5 py-2.5 flex items-center gap-4">
          <button
            type="button"
            data-testid="hud-lobby-btn"
            onClick={onOpenLevels}
            className="hud-btn cursor-pointer text-left hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a52] rounded"
            aria-label="Zur Lobby"
            title="Zur Level-Straße"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#5c7388] leading-none whitespace-nowrap">
              <Map className={`w-3.5 h-3.5 ${snapshot.levelIndex === -1 ? 'text-[#dc2626]' : 'text-[#e0533c]'}`} />
              <span className="tabular-nums">
                {snapshot.levelIndex === -1
                  ? 'Geheim · Level -1'
                  : `Level ${snapshot.levelIndex + 1}/${snapshot.totalLevels}`}
              </span>
              <span className="text-[#5c7388]/40">·</span>
              <span
                className="font-semibold px-1.5 py-0.5 rounded text-[10px]"
                style={
                  snapshot.levelIndex === -1
                    ? { color: '#b91c1c', backgroundColor: 'rgba(220, 38, 38, 0.14)' }
                    : { color: seasonInfo.accentColor, backgroundColor: seasonInfo.badgeBg }
                }
              >
                {snapshot.levelIndex === -1 ? 'Abgrund' : seasonInfo.name}
              </span>
            </div>
            <div className="font-display text-base font-bold text-[#142d42] leading-tight mt-0.5 whitespace-nowrap">
              {snapshot.levelName}
            </div>
            {snapshot.specialBadge && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1">
                <div
                  data-testid="special-badge"
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold leading-none ${
                    snapshot.levelIndex === -1 ? 'text-[#b91c1c]' : 'text-[#b45309]'
                  }`}
                >
                  <SpecialIcon kind={snapshot.specialBadge.kind} />
                  <span>{snapshot.specialBadge.label}</span>
                </div>
              </div>
            )}
          </button>

          <div className="h-8 w-px bg-[#1e3a52]/12 hidden sm:block" aria-hidden="true" />

          <div className="min-w-[116px] sm:min-w-[140px]">
            <div className="flex items-baseline justify-between gap-2 text-[11px] leading-none">
              <span className="text-[#5c7388] font-medium">Budget</span>
              <span
                data-testid="budget-readout"
                className={`font-mono font-semibold tabular-nums ${
                  snapshot.overBudget ? 'text-[#b91c1c]' : 'text-[#142d42]'
                }`}
              >
                {formatCurrency(snapshot.cost)} / {formatCurrency(snapshot.budget)}
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-[#1e3a52]/12 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  snapshot.overBudget
                    ? 'bg-[#dc2626]'
                    : budgetPct > 85
                      ? 'bg-[#f59e0b]'
                      : 'bg-[#229661]'
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
            {(Math.abs(snapshot.elevationDelta) >= 0.2 || snapshot.slopePct >= 2 || (snapshot.waterMode && snapshot.waterMode !== 'static')) && (
              <div className="mt-1.5 flex items-center gap-2 text-[10px] font-mono font-semibold text-[#335069] tabular-nums whitespace-nowrap">
                {Math.abs(snapshot.elevationDelta) >= 0.2 && (
                  <span title="Höhenunterschied & max. Steigung">
                    {snapshot.elevationDelta > 0 ? '↗' : '↘'} {Math.abs(snapshot.elevationDelta).toFixed(1).replace('.', ',')}m · {Math.round(snapshot.slopePct)}%
                  </span>
                )}
                {snapshot.waterMode && snapshot.waterMode !== 'static' && (
                  <span className="text-[#0284c7]" title="Dynamischer Wasserstand">
                    Pegel {snapshot.waterRiseMeters >= 0 ? '+' : ''}{snapshot.waterRiseMeters.toFixed(1).replace('.', ',')}m
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Top-right: Simulation action + compact square utility icons + zoom controls */}
        <div className="flex flex-col md:flex-row items-end md:items-center gap-1.5 md:gap-2 pointer-events-auto">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="sim-toggle"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSim();
              }}
              className={`hud-btn cursor-pointer inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl font-semibold text-sm shadow-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a52] ${
                isBuild
                  ? 'bg-[#e0533c] hover:bg-[#c8432e] text-white'
                  : 'bg-[#163047] hover:bg-[#0f2233] text-white'
              }`}
            >
              {isBuild ? (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Testen
                </>
              ) : (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stoppen
                </>
              )}
            </button>

            <div className="hud-panel rounded-xl p-1 flex items-center gap-0.5">
              {isBuild && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onUndo();
                    }}
                    disabled={!snapshot.canUndo}
                    aria-label="Rückgängig"
                    title="Rückgängig (Strg+Z)"
                    className="hud-btn cursor-pointer p-2 rounded-lg text-[#1e3a52] hover:bg-[#1e3a52]/8 disabled:opacity-30 disabled:cursor-default"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onRedo();
                    }}
                    disabled={!snapshot.canRedo}
                    aria-label="Wiederholen"
                    title="Wiederholen (Strg+Umschalt+Z)"
                    className="hud-btn cursor-pointer p-2 rounded-lg text-[#1e3a52] hover:bg-[#1e3a52]/8 disabled:opacity-30 disabled:cursor-default"
                  >
                    <Redo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleGrid();
                    }}
                    aria-label="Raster umschalten"
                    title="Raster (G)"
                    className={`hud-btn cursor-pointer p-2 rounded-lg ${
                      snapshot.showGrid
                        ? 'bg-[#1e3a52]/12 text-[#142d42]'
                        : 'text-[#5c7388] hover:bg-[#1e3a52]/8'
                    }`}
                  >
                    <Grid3X3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleGhost();
                    }}
                    aria-label="Bauvorlage anzeigen"
                    title="Skizze zeigen (H)"
                    className={`hud-btn cursor-pointer p-2 rounded-lg ${
                      snapshot.showGhost
                        ? 'bg-[#f2a900]/22 text-[#8f5d00]'
                        : 'text-[#5c7388] hover:bg-[#1e3a52]/8'
                    }`}
                  >
                    <Lightbulb className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onClear();
                    }}
                    disabled={snapshot.memberCount === 0}
                    aria-label="Brücke leeren"
                    title="Alle Elemente löschen"
                    className="hud-btn cursor-pointer p-2 rounded-lg text-[#5c7388] hover:text-[#b91c1c] hover:bg-[#dc2626]/10 disabled:opacity-30 disabled:cursor-default"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleStress();
                }}
                aria-label="Spannungsansicht"
                title="Spannung anzeigen (S)"
                className={`hud-btn cursor-pointer p-2 rounded-lg ${
                  snapshot.showStress
                    ? 'bg-[#229661]/15 text-[#176843]'
                    : 'text-[#5c7388] hover:bg-[#1e3a52]/8'
                }`}
              >
                <Activity className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={snapshot.muted ? 'Ton einschalten' : 'Ton stummschalten'}
                title="Ton (M)"
                className="hud-btn cursor-pointer p-2 rounded-lg text-[#1e3a52] hover:bg-[#1e3a52]/8"
              >
                {snapshot.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                aria-label="Pause"
                title="Pause (P)"
                className="hud-btn cursor-pointer p-2 rounded-lg text-[#1e3a52] hover:bg-[#1e3a52]/8"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {(onZoomIn || onZoomOut || onResetCamera) && (
            <div className="hud-panel rounded-xl p-1 flex items-center gap-0.5">
              {onZoomOut && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onZoomOut();
                  }}
                  aria-label="Herauszoomen"
                  title="Herauszoomen (Mausrad)"
                  className="hud-btn cursor-pointer p-1.5 rounded-lg text-[#1e3a52] hover:bg-[#1e3a52]/8"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                data-testid="zoom-reset-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResetCamera?.();
                }}
                title="Kamera zurücksetzen (R)"
                className="hud-btn cursor-pointer px-1.5 py-1 rounded-md text-[10px] font-mono font-semibold text-[#1e3a52] hover:bg-[#1e3a52]/8 tabular-nums flex items-center gap-1"
              >
                {snapshot.zoomPct}%
                <Maximize2 className="w-3 h-3 opacity-60" />
              </button>
              {onZoomIn && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onZoomIn();
                  }}
                  aria-label="Heranzoomen"
                  title="Heranzoomen (Mausrad)"
                  className="hud-btn cursor-pointer p-1.5 rounded-lg text-[#1e3a52] hover:bg-[#1e3a52]/8"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom dock: Material Palette (Build) OR Simulation Status Bar (Simulating) */}
      <div className="flex flex-col items-center gap-1.5">
        {isBuild && snapshot.memberCount === 0 && (
          <div className="text-xs font-medium text-[#163047]/90 bg-[#f8fafc]/88 px-3 py-1 rounded-md shadow-sm pointer-events-none">
            {snapshot.levelHint}
          </div>
        )}

        {snapshot.criticalWarning && !isBuild && (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white bg-[#b91c1c]/92 px-3 py-1 rounded-md shadow-md pointer-events-none">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{snapshot.criticalWarning}</span>
          </div>
        )}

        {isBuild && snapshot.selectedHydraulic && (
          <div
            data-testid="hydraulic-inspector"
            className="hud-panel pointer-events-auto rounded-xl px-3.5 py-2 flex flex-wrap items-center gap-3 text-xs text-[#142d42] shadow-md max-w-full"
          >
            <span className="font-display font-bold text-[#0f766e] whitespace-nowrap">
              {snapshot.selectedHydraulic.label ?? 'Hydraulik'}
            </span>
            <div className="h-4 w-px bg-[#1e3a52]/14 hidden sm:block" aria-hidden="true" />
            <label className="flex items-center gap-2 whitespace-nowrap">
              <span className="text-[#5c7388] font-medium">Ziel</span>
              <input
                type="range"
                data-testid="hydraulic-target-slider"
                min={snapshot.selectedHydraulic.minLength}
                max={snapshot.selectedHydraulic.maxLength}
                step={0.1}
                value={snapshot.selectedHydraulic.targetLength}
                onChange={(e) =>
                  onUpdateHydraulic?.(snapshot.selectedHydraulic!.id, {
                    targetLength: parseFloat(e.target.value),
                  })
                }
                className="w-24 accent-[#0f766e] cursor-pointer"
              />
              <span className="font-mono font-semibold tabular-nums w-11 text-right">
                {snapshot.selectedHydraulic.targetLength.toFixed(1).replace('.', ',')} m
              </span>
            </label>
            <div className="flex items-center gap-1 rounded-lg bg-[#1e3a52]/8 p-0.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateHydraulic?.(snapshot.selectedHydraulic!.id, {
                    triggerMode: 'onVehicle',
                  })
                }
                className={`hud-btn cursor-pointer px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  snapshot.selectedHydraulic.triggerMode === 'onVehicle'
                    ? 'bg-[#0f766e] text-white'
                    : 'text-[#335069] hover:bg-white/50'
                }`}
              >
                Bei Fahrzeug
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateHydraulic?.(snapshot.selectedHydraulic!.id, {
                    triggerMode: 'immediate',
                  })
                }
                className={`hud-btn cursor-pointer px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  snapshot.selectedHydraulic.triggerMode === 'immediate'
                    ? 'bg-[#0f766e] text-white'
                    : 'text-[#335069] hover:bg-white/50'
                }`}
              >
                Sofort
              </button>
            </div>
            {!snapshot.selectedHydraulic.locked && (
              <button
                type="button"
                data-testid="hydraulic-delete-btn"
                onClick={() => onDeleteSelectedHydraulic?.()}
                aria-label="Zylinder löschen"
                title="Zylinder löschen"
                className="hud-btn cursor-pointer p-1 rounded-md text-[#5c7388] hover:text-[#b91c1c] hover:bg-[#dc2626]/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onDeselectHydraulic?.()}
              className="hud-btn cursor-pointer px-1.5 py-0.5 rounded text-[11px] font-semibold text-[#5c7388] hover:bg-[#1e3a52]/10"
              aria-label="Auswahl schließen"
            >
              ×
            </button>
          </div>
        )}

        {isBuild ? (
          <div className="hud-panel pointer-events-auto rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto max-w-full">
            {snapshot.availableMaterials.map((mat) => {
              const spec = MATERIALS[mat];
              const active = snapshot.activeTool === mat;
              return (
                <button
                  key={mat}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectTool(mat);
                  }}
                  className={`hud-btn cursor-pointer flex items-center gap-2.5 px-3 py-2 rounded-lg text-left whitespace-nowrap shrink-0 border ${
                    active
                      ? 'bg-[#163047] text-white border-[#163047] shadow-sm'
                      : 'bg-transparent text-[#163047] border-transparent hover:bg-[#1e3a52]/7'
                  }`}
                >
                  <MaterialSwatch material={mat} />
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-semibold leading-tight">
                      <span>{spec.name}</span>
                      <span
                        className={`text-[10px] font-mono ${
                          active ? 'text-white/70' : 'text-[#5c7388]'
                        }`}
                      >
                        [{spec.hotkey}]
                      </span>
                    </div>
                    <div
                      className={`text-[11px] font-mono tabular-nums leading-tight mt-0.5 ${
                        active ? 'text-white/80' : 'text-[#5c7388]'
                      }`}
                    >
                      ${spec.costPerMeter}/m
                    </div>
                  </div>
                </button>
              );
            })}

            {snapshot.hydraulicToolAllowed && (
              <button
                type="button"
                data-testid="tool-hydraulic"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectTool('hydraulic');
                }}
                className={`hud-btn cursor-pointer flex items-center gap-2.5 px-3 py-2 rounded-lg text-left whitespace-nowrap shrink-0 border ${
                  snapshot.activeTool === 'hydraulic'
                    ? 'bg-[#0f766e] text-white border-[#0f766e] shadow-sm'
                    : 'bg-transparent text-[#163047] border-transparent hover:bg-[#0f766e]/10'
                }`}
              >
                <HydraulicSwatch />
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold leading-tight">
                    <span>{HYDRAULIC_SPEC.name}</span>
                    <span
                      className={`text-[10px] font-mono ${
                        snapshot.activeTool === 'hydraulic' ? 'text-white/75' : 'text-[#5c7388]'
                      }`}
                    >
                      [{HYDRAULIC_SPEC.hotkey}]
                    </span>
                  </div>
                  <div
                    className={`text-[11px] font-mono tabular-nums leading-tight mt-0.5 ${
                      snapshot.activeTool === 'hydraulic' ? 'text-white/85' : 'text-[#5c7388]'
                    }`}
                  >
                    ${HYDRAULIC_SPEC.baseCost}+{HYDRAULIC_SPEC.costPerMeter}/m
                    {snapshot.hydraulicMaxCount !== null
                      ? ` · ${snapshot.hydraulicCount}/${snapshot.hydraulicMaxCount}`
                      : ''}
                  </div>
                </div>
              </button>
            )}

            <div className="h-8 w-px bg-[#1e3a52]/14 mx-1 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectTool('move');
              }}
              aria-label="Knoten verschieben"
              title="Knoten verschieben (V)"
              className={`hud-btn cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 ${
                snapshot.activeTool === 'move'
                  ? 'bg-[#163047] text-white'
                  : 'text-[#1e3a52] hover:bg-[#1e3a52]/7'
              }`}
            >
              <Move className="w-4 h-4" />
              <span className="hidden sm:inline">Schieben</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectTool('erase');
              }}
              aria-label="Löschen"
              title="Löschen (X oder Rechtsklick)"
              className={`hud-btn cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 ${
                snapshot.activeTool === 'erase'
                  ? 'bg-[#b91c1c] text-white'
                  : 'text-[#1e3a52] hover:bg-[#dc2626]/10 hover:text-[#b91c1c]'
              }`}
            >
              <Eraser className="w-4 h-4" />
              <span className="hidden sm:inline">Löschen</span>
            </button>

            {snapshot.showGhost && (
              <button
                type="button"
                data-testid="load-reference"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onLoadReference();
                }}
                className="hud-btn cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-[#8f5d00] bg-[#f2a900]/20 hover:bg-[#f2a900]/32 whitespace-nowrap shrink-0 ml-1"
              >
                <Wand2 className="w-4 h-4" />
                <span>Vorlage bauen</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 w-full max-w-2xl">
            <div className="hud-panel-dark pointer-events-auto rounded-xl px-4 py-2.5 flex items-center gap-4 sm:gap-5 text-white flex-wrap justify-center">
              <div className="flex items-center gap-2 text-sm tabular-nums whitespace-nowrap">
                <span className="text-white/65">Ziel</span>
                <span className="font-mono font-semibold">
                  {snapshot.simVehiclesArrived}/{snapshot.simVehiclesTotal}
                </span>
              </div>

              <div className="w-24 sm:w-40 h-2 rounded-full bg-white/16 overflow-hidden">
                <div
                  className="h-full bg-[#38b87c] transition-all duration-100"
                  style={{ width: `${Math.round(snapshot.simProgress * 100)}%` }}
                />
              </div>

              <div className="flex items-center gap-2 text-sm tabular-nums whitespace-nowrap">
                <span className="text-white/65">Spitzenlast</span>
                <span
                  className={`font-mono font-semibold ${
                    snapshot.simMaxStress > 0.85
                      ? 'text-[#f87171]'
                      : snapshot.simMaxStress > 0.6
                        ? 'text-[#fbbf24]'
                        : 'text-[#6ee7b7]'
                  }`}
                >
                  {Math.round(snapshot.simMaxStress * 100)}%
                </span>
              </div>

              {snapshot.waterMode && snapshot.waterMode !== 'static' && (
                <div className="flex items-center gap-1 text-sm tabular-nums whitespace-nowrap text-[#7dd3fc]">
                  <Waves className="w-3.5 h-3.5" />
                  <span className="font-mono font-semibold">
                    {snapshot.waterRiseMeters >= 0 ? '+' : ''}
                    {snapshot.waterRiseMeters.toFixed(1).replace('.', ',')}m
                  </span>
                </div>
              )}

              {snapshot.starsTotal > 0 && (
                <div className="flex items-center gap-1 text-sm tabular-nums whitespace-nowrap text-[#fde047]">
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span className="font-mono font-semibold">
                    {snapshot.starsCollected}/{snapshot.starsTotal}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleSpeed();
                }}
                aria-label="Simulationsgeschwindigkeit"
                className={`hud-btn cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono font-semibold tabular-nums ${
                  snapshot.simSpeed === 2
                    ? 'bg-[#f59e0b] text-[#142d42]'
                    : 'bg-white/12 text-white hover:bg-white/22'
                }`}
              >
                <FastForward className="w-3.5 h-3.5" />
                {snapshot.simSpeed}×
              </button>
            </div>

            {snapshot.hydraulics.length > 0 && (
              <div className="hud-panel-dark pointer-events-auto rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-center gap-3 text-xs text-white">
                {snapshot.hydraulics.map((h) => (
                  <div key={h.id} className="flex items-center gap-2 whitespace-nowrap">
                    <span className={`font-mono font-semibold ${h.broken ? 'text-[#f87171]' : 'text-[#5eead4]'}`}>
                      {h.label}
                    </span>
                    <input
                      type="range"
                      min={h.minLength}
                      max={h.maxLength}
                      step={0.1}
                      disabled={h.broken}
                      value={h.targetLength}
                      onChange={(e) => onSetHydraulicTargetLive?.(h.id, parseFloat(e.target.value))}
                      className="w-16 accent-[#14b8a6] cursor-pointer disabled:opacity-40"
                    />
                    <span className="font-mono tabular-nums text-[11px] text-white/85">
                      {h.currentLength.toFixed(1).replace('.', ',')}m
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
