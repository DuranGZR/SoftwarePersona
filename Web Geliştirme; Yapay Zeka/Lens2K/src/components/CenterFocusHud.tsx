import { localizedMovieText } from "../engine/gridMath";
import type { Language, MovieItem, ThemeMode } from "../types/movie";
import { ScoreRing } from "./ScoreRing";

interface CenterFocusHudProps {
  movie: MovieItem | null;
  visible: boolean;
  focusUv: { x: number; y: number };
  lang: Language;
  theme: ThemeMode;
}

/**
 * Floating borderless Bird-Box style HUD anchored just above the magnified lens bubble,
 * clamped smoothly inside safe viewport bounds so cursor tracking feels organic and readable.
 */
export function CenterFocusHud({ movie, visible, focusUv, lang, theme }: CenterFocusHudProps) {
  if (!movie || !visible) return null;

  const { title, tagline, genres } = localizedMovieText(movie, lang);
  const isDark = theme === "dark";

  // Anchor cleanly above/below the lens bubble while keeping safe margins on narrow phones
  const clampedX = Math.max(4, Math.min(58, focusUv.x * 100 - 14));
  const placeBelow = focusUv.y < 0.34;
  const topPercent = placeBelow
    ? Math.min(72, focusUv.y * 100 + 16)
    : Math.max(10, focusUv.y * 100 - 28);

  return (
    <div
      style={{
        left: `${clampedX}%`,
        top: `${topPercent}%`,
        maxWidth: `min(420px, calc(100vw - ${clampedX}vw - 16px))`,
      }}
      className={`pointer-events-none fixed z-20 transition-[left,top,opacity] duration-150 ease-out ${
        isDark ? "text-white" : "text-white"
      }`}
      aria-live="polite"
    >
      {/* Soft radial readability scrim without boxy card edges (matching Bird Box screenshot) */}
      <div
        className="px-2 py-1"
        style={{
          textShadow: "0 2px 14px rgba(0,0,0,0.95), 0 1px 3px rgba(0,0,0,0.9)",
        }}
      >
        {tagline && (
          <p className="text-xs sm:text-[13px] text-white/90 font-normal truncate mb-0.5">
            {tagline}
          </p>
        )}
        <div className="flex items-baseline gap-2 flex-wrap">
          <h1 className="text-2xl sm:text-[32px] font-extrabold tracking-tight leading-[1.05]">
            {title}
          </h1>
          <span className="text-lg sm:text-2xl font-normal text-white/75 tabular-nums">
            ({movie.year})
          </span>
        </div>

        <div className="mt-2 flex items-center gap-1.5 flex-wrap">
          {genres.slice(0, 3).map((g) => (
            <span
              key={g}
              className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white text-zinc-950 shadow-md"
              style={{ textShadow: "none" }}
            >
              {g}
            </span>
          ))}
        </div>

        <div className="mt-2.5">
          <ScoreRing percent={movie.scorePercent} size={42} />
        </div>
      </div>
    </div>
  );
}
