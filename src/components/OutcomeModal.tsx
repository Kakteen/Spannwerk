import { ArrowRight, Hammer, Play, RotateCcw, Star } from 'lucide-react';
import { HYDRAULIC_LEVEL_BASE_INDEX, isHydraulicLevelIndex } from '../game/levels';
import { formatCurrency } from '../game/rules';
import { HudSnapshot } from '../game/types';

interface OutcomeModalProps {
  snapshot: HudSnapshot;
  onResume: () => void;
  onContinueBuild: () => void;
  onRetrySim: () => void;
  onNextLevel: () => void;
  onOpenLevels: () => void;
  onTitle: () => void;
}

export function OutcomeModal({
  snapshot,
  onResume,
  onContinueBuild,
  onRetrySim,
  onNextLevel,
  onOpenLevels,
  onTitle,
}: OutcomeModalProps) {
  if (snapshot.screen === 'paused') {
    return (
      <div
        className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#0f2233]/45"
        role="dialog"
        aria-modal="true"
        aria-label="Spiel pausiert"
      >
        <div className="hud-panel w-full max-w-sm rounded-xl p-6 text-[#142d42]">
          <h2 className="font-display text-2xl font-bold tracking-tight">Pause</h2>
          <p className="text-sm text-[#496278] mt-1">
            {snapshot.levelIndex === -1
              ? `Geheim · Level -1 · ${snapshot.levelName}`
              : isHydraulicLevelIndex(snapshot.levelIndex)
                ? `Hydraulik ${snapshot.levelIndex - HYDRAULIC_LEVEL_BASE_INDEX + 1} · ${snapshot.levelName}`
                : `Level ${snapshot.levelIndex + 1} · ${snapshot.levelName}`}
          </p>

          <div className="flex flex-col gap-2.5 mt-6">
            <button
              type="button"
              onClick={onResume}
              className="hud-btn cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#e0533c] hover:bg-[#c8432e] text-white font-semibold text-sm"
            >
              <Play className="w-4 h-4 fill-current" />
              Fortsetzen
            </button>
            <button
              type="button"
              onClick={onOpenLevels}
              className="hud-btn cursor-pointer px-4 py-2.5 rounded-lg bg-white border border-[#1e3a52]/15 hover:bg-[#f1f5f9] text-[#142d42] font-medium text-sm"
            >
              Zur Lobby
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="hud-btn cursor-pointer px-4 py-2.5 rounded-lg text-[#496278] hover:text-[#142d42] hover:bg-[#1e3a52]/6 font-medium text-sm"
            >
              Zum Startbildschirm
            </button>
          </div>
        </div>
      </div>
    );
  }

  const outcome = snapshot.outcome;
  if (!outcome) return null;

  if (outcome.kind === 'victory') {
    const withinBudget = outcome.cost <= outcome.budget;
    return (
      <div
        className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#0f2233]/40"
        role="dialog"
        aria-modal="true"
        aria-label="Brücke hat gehalten"
      >
        <div className="hud-panel w-full max-w-md rounded-xl p-6 text-[#142d42]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#1f6f52]">
                {snapshot.levelIndex === -1
                  ? 'Geheimes Level -1 bezwungen'
                  : isHydraulicLevelIndex(snapshot.levelIndex)
                    ? `Hydraulik ${snapshot.levelIndex - HYDRAULIC_LEVEL_BASE_INDEX + 1} abgeschlossen`
                    : `Level ${snapshot.levelIndex + 1} abgeschlossen`}
                {outcome.isNewBest && ' · Neue Bestmarke'}
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight mt-0.5">
                Brücke hält!
              </h2>
            </div>
            <div className="flex items-center gap-1 pt-1" aria-label={`${outcome.stars} von 3 Sternen`}>
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-6 h-6 ${
                    outcome.stars >= s
                      ? 'fill-[#f2a900] text-[#d99000]'
                      : 'text-[#1e3a52]/18'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mt-5 py-4 border-y border-[#1e3a52]/12">
            <div>
              <div className="text-xs text-[#5c7388]">Baukosten</div>
              <div
                className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                  withinBudget ? 'text-[#142d42]' : 'text-[#b91c1c]'
                }`}
              >
                {formatCurrency(outcome.cost)}
              </div>
              <div className="text-xs text-[#5c7388] tabular-nums">
                von {formatCurrency(outcome.budget)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5c7388]">Spitzenlast</div>
              <div className="font-mono text-lg font-semibold tabular-nums mt-0.5 text-[#142d42]">
                {Math.round(outcome.maxStress * 100)}%
              </div>
              <div className="text-xs text-[#5c7388]">
                {outcome.brokenCount === 0 ? 'Kein Bruch' : `${outcome.brokenCount} Brüche`}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#5c7388]">Bewertung</div>
              <div className="font-mono text-lg font-semibold tabular-nums mt-0.5 text-[#142d42]">
                {outcome.stars}/3
              </div>
              <div className="text-xs text-[#5c7388]">
                {withinBudget ? 'Im Budget' : 'Über Budget'}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 mt-5">
            <button
              type="button"
              data-start="true"
              onClick={onOpenLevels}
              className="hud-btn flex-1 cursor-pointer inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#e0533c] hover:bg-[#c8432e] text-white font-semibold text-sm whitespace-nowrap"
            >
              Zur Lobby
              <ArrowRight className="w-4 h-4" />
            </button>
            {outcome.hasNextLevel && (
              <button
                type="button"
                onClick={onNextLevel}
                className="hud-btn cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#1e3a52]/15 hover:bg-[#f1f5f9] text-[#142d42] font-medium text-sm whitespace-nowrap"
              >
                Nächstes
              </button>
            )}
            <button
              type="button"
              onClick={onContinueBuild}
              className="hud-btn cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#1e3a52]/15 hover:bg-[#f1f5f9] text-[#142d42] font-medium text-sm whitespace-nowrap"
            >
              <Hammer className="w-4 h-4" />
              Optimieren
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Failure modal
  const failText =
    outcome.failReason === 'water'
      ? 'Ein Fahrzeug ist ins Wasser gestürzt.'
      : outcome.failReason === 'flipped'
        ? 'Ein Fahrzeug hat sich überschlagen.'
        : 'Ein Fahrzeug konnte die Brücke nicht passieren.';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#0f2233]/40"
      role="dialog"
      aria-modal="true"
      aria-label="Einsturz"
    >
      <div className="hud-panel w-full max-w-md rounded-xl p-6 text-[#142d42]">
        <div className="text-xs font-medium text-[#b91c1c]">Konstruktion fehlgeschlagen</div>
        <h2 className="font-display text-3xl font-bold tracking-tight mt-0.5">
          Einsturz
        </h2>
        <p className="text-sm text-[#496278] mt-1">{failText}</p>

        <div className="grid grid-cols-3 gap-3 mt-5 py-4 border-y border-[#1e3a52]/12">
          <div>
            <div className="text-xs text-[#5c7388]">Brüche</div>
            <div className="font-mono text-lg font-semibold tabular-nums mt-0.5 text-[#b91c1c]">
              {outcome.brokenCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5c7388]">Spitzenlast</div>
            <div className="font-mono text-lg font-semibold tabular-nums mt-0.5 text-[#142d42]">
              {Math.round(outcome.maxStress * 100)}%
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5c7388]">Baukosten</div>
            <div className="font-mono text-lg font-semibold tabular-nums mt-0.5 text-[#142d42]">
              {formatCurrency(outcome.cost)}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 mt-5">
          <button
            type="button"
            data-start="true"
            onClick={onContinueBuild}
            className="hud-btn flex-1 cursor-pointer inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#e0533c] hover:bg-[#c8432e] text-white font-semibold text-sm whitespace-nowrap"
          >
            <Hammer className="w-4 h-4" />
            Weiterbauen
          </button>
          <button
            type="button"
            onClick={onRetrySim}
            className="hud-btn cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#1e3a52]/15 hover:bg-[#f1f5f9] text-[#142d42] font-medium text-sm whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Nochmal
          </button>
          <button
            type="button"
            onClick={onOpenLevels}
            className="hud-btn cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#1e3a52]/15 hover:bg-[#f1f5f9] text-[#142d42] font-medium text-sm whitespace-nowrap"
          >
            Lobby
          </button>
        </div>
      </div>
    </div>
  );
}
