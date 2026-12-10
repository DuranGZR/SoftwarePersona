import { ArrowUpRight, Heart, Trash2, X } from "lucide-react";
import { localizedMovieText } from "../engine/gridMath";
import { UI_COPY } from "../i18n/uiText";
import type { Language, MovieItem } from "../types/movie";

interface WatchlistDrawerProps {
  open: boolean;
  lang: Language;
  movies: MovieItem[];
  watchlistIds: number[];
  favoriteIds: number[];
  onSelectMovie: (movie: MovieItem) => void;
  onRemoveWatchlist: (id: number) => void;
  onClose: () => void;
}

export function WatchlistDrawer({
  open,
  lang,
  movies,
  watchlistIds,
  favoriteIds,
  onSelectMovie,
  onRemoveWatchlist,
  onClose,
}: WatchlistDrawerProps) {
  if (!open) return null;

  const copy = UI_COPY[lang];
  const savedSet = new Set([...watchlistIds, ...favoriteIds]);
  const savedMovies = movies.filter((m) => savedSet.has(m.id));

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-xs" onClick={onClose}>
      <aside
        role="dialog"
        aria-label={copy.watchlistTitle}
        className="w-full max-w-md h-full bg-zinc-950/95 border-l border-white/15 text-white flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-base font-bold tracking-tight">
            {copy.watchlistTitle}{" "}
            <span className="font-mono text-xs text-white/50 tabular-nums">({savedMovies.length})</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.close}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white/75 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/5 p-2">
          {savedMovies.length === 0 ? (
            <p className="p-6 text-sm text-white/60 leading-relaxed">{copy.watchlistEmpty}</p>
          ) : (
            savedMovies.map((m) => {
              const loc = localizedMovieText(m, lang);
              const isFav = favoriteIds.includes(m.id);
              return (
                <div
                  key={m.id}
                  className="p-3 rounded-xl hover:bg-white/5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectMovie(m);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <div className="flex items-center gap-1.5">
                      {isFav && <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400 shrink-0" />}
                      <span className="font-semibold text-sm truncate group-hover:underline">
                        {loc.title}
                      </span>
                      <span className="text-xs text-white/45 tabular-nums shrink-0">({m.year})</span>
                    </div>
                    <div className="text-[11px] font-mono text-white/50 mt-0.5">
                      #{m.rank} · {m.scorePercent}% · {loc.genres.slice(0, 2).join(" / ")}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMovie(m);
                        onClose();
                      }}
                      title={copy.jumpToFilm}
                      className="p-1.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white cursor-pointer"
                    >
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveWatchlist(m.id)}
                      title={copy.removeFilm}
                      className="p-1.5 rounded-lg hover:bg-white/10 text-white/50 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
