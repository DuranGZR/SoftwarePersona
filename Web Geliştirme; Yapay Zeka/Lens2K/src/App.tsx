import { useCallback, useEffect, useMemo, useState } from "react";
import { CenterFocusHud } from "./components/CenterFocusHud";
import { InfoDrawer } from "./components/InfoDrawer";
import { MovieCanvas } from "./components/MovieCanvas";
import { MovieDetailCard } from "./components/MovieDetailCard";
import { SearchPalette } from "./components/SearchPalette";
import { TopRightBar } from "./components/TopRightBar";
import { WatchlistDrawer } from "./components/WatchlistDrawer";
import { GRID_COLS, GRID_ROWS, positiveMod } from "./engine/gridMath";
import { useKeyboardNav } from "./hooks/useKeyboardNav";
import { useLocalStorage } from "./hooks/useLocalStorage";
import { useMovieCatalog } from "./hooks/useMovieCatalog";
import { UI_COPY } from "./i18n/uiText";
import type { Language, MovieItem, ThemeMode } from "./types/movie";

export function App() {
  const { ready, progress, error, meta, movies, genres, atlases } = useMovieCatalog();

  const [lang, setLang] = useLocalStorage<Language>("lens2k:lang", "tr");
  const [theme, setTheme] = useLocalStorage<ThemeMode>("lens2k:theme", "dark");
  const [watchlistIds, setWatchlistIds] = useLocalStorage<number[]>("lens2k:watchlist", []);
  const [favoriteIds, setFavoriteIds] = useLocalStorage<number[]>("lens2k:favorites", []);

  const [centerMovie, setCenterMovie] = useState<MovieItem | null>(null);
  const [selectedMovie, setSelectedMovie] = useState<MovieItem | null>(null);
  const [targetFocusCell, setTargetFocusCell] = useState<{ gx: number; gy: number } | null>(null);
  const [lensActive, setLensActive] = useState(false);
  const [lensFocusUv, setLensFocusUv] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

  const [searchOpen, setSearchOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const copy = UI_COPY[lang];
  const savedSet = useMemo(() => new Set([...watchlistIds, ...favoriteIds]), [watchlistIds, favoriteIds]);

  useEffect(() => {
    document.documentElement.className = theme;
    document.documentElement.lang = lang;
    document.title = lang === "tr" ? "Lens2K — En İyi 2.000 Film" : "Lens2K — Top 2,000 Curated Films";
  }, [theme, lang]);

  const flyToMovie = useCallback((movie: MovieItem, openCard: boolean = true) => {
    setTargetFocusCell({ gx: movie.gx, gy: movie.gy });
    setCenterMovie(movie);
    if (openCard) {
      setSelectedMovie(movie);
    }
  }, []);

  const handleSelectMovie = useCallback((movie: MovieItem) => flyToMovie(movie, true), [flyToMovie]);
  const handleCloseDetail = useCallback(() => setSelectedMovie(null), []);

  const stepByGrid = useCallback(
    (dx: number, dy: number) => {
      const base = selectedMovie ?? centerMovie ?? movies[0];
      if (!base) return;
      const nx = positiveMod(base.gx + dx, GRID_COLS);
      const ny = positiveMod(base.gy + dy, GRID_ROWS);
      const nextSlot = ny * GRID_COLS + nx;
      const nextMovie = movies[nextSlot];
      if (!nextMovie) return;
      setTargetFocusCell({ gx: nextMovie.gx, gy: nextMovie.gy });
      setCenterMovie(nextMovie);
      if (selectedMovie) {
        setSelectedMovie(nextMovie);
      }
    },
    [selectedMovie, centerMovie, movies],
  );

  useKeyboardNav({
    isOverlayOpen: searchOpen || watchlistOpen || infoOpen,
    hasSelectedMovie: selectedMovie !== null,
    onToggleSearch: () => setSearchOpen((prev) => !prev),
    onStep: stepByGrid,
    onSelectCenter: () => {
      if (centerMovie) setSelectedMovie(centerMovie);
    },
    onEscape: () => {
      if (searchOpen) setSearchOpen(false);
      else if (watchlistOpen) setWatchlistOpen(false);
      else if (infoOpen) setInfoOpen(false);
      else if (selectedMovie) setSelectedMovie(null);
    },
  });

  const toggleIdInList = useCallback((list: number[], id: number) => {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }, []);

  const handleToggleWatchlist = useCallback(
    (id: number) => setWatchlistIds((prev) => toggleIdInList(prev, id)),
    [setWatchlistIds, toggleIdInList],
  );

  const handleToggleFavorite = useCallback(
    (id: number) => setFavoriteIds((prev) => toggleIdInList(prev, id)),
    [setFavoriteIds, toggleIdInList],
  );

  const handleRemoveSaved = useCallback(
    (id: number) => {
      setWatchlistIds((prev) => prev.filter((x) => x !== id));
      setFavoriteIds((prev) => prev.filter((x) => x !== id));
    },
    [setWatchlistIds, setFavoriteIds],
  );

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden select-none ${
        theme === "dark" ? "bg-black text-white" : "bg-[#eae8e2] text-zinc-950"
      }`}
    >
      {/* Loading overlay fades smoothly once 3x WebP atlases & JSON are ready */}
      {!ready && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black text-white px-6 text-center">
          <h1 className="text-4xl sm:text-5xl font-black italic tracking-tight">
            {copy.appTitle}
          </h1>
          <p className="mt-2 text-sm text-white/65">{error ?? copy.loading}</p>
          {!error && (
            <div className="mt-5 w-48 h-1 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {ready && (
        <>
          <MovieCanvas
            atlases={atlases}
            movies={movies}
            targetFocusCell={targetFocusCell}
            selectedMovie={selectedMovie}
            theme={theme}
            onCenterMovieChange={setCenterMovie}
            onLensActiveChange={(active, uv) => {
              setLensActive(active);
              setLensFocusUv(uv);
            }}
            onSelectMovie={handleSelectMovie}
            onCloseDetail={handleCloseDetail}
          />

          <TopRightBar
            lang={lang}
            theme={theme}
            watchlistCount={savedSet.size}
            onToggleLang={() => setLang((prev) => (prev === "tr" ? "en" : "tr"))}
            onToggleTheme={() => setTheme((prev) => (prev === "dark" ? "bright" : "dark"))}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenWatchlist={() => setWatchlistOpen(true)}
            onOpenInfo={() => setInfoOpen(true)}
          />

          <CenterFocusHud
            movie={centerMovie}
            visible={lensActive && selectedMovie === null && !searchOpen}
            focusUv={lensFocusUv}
            lang={lang}
            theme={theme}
          />

          <MovieDetailCard
            movie={selectedMovie}
            lang={lang}
            isInWatchlist={selectedMovie ? watchlistIds.includes(selectedMovie.id) : false}
            isFavorite={selectedMovie ? favoriteIds.includes(selectedMovie.id) : false}
            onToggleWatchlist={handleToggleWatchlist}
            onToggleFavorite={handleToggleFavorite}
            onClose={() => setSelectedMovie(null)}
          />

          {/* Subtle bottom-center micro hint / tap-to-inspect pill on touch screens */}
          {selectedMovie === null && (
            <div className="fixed inset-x-0 bottom-4 z-20 flex justify-center px-3 pointer-events-none">
              <div
                className={`pointer-events-auto flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-mono backdrop-blur-md border ${
                  theme === "dark"
                    ? "bg-black/60 border-white/15 text-white/80"
                    : "bg-white/85 border-black/15 text-zinc-800"
                }`}
              >
                <span className="sm:hidden truncate max-w-[230px]">
                  {centerMovie
                    ? `${lang === "tr" ? centerMovie.titleTr : centerMovie.titleEn} (${centerMovie.year})`
                    : copy.subtitle}
                </span>
                <span className="hidden sm:inline">
                  {copy.subtitle} · {copy.hintBrowse}
                </span>
                <button
                  type="button"
                  onClick={() => (centerMovie ? flyToMovie(centerMovie, true) : setSearchOpen(true))}
                  className="sm:hidden px-2 py-0.5 rounded-full bg-white text-black font-sans font-semibold text-[11px] shrink-0"
                >
                  {lang === "tr" ? "Aç" : "Open"}
                </button>
              </div>
            </div>
          )}

          <SearchPalette
            open={searchOpen}
            lang={lang}
            movies={movies}
            genres={genres}
            onSelectMovie={(m) => flyToMovie(m, true)}
            onClose={() => setSearchOpen(false)}
          />

          <WatchlistDrawer
            open={watchlistOpen}
            lang={lang}
            movies={movies}
            watchlistIds={watchlistIds}
            favoriteIds={favoriteIds}
            onSelectMovie={(m) => flyToMovie(m, true)}
            onRemoveWatchlist={handleRemoveSaved}
            onClose={() => setWatchlistOpen(false)}
          />

          <InfoDrawer
            open={infoOpen}
            lang={lang}
            catalogMode={meta?.mode ?? "demo"}
            onClose={() => setInfoOpen(false)}
          />
        </>
      )}
    </div>
  );
}

export default App;
