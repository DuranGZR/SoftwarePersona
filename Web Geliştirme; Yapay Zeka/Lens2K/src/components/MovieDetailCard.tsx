import { Bookmark, Check, ExternalLink, Heart, Plus, X } from "lucide-react";
import { localizedMovieText } from "../engine/gridMath";
import { UI_COPY } from "../i18n/uiText";
import type { Language, MovieItem } from "../types/movie";
import { ScoreRing } from "./ScoreRing";

interface MovieDetailCardProps {
  movie: MovieItem | null;
  lang: Language;
  isInWatchlist: boolean;
  isFavorite: boolean;
  onToggleWatchlist: (id: number) => void;
  onToggleFavorite: (id: number) => void;
  onClose: () => void;
}

export function MovieDetailCard({
  movie,
  lang,
  isInWatchlist,
  isFavorite,
  onToggleWatchlist,
  onToggleFavorite,
  onClose,
}: MovieDetailCardProps) {
  if (!movie) return null;

  const copy = UI_COPY[lang];
  const { title, tagline, overview, genres } = localizedMovieText(movie, lang);
  const backdropUrl = movie.backdropPath
    ? `https://image.tmdb.org/t/p/w780${movie.backdropPath}`
    : null;
  const accent = movie.accentColor ?? "#1e293b";

  return (
    <aside
      role="dialog"
      aria-label={title}
      className="fixed left-3 right-3 top-14 sm:left-5 sm:top-5 sm:right-auto sm:w-[540px] z-30 rounded-2xl overflow-hidden border border-white/25 shadow-[0_32px_80px_rgba(0,0,0,0.88)] bg-zinc-950 text-white animate-card-in"
    >
      <div className="relative min-h-[248px] sm:min-h-[360px] flex flex-col justify-between overflow-hidden">
        {backdropUrl ? (
          <img
            src={backdropUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center opacity-95"
          />
        ) : (
          <div
            className="absolute inset-0 opacity-85"
            style={{
              background: `radial-gradient(circle at 80% 20%, ${accent}, #09090b 78%)`,
            }}
          />
        )}
        {/* Light cinematic scrim: preserves vivid backdrop photography while keeping white text legible */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.48) 48%, rgba(0,0,0,0.78) 100%)",
          }}
        />

        <div
          className="relative p-4 sm:p-7 flex-1 flex flex-col justify-between gap-3 sm:gap-5"
          style={{ textShadow: "0 1px 10px rgba(0,0,0,0.85)" }}
        >
          <div className="space-y-2.5 sm:space-y-3">
            {/* Top row: Larger Title (Year) + TMDB Score Ring */}
            <div className="flex items-start justify-between gap-3 sm:gap-4">
              <div className="min-w-0">
                <h2 className="text-2xl sm:text-[36px] font-extrabold leading-[1.06] tracking-tight">
                  {title}{" "}
                  <span className="font-normal text-white/75 tabular-nums">({movie.year})</span>
                </h2>
                {tagline && (
                  <p className="mt-1 text-xs sm:text-[13px] italic text-white/90 leading-snug line-clamp-2">
                    {tagline}
                  </p>
                )}
              </div>
              <ScoreRing percent={movie.scorePercent} size={46} label={copy.tmdbScore} />
            </div>

            {/* Crisp white genre badges */}
            <div className="flex flex-wrap items-center gap-1.5" style={{ textShadow: "none" }}>
              {genres.slice(0, 3).map((g) => (
                <span
                  key={g}
                  className="px-2.5 sm:px-3 py-0.5 rounded-full text-[11px] font-semibold bg-white text-zinc-950 shadow-sm"
                >
                  {g}
                </span>
              ))}
              {movie.runtime > 0 && (
                <span className="px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-mono text-white/90 bg-black/40 border border-white/25 backdrop-blur-xs">
                  #{movie.rank} · {movie.runtime} {copy.minutesUnit}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-3 sm:space-y-4">
            {/* Clean synopsis */}
            <p className="text-[13px] sm:text-[14px] leading-snug sm:leading-relaxed text-white/95 line-clamp-3 sm:line-clamp-4">
              {overview}
            </p>

            {/* Translucent outlined action buttons */}
            <div className="flex items-center justify-between gap-2 flex-wrap" style={{ textShadow: "none" }}>
              <div className="flex items-center gap-2">
                <a
                  href={`https://www.themoviedb.org/movie/${movie.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold bg-black/45 hover:bg-white/20 border border-white/35 backdrop-blur-sm transition"
                >
                  TMDB <ExternalLink className="w-2.5 h-2.5 opacity-80" />
                </a>
                {movie.imdbId && (
                  <a
                    href={`https://www.imdb.com/title/${movie.imdbId}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold bg-black/45 hover:bg-white/20 border border-white/35 backdrop-blur-sm transition"
                  >
                    IMDb <ExternalLink className="w-2.5 h-2.5 opacity-80" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onToggleWatchlist(movie.id)}
                  title={isInWatchlist ? copy.inWatchlist : copy.addToWatchlist}
                  aria-label={isInWatchlist ? copy.inWatchlist : copy.addToWatchlist}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold border backdrop-blur-sm transition cursor-pointer ${
                    isInWatchlist
                      ? "bg-white text-zinc-950 border-white"
                      : "bg-black/45 hover:bg-white/20 text-white border-white/35"
                  }`}
                >
                  {isInWatchlist ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <Bookmark className="w-3 h-3 hidden sm:inline" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleFavorite(movie.id)}
                  title={copy.favorite}
                  aria-label={copy.favorite}
                  className={`p-1.5 rounded-lg border backdrop-blur-sm transition cursor-pointer ${
                    isFavorite
                      ? "bg-rose-500/90 border-rose-400 text-white"
                      : "bg-black/45 hover:bg-white/20 border-white/35 text-white"
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? "fill-white" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 px-6 py-1.5 rounded-lg text-xs font-semibold bg-black/45 hover:bg-white/20 border border-white/35 backdrop-blur-sm transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 sm:hidden" />
                  <span>{copy.close}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
