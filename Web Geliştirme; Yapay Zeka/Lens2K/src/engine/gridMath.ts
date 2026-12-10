import type { CameraState, Language, MovieItem } from "../types/movie";

export const GRID_COLS = 80;
export const GRID_ROWS = 25;

// Browse mode (`zoom = 1.0`): all 2,000 films fit widescreen; portrait phones scale X for crisp 2:3 tiles
export const BROWSE_ZOOM = 1.0;
export const BROWSE_BULGE = 6.8;
export const BROWSE_RADIUS = 0.205;

// Detail zoom mode
export const DETAIL_ZOOM = 5.4;
export const DETAIL_ZOOM_MOBILE = 2.85;
export const DETAIL_BULGE = 2.55;
export const DETAIL_RADIUS = 0.40;

export function positiveMod(value: number, period: number): number {
  return ((value % period) + period) % period;
}

/**
 * Horizontal grid span visible across viewport width:
 * - Landscape (`aspect >= 1.6`): `1.0` (all 80 columns fit simultaneously).
 * - Portrait mobile (`390x844`): shrinks smoothly (`~0.29`) so posters maintain `2:3` proportions
 *   instead of squishing into vertical slivers, with horizontal touch-pan across the 80 columns.
 */
export function computeViewSpanX(width: number, height: number): number {
  const aspect = Math.max(width, 1) / Math.max(height, 1);
  if (aspect >= 1.35) return 1.0;
  return Math.max(0.18, Math.min(1.0, aspect * 0.46875));
}

export function computeFocalAspectFixX(width: number, height: number, spanX: number): number {
  const aspect = Math.max(width, 1) / Math.max(height, 1);
  const raw = (aspect * 0.3125) / Math.max(spanX * 0.6667, 0.01);
  return Math.max(0.72, Math.min(1.0, raw));
}

/** Wrap arbitrary continuous grid coordinates into `[0..GRID_COLS-1, 0..GRID_ROWS-1]`. */
export function wrappedCellFromGrid(
  gx: number,
  gy: number,
  cols: number = GRID_COLS,
  rows: number = GRID_ROWS,
): { col: number; row: number; slot: number } {
  const col = positiveMod(Math.floor(gx), cols);
  const row = positiveMod(Math.floor(gy), rows);
  return { col, row, slot: row * cols + col };
}

/** Normalized `(0..1, 0..1)` grid center coordinate for cell `(gx, gy)`. */
export function cellToNormalizedUv(gx: number, gy: number): { x: number; y: number } {
  return {
    x: (gx + 0.5) / GRID_COLS,
    y: (gy + 0.5) / GRID_ROWS,
  };
}

/**
 * Exact screen-pixel -> continuous world grid transform matching `lens.frag.glsl`.
 */
export function screenToGrid(
  screenX: number,
  screenY: number,
  width: number,
  height: number,
  camera: CameraState,
): { gx: number; gy: number } {
  const safeH = Math.max(height, 1);
  const safeW = Math.max(width, 1);
  const uvX = screenX / safeW;
  const uvY = screenY / safeH;
  const aspect = safeW / safeH;
  const spanX = camera.viewSpanX || computeViewSpanX(safeW, safeH);

  const viewX = camera.camX + ((uvX - 0.5) * spanX) / camera.zoom;
  const viewY = camera.camY + (uvY - 0.5) / camera.zoom;

  const dx = viewX - camera.focusX;
  const dy = viewY - camera.focusY;
  const pxDx = (dx / spanX) * aspect * camera.zoom;
  const pxDy = dy * camera.zoom;

  const r2 = pxDx * pxDx + pxDy * pxDy;
  const rad2 = Math.max(camera.lensRadius * camera.lensRadius, 0.0001);
  const gauss = Math.exp(-r2 / rad2);
  const scale = 1.0 + camera.bulge * gauss;
  const bulgeWeight = Math.min(camera.bulge / BROWSE_BULGE, 1.0);
  const targetFix = camera.aspectFixX || computeFocalAspectFixX(safeW, safeH, spanX);
  const aspectFixX = 1.0 - (1.0 - targetFix) * gauss * bulgeWeight;

  const gridUvX = camera.focusX + (dx * aspectFixX) / scale;
  const gridUvY = camera.focusY + dy / scale;

  return {
    gx: gridUvX * GRID_COLS,
    gy: gridUvY * GRID_ROWS,
  };
}

/** Resolve which movie sits under `(screenX, screenY)` on the warped 80x25 lens. */
export function hitTestMovie(
  screenX: number,
  screenY: number,
  width: number,
  height: number,
  camera: CameraState,
  movies: MovieItem[],
): MovieItem | null {
  if (movies.length === 0) return null;
  const { gx, gy } = screenToGrid(screenX, screenY, width, height, camera);
  const { slot } = wrappedCellFromGrid(gx, gy);
  return movies[slot] ?? null;
}

/** Resolve the movie directly under the lens focal point `(camera.focusX, camera.focusY)`. */
export function focusedMovieFromCamera(
  camera: CameraState,
  movies: MovieItem[],
): MovieItem | null {
  if (movies.length === 0) return null;
  const { slot } = wrappedCellFromGrid(
    camera.focusX * GRID_COLS,
    camera.focusY * GRID_ROWS,
  );
  return movies[slot] ?? null;
}

/** Localize movie fields seamlessly according to active `TR` / `EN` language switch. */
export function localizedMovieText(movie: MovieItem, lang: Language) {
  return {
    title: lang === "tr" ? movie.titleTr || movie.titleEn : movie.titleEn || movie.titleTr,
    tagline: lang === "tr" ? movie.taglineTr || movie.taglineEn : movie.taglineEn || movie.taglineTr,
    overview: lang === "tr" ? movie.overviewTr || movie.overviewEn : movie.overviewEn || movie.overviewTr,
    genres: lang === "tr" ? (movie.genresTr.length ? movie.genresTr : movie.genresEn) : movie.genresEn,
  };
}

/** Filter curated catalog strictly across the 2,000 movies by query & optional genre ID. */
export function searchCuratedCatalog(
  movies: MovieItem[],
  query: string,
  genreId: number | null,
  limit: number = 40,
): MovieItem[] {
  const q = query.trim().toLocaleLowerCase("tr");
  const matches: MovieItem[] = [];

  for (const movie of movies) {
    if (genreId !== null && !movie.genreIds.includes(genreId)) {
      continue;
    }
    if (q.length > 0) {
      const hay = `${movie.titleEn} ${movie.titleTr} ${movie.year}`.toLocaleLowerCase("tr");
      if (!hay.includes(q)) continue;
    }
    matches.push(movie);
  }

  matches.sort((a, b) => a.rank - b.rank);
  return matches.slice(0, limit);
}
