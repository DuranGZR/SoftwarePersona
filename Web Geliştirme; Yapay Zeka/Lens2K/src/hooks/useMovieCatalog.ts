import { useEffect, useState } from "react";
import type { CatalogMeta, CatalogPayload, GenreItem, MovieItem } from "../types/movie";

interface CatalogState {
  ready: boolean;
  progress: number;
  error: string | null;
  meta: CatalogMeta | null;
  movies: MovieItem[];
  genres: GenreItem[];
  atlases: HTMLImageElement[];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load texture: ${src}`));
    img.src = src;
  });
}

export function useMovieCatalog(): CatalogState {
  const [state, setState] = useState<CatalogState>({
    ready: false,
    progress: 10,
    error: null,
    meta: null,
    movies: [],
    genres: [],
    atlases: [],
  });

  useEffect(() => {
    let cancelled = false;

    async function loadAll() {
      try {
        const [catalogRes, genresRes] = await Promise.all([
          fetch("/data/movies_2000.json"),
          fetch("/data/genres.json"),
        ]);
        if (!catalogRes.ok) throw new Error(`Catalog HTTP ${catalogRes.status}`);
        const payload = (await catalogRes.json()) as CatalogPayload;
        const genres = genresRes.ok ? ((await genresRes.json()) as GenreItem[]) : [];

        if (cancelled) return;
        setState((prev) => ({ ...prev, progress: 40 }));

        const atlasPaths = ["/atlases/atlas_0.webp", "/atlases/atlas_1.webp", "/atlases/atlas_2.webp"];
        let loadedCount = 0;
        const atlases = await Promise.all(
          atlasPaths.map(async (p) => {
            const img = await loadImage(p);
            loadedCount += 1;
            if (!cancelled) {
              setState((prev) => ({ ...prev, progress: 40 + loadedCount * 20 }));
            }
            return img;
          }),
        );

        if (cancelled) return;
        setState({
          ready: true,
          progress: 100,
          error: null,
          meta: payload.meta,
          movies: payload.movies,
          genres,
          atlases,
        });
      } catch (err) {
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          error: err instanceof Error ? err.message : "Failed to load film catalog",
        }));
      }
    }

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
