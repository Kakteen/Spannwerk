import { Map } from 'lucide-react';

interface TitleScreenProps {
  onStart: () => void;
  onOpenLevels: () => void;
}

export function TitleScreen({ onStart, onOpenLevels }: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-10 pointer-events-none">
      {/* Upper calm sky negative-space lockup */}
      <div className="flex flex-col items-center mt-2 md:mt-6 pointer-events-auto">
        <svg
          viewBox="0 0 420 112"
          className="w-[300px] sm:w-[390px] md:w-[440px] h-auto"
          role="img"
          aria-label="Spannwerk"
        >
          {/* Subtle architectural truss arch crest */}
          <g fill="none" stroke="#1e3a52" strokeLinecap="round" strokeLinejoin="round">
            <path d="M52 38 Q210 -8 368 38" strokeWidth="3.2" />
            <path d="M40 38 H380" strokeWidth="4.2" />
            <path d="M98 38 L128 21 L158 38 L188 15 L210 38 L232 15 L262 38 L292 21 L322 38" strokeWidth="2.1" opacity="0.72" />
            <circle cx="40" cy="38" r="4.5" fill="#d9533c" stroke="#1e3a52" strokeWidth="2" />
            <circle cx="380" cy="38" r="4.5" fill="#d9533c" stroke="#1e3a52" strokeWidth="2" />
          </g>

          {/* Wordmark */}
          <text
            x="210"
            y="96"
            textAnchor="middle"
            fontFamily="'Bricolage Grotesque', system-ui, sans-serif"
            fontWeight="700"
            fontSize="62"
            letterSpacing="-1.5"
            fill="#142d42"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="6"
            paintOrder="stroke fill"
          >
            Spannwerk
          </text>
        </svg>

        <div className="mt-7 flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="hud-btn cursor-pointer px-8 py-3 rounded-lg bg-[#e0533c] hover:bg-[#c8432e] text-white font-semibold text-base tracking-tight shadow-[0_8px_20px_rgba(224,83,60,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a52] focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
          >
            Spielen
          </button>
          <button
            type="button"
            onClick={onOpenLevels}
            className="hud-btn hud-panel cursor-pointer inline-flex items-center gap-2 px-5 py-3 rounded-lg text-[#163047] hover:bg-white font-medium text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a52] whitespace-nowrap shrink-0"
          >
            <Map className="w-4 h-4" />
            Level wählen
          </button>
        </div>
      </div>

      {/* Single flat borderless control hint in bottom safe margin */}
      <p
        className="text-sm font-medium text-white tracking-normal text-center"
        style={{ textShadow: '0 1px 4px rgba(12, 32, 50, 0.72)' }}
      >
        Ziehen: Bauen · Rechtsklick: Löschen · Leertaste: Testen
      </p>
    </div>
  );
}
