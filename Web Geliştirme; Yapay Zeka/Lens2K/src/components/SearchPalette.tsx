import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";
import { localizedMovieText, searchCuratedCatalog } from "../engine/gridMath";
import { UI_COPY } from "../i18n/uiText";
import type { GenreItem, Language, MovieItem } from "../types/movie";

interface SearchPaletteProps {
  open: boolean;
  lang: Language;
  movies: MovieItem[];
  genres: GenreItem[];
  onSelectMovie: (movie: MovieItem) => void;
  onClose: () => void;
}

export function SearchPalette({
  open,
  lang,
  movies,
  genres,
  onSelectMovie,
  onClose,
}: SearchPaletteProps) {
  const [query, setQuery] = useState("");
  const [genreId, setGenreId] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const results = useMemo(
    () => searchCuratedCatalog(movies, query, genreId, 48),
    [movies, query, genreId],
  );

  if (!open) return null;
  const copy = UI_COPY[lang];

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center pt-3 sm:pt-[8vh] px-3 sm:px-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={copy.ariaSearch}
        className="w-full max-w-2xl rounded-2xl bg-zinc-950/95 border border-white/15 shadow-2xl overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/10">
          <Search className="w-4 h-4 text-white/60 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className="w-full bg-transparent text-sm outline-none placeholder:text-white/40"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs text-white/55 hover:text-white px-1.5 py-0.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Genre filter strip */}
        <div className="px-4 py-2.5 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setGenreId(null)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 transition cursor-pointer ${
              genreId === null ? "bg-white text-black" : "bg-white/10 text-white/75 hover:bg-white/20"
            }`}
          >
            {copy.allGenres}
          </button>
          {genres.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGenreId(genreId === g.id ? null : g.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 transition cursor-pointer ${
                genreId === g.id ? "bg-white text-black" : "bg-white/10 text-white/75 hover:bg-white/20"
              }`}
            >
              {lang === "tr" ? g.nameTr : g.nameEn}
            </button>
          ))}
        </div>

        {/* Results */}
        <div className="max-h-[54vh] overflow-y-auto divide-y divide-white/5">
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-white/55">{copy.noMatches}</div>
          ) : (
            results.map((m) => {
              const loc = localizedMovieText(m, lang);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onSelectMovie(m);
                    onClose();
                  }}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/10 transition cursor-pointer group"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-white/45 tabular-nums w-9 shrink-0">
                        #{m.rank}
                      </span>
                      <span className="font-semibold text-sm truncate">{loc.title}</span>
                      <span className="text-xs text-white/50 tabular-nums shrink-0">({m.year})</span>
                    </div>
                    <div className="pl-11 text-[11px] text-white/50 truncate">
                      {loc.genres.join(" · ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs text-white/80 tabular-nums">
                      {m.scorePercent}%
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-white/40 group-hover:text-white transition" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-white/10 text-[11px] font-mono text-white/45 flex items-center justify-between">
          <span>{copy.searchCountHint(results.length, movies.length)}</span>
          <span>Esc</span>
        </div>
      </div>
    </div>
  );
}
