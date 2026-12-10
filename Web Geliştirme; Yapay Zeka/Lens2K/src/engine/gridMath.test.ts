import { describe, expect, it } from "vitest";
import type { CameraState, MovieItem } from "../types/movie";
import {
  BROWSE_BULGE,
  BROWSE_RADIUS,
  BROWSE_ZOOM,
  GRID_COLS,
  GRID_ROWS,
  cellToNormalizedUv,
  computeFocalAspectFixX,
  computeViewSpanX,
  focusedMovieFromCamera,
  hitTestMovie,
  localizedMovieText,
  screenToGrid,
  searchCuratedCatalog,
  wrappedCellFromGrid,
} from "./gridMath";

function makeMovie(slot: number, overrides: Partial<MovieItem> = {}): MovieItem {
  const gx = slot % GRID_COLS;
  const gy = Math.floor(slot / GRID_COLS);
  return {
    id: slot + 1,
    rank: slot + 1,
    slot,
    gx,
    gy,
    imdbId: "tt0110413",
    year: 1994,
    runtime: 110,
    score: 8.3,
    scorePercent: 83,
    voteCount: 24000,
    posterPath: "/abc.jpg",
    backdropPath: "/xyz.jpg",
    titleEn: `Movie ${slot}`,
    titleTr: `Film ${slot}`,
    taglineEn: "Tag EN",
    taglineTr: "Slogan TR",
    overviewEn: "Overview EN",
    overviewTr: "Özet TR",
    genreIds: [18],
    genresEn: ["Drama"],
    genresTr: ["Dram"],
    ...overrides,
  };
}

describe("gridMath (responsive 80x25 cursor & touch lens)", () => {
  it("wraps boundary coordinates across 80x25 torus cleanly", () => {
    expect(wrappedCellFromGrid(-0.2, -0.5)).toEqual({
      col: 79,
      row: 24,
      slot: 24 * 80 + 79,
    });
    expect(wrappedCellFromGrid(80.1, 25.2)).toEqual({ col: 0, row: 0, slot: 0 });
  });

  it("maps cursor position directly under lens focus to exact grid cell", () => {
    const cam: CameraState = {
      camX: 0.5,
      camY: 0.5,
      focusX: 0.25,
      focusY: 0.4,
      zoom: BROWSE_ZOOM,
      bulge: BROWSE_BULGE,
      lensRadius: BROWSE_RADIUS,
      viewSpanX: 1.0,
      aspectFixX: 0.75,
    };
    const pt = screenToGrid(400, 360, 1600, 900, cam);
    expect(pt.gx).toBeCloseTo(0.25 * GRID_COLS, 6);
    expect(pt.gy).toBeCloseTo(0.4 * GRID_ROWS, 6);
  });

  it("computes portrait viewSpanX cleanly and hit-tests mobile viewport accurately", () => {
    expect(computeViewSpanX(1440, 900)).toBe(1.0);
    const mobileSpan = computeViewSpanX(390, 844);
    expect(mobileSpan).toBeGreaterThan(0.18);
    expect(mobileSpan).toBeLessThan(0.25);
    const mobileFix = computeFocalAspectFixX(390, 844, mobileSpan);
    expect(mobileFix).toBeCloseTo(1.0, 2);

    const movies = Array.from({ length: 2000 }, (_, i) => makeMovie(i));
    const cam: CameraState = {
      camX: 0.5,
      camY: 0.5,
      focusX: 0.5,
      focusY: 0.5,
      zoom: BROWSE_ZOOM,
      bulge: BROWSE_BULGE,
      lensRadius: BROWSE_RADIUS,
      viewSpanX: mobileSpan,
      aspectFixX: mobileFix,
    };
    const centerHit = hitTestMovie(195, 422, 390, 844, cam, movies);
    expect(centerHit?.gx).toBe(40);
    expect(centerHit?.gy).toBe(12);
  });

  it("keeps full 80x25 edges visible without folding while moving lens cursor", () => {
    const cam: CameraState = {
      camX: 0.5,
      camY: 0.5,
      focusX: 0.35,
      focusY: 0.5,
      zoom: BROWSE_ZOOM,
      bulge: BROWSE_BULGE,
      lensRadius: BROWSE_RADIUS,
      viewSpanX: 1.0,
      aspectFixX: 0.75,
    };
    let prevGx = -1;
    for (let px = 0; px <= 1600; px += 50) {
      const pt = screenToGrid(px, 450, 1600, 900, cam);
      expect(pt.gx).toBeGreaterThan(prevGx);
      prevGx = pt.gx;
    }
    const rightCorner = screenToGrid(1600, 900, 1600, 900, cam);
    expect(rightCorner.gx).toBeGreaterThan(GRID_COLS - 3);
    expect(rightCorner.gy).toBeGreaterThan(GRID_ROWS - 2);
  });

  it("hit-tests and resolves focused movie under arbitrary cursor coordinates", () => {
    const movies = Array.from({ length: 2000 }, (_, i) => makeMovie(i));
    const targetUv = cellToNormalizedUv(12, 6);
    const cam: CameraState = {
      camX: 0.5,
      camY: 0.5,
      focusX: targetUv.x,
      focusY: targetUv.y,
      zoom: BROWSE_ZOOM,
      bulge: BROWSE_BULGE,
      lensRadius: BROWSE_RADIUS,
      viewSpanX: 1.0,
      aspectFixX: 0.75,
    };
    const focused = focusedMovieFromCamera(cam, movies);
    expect(focused?.gx).toBe(12);
    expect(focused?.gy).toBe(6);

    const hit = hitTestMovie(targetUv.x * 1600, targetUv.y * 900, 1600, 900, cam, movies);
    expect(hit?.slot).toBe(focused?.slot);
  });

  it("filters curated catalog by bilingual title, year, and genre sorted by rank", () => {
    const m1 = makeMovie(0, { rank: 5, titleEn: "Léon: The Professional", titleTr: "Sevginin Gücü", genreIds: [80, 18] });
    const m2 = makeMovie(1, { rank: 2, titleEn: "Interstellar", titleTr: "Yıldızlararası", genreIds: [878] });
    const m3 = makeMovie(2, { rank: 1, titleEn: "Bird Box", titleTr: "Bird Box", genreIds: [27, 18] });

    expect(searchCuratedCatalog([m1, m2, m3], "gücü", null).map((m) => m.slot)).toEqual([0]);
    expect(searchCuratedCatalog([m1, m2, m3], "", 18).map((m) => m.rank)).toEqual([1, 5]);
    expect(localizedMovieText(m1, "tr").title).toBe("Sevginin Gücü");
    expect(localizedMovieText(m1, "en").title).toBe("Léon: The Professional");
  });
});
