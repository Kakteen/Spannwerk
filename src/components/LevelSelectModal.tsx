import { Star, X } from 'lucide-react';
import { LEVELS } from '../game/levels';
import { formatCurrency } from '../game/rules';
import { LevelProgress } from '../game/types';

interface LevelSelectModalProps {
  currentIndex: number;
  progress: Record<string, LevelProgress>;
  onSelect: (index: number) => void;
  onClose: () => void;
}

export function LevelSelectModal({
  currentIndex,
  progress,
  onSelect,
  onClose,
}: LevelSelectModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#0f2233]/45"
      role="dialog"
      aria-modal="true"
      aria-label="Level auswählen"
    >
      <div className="hud-panel w-full max-w-2xl rounded-xl p-6 text-[#142d42]">
        <div className="flex items-center justify-between pb-4 border-b border-[#1e3a52]/12">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">Level auswählen</h2>
            <p className="text-sm text-[#496278] mt-0.5">
              Sechs Bauaufgaben von der Holzbrücke bis zur Schwerlast-Überquerung.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="hud-btn cursor-pointer p-2 rounded-lg text-[#496278] hover:text-[#142d42] hover:bg-[#1e3a52]/8"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
          {LEVELS.map((lvl, idx) => {
            const p = progress[lvl.id];
            const isActive = idx === currentIndex;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => onSelect(idx)}
                className={`hud-btn cursor-pointer text-left p-4 rounded-lg border transition-colors ${
                  isActive
                    ? 'bg-white border-[#e0533c] shadow-sm'
                    : 'bg-white/75 border-[#1e3a52]/12 hover:bg-white hover:border-[#1e3a52]/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[#5c7388] tabular-nums">
                      Level {idx + 1} · {formatCurrency(lvl.budget)} Budget
                    </div>
                    <div className="font-display text-lg font-semibold text-[#142d42] mt-0.5">
                      {lvl.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0 pt-0.5" aria-label={`${p?.stars ?? 0} von 3 Sternen`}>
                    {[1, 2, 3].map((star) => (
                      <Star
                        key={star}
                        className={`w-4 h-4 ${
                          p && p.stars >= star
                            ? 'fill-[#f2a900] text-[#d99000]'
                            : 'text-[#1e3a52]/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-[#496278]">
                  <span>{lvl.subtitle}</span>
                  {p?.completed && (
                    <span className="font-mono tabular-nums text-[#1f6f52] font-medium">
                      Best: {formatCurrency(p.bestCost)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
