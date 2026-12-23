import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Star, X } from 'lucide-react';
import { LEVEL_CHAPTERS, LEVELS } from '../game/levels';
import { formatCurrency } from '../game/rules';
import { getLevelSeason, LevelProgress, SEASONS } from '../game/types';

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
  const initialChapter = Math.floor(currentIndex / 10);
  const [chapterIdx, setChapterIdx] = useState(
    Math.max(0, Math.min(LEVEL_CHAPTERS.length - 1, initialChapter))
  );

  const chapter = LEVEL_CHAPTERS[chapterIdx];

  const stats = useMemo(() => {
    let completed = 0;
    let stars = 0;
    for (const lvl of LEVELS) {
      const p = progress[lvl.id];
      if (p?.completed) completed++;
      if (p?.stars) stars += p.stars;
    }
    return {
      completed,
      stars,
      totalLevels: LEVELS.length,
      maxStars: LEVELS.length * 3,
    };
  }, [progress]);

  const visibleLevels = useMemo(
    () => LEVELS.slice(chapter.startIndex, chapter.endIndex + 1),
    [chapter.endIndex, chapter.startIndex]
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-[#0f2233]/48"
      role="dialog"
      aria-modal="true"
      aria-label="Level auswählen"
    >
      <div className="hud-panel w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl p-5 sm:p-6 text-[#142d42]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-3.5 border-b border-[#1e3a52]/12 shrink-0">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">Level auswählen</h2>
            <p className="text-sm text-[#496278] mt-0.5 tabular-nums">
              {stats.completed} / {stats.totalLevels} abgeschlossen · {stats.stars} / {stats.maxStars} Sterne
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="hud-btn cursor-pointer p-2 rounded-lg text-[#496278] hover:text-[#142d42] hover:bg-[#1e3a52]/8 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Biome Region + Chapter segmented selector (3 regions x 10 chapters x 10 levels) */}
        <div className="flex items-center gap-1.5 mt-4 shrink-0 overflow-x-auto">
          {[
            { region: 0, label: 'Klassik · 1–100', startChapter: 0 },
            { region: 1, label: 'Wüste · 101–200', startChapter: 10 },
            { region: 2, label: 'Dschungel · 201–300', startChapter: 20 },
          ].map((r) => {
            const activeRegion = Math.floor(chapterIdx / 10);
            const isReg = activeRegion === r.region;
            let regDone = 0;
            for (let i = r.region * 100; i < r.region * 100 + 100; i++) {
              if (progress[LEVELS[i].id]?.completed) regDone++;
            }
            return (
              <button
                key={r.region}
                type="button"
                onClick={() => setChapterIdx(r.startChapter)}
                className={`hud-btn cursor-pointer px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                  isReg
                    ? 'bg-[#e0533c] text-white border-[#e0533c]'
                    : 'bg-white/75 text-[#334d63] border-[#1e3a52]/14 hover:bg-white'
                }`}
              >
                <span>{r.label}</span>
                {regDone > 0 && (
                  <span className={`ml-1.5 tabular-nums ${isReg ? 'text-white/85' : 'text-[#1f6f52]'}`}>
                    {regDone}/100
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 mt-2 shrink-0 overflow-x-auto pb-1">
          {LEVEL_CHAPTERS.slice(
            Math.floor(chapterIdx / 10) * 10,
            Math.floor(chapterIdx / 10) * 10 + 10
          ).map((ch) => {
            const active = ch.index === chapterIdx;
            let chDone = 0;
            for (let i = ch.startIndex; i <= ch.endIndex; i++) {
              if (progress[LEVELS[i].id]?.completed) chDone++;
            }
            return (
              <button
                key={ch.index}
                type="button"
                onClick={() => setChapterIdx(ch.index)}
                className={`hud-btn cursor-pointer px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'bg-[#163047] text-white border-[#163047]'
                    : 'bg-white/70 text-[#334d63] border-[#1e3a52]/14 hover:bg-white hover:border-[#1e3a52]/30'
                }`}
              >
                <span className="tabular-nums font-semibold">
                  {ch.startIndex + 1}–{ch.endIndex + 1}
                </span>
                {chDone > 0 && (
                  <span className={`ml-1.5 tabular-nums ${active ? 'text-white/75' : 'text-[#1f6f52]'}`}>
                    {chDone}/10
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Chapter Heading & Prev/Next buttons */}
        <div className="flex items-center justify-between gap-3 mt-3.5 mb-2.5 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[#5c7388] tabular-nums">
              <span>
                Kapitel {chapter.index + 1} von {LEVEL_CHAPTERS.length} · Level {chapter.startIndex + 1}–{chapter.endIndex + 1}
              </span>
              <span
                className="font-semibold px-1.5 py-0.5 rounded text-[10px]"
                style={{
                  color: SEASONS[getLevelSeason(chapter.startIndex)].accentColor,
                  backgroundColor: SEASONS[getLevelSeason(chapter.startIndex)].badgeBg,
                }}
              >
                {SEASONS[getLevelSeason(chapter.startIndex)].name}
              </span>
            </div>
            <h3 className="font-display text-lg font-semibold text-[#142d42] truncate">
              {chapter.name}
            </h3>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={chapterIdx === 0}
              onClick={() => setChapterIdx((c) => Math.max(0, c - 1))}
              aria-label="Vorheriges Kapitel"
              className="hud-btn cursor-pointer p-1.5 rounded-lg border border-[#1e3a52]/15 bg-white/80 hover:bg-white text-[#163047] disabled:opacity-30 disabled:cursor-default"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={chapterIdx === LEVEL_CHAPTERS.length - 1}
              onClick={() => setChapterIdx((c) => Math.min(LEVEL_CHAPTERS.length - 1, c + 1))}
              aria-label="Nächstes Kapitel"
              className="hud-btn cursor-pointer p-1.5 rounded-lg border border-[#1e3a52]/15 bg-white/80 hover:bg-white text-[#163047] disabled:opacity-30 disabled:cursor-default"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Level Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-2.5 overflow-y-auto pr-1 min-h-0">
          {visibleLevels.map((lvl) => {
            const p = progress[lvl.id];
            const isActive = lvl.index === currentIndex;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => onSelect(lvl.index)}
                className={`hud-btn cursor-pointer text-left px-3.5 py-3 rounded-lg border transition-colors ${
                  isActive
                    ? 'bg-white border-[#e0533c] shadow-sm'
                    : 'bg-white/75 border-[#1e3a52]/12 hover:bg-white hover:border-[#1e3a52]/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#5c7388] tabular-nums">
                      <span>
                        Level {lvl.index + 1} · {formatCurrency(lvl.budget)} Budget
                      </span>
                    </div>
                    <div className="font-display text-base font-semibold text-[#142d42] mt-0.5 truncate">
                      {lvl.name}
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-0.5 shrink-0 pt-0.5"
                    aria-label={`${p?.stars ?? 0} von 3 Sternen`}
                  >
                    {[1, 2, 3].map((star) => (
                      <Star
                        key={star}
                        className={`w-3.5 h-3.5 ${
                          p && p.stars >= star
                            ? 'fill-[#f2a900] text-[#d99000]'
                            : 'text-[#1e3a52]/18'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#496278]">
                  <span className="truncate">{lvl.subtitle}</span>
                  {p?.completed ? (
                    <span className="font-mono tabular-nums text-[#1f6f52] font-medium shrink-0">
                      Best: {formatCurrency(p.bestCost)}
                    </span>
                  ) : lvl.specialBadge ? (
                    <span className="text-[10px] font-semibold text-[#b45309] shrink-0">
                      {lvl.specialBadge.label}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
