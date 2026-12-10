export type Language = "tr" | "en";
export type ThemeMode = "dark" | "bright";

export interface MovieItem {
  id: number;
  rank: number;
  slot: number;
  gx: number;
  gy: number;
  imdbId: string;
  year: number;
  runtime: number;
  score: number;
  scorePercent: number;
  voteCount: number;
  posterPath: string;
  backdropPath: string;
  titleEn: string;
  titleTr: string;
  taglineEn: string;
  taglineTr: string;
  overviewEn: string;
  overviewTr: string;
  genreIds: number[];
  genresEn: string[];
  genresTr: string[];
  accentColor?: string;
}

export interface GenreItem {
  id: number;
  nameEn: string;
  nameTr: string;
}

export interface CatalogMeta {
  version: number;
  mode: "tmdb" | "demo";
  total: number;
  gridCols: number;
  gridRows: number;
  atlasCols: number;
  atlasRows: number;
  tileWidth: number;
  tileHeight: number;
  slotsPerAtlas: number;
}

export interface CatalogPayload {
  meta: CatalogMeta;
  movies: MovieItem[];
}

export interface CameraState {
  camX: number;
  camY: number;
  focusX: number;
  focusY: number;
  zoom: number;
  bulge: number;
  lensRadius: number;
  viewSpanX: number;
  aspectFixX: number;
}
