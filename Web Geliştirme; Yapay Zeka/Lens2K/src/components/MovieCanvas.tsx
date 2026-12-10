import { useEffect, useRef } from "react";
import { Canvas2DFallback } from "../engine/Canvas2DFallback";
import { WebGL2LensRenderer } from "../engine/WebGL2LensRenderer";
import {
  BROWSE_BULGE,
  BROWSE_RADIUS,
  BROWSE_ZOOM,
  DETAIL_BULGE,
  DETAIL_RADIUS,
  DETAIL_ZOOM,
  DETAIL_ZOOM_MOBILE,
  cellToNormalizedUv,
  computeFocalAspectFixX,
  computeViewSpanX,
  focusedMovieFromCamera,
  hitTestMovie,
} from "../engine/gridMath";
import type { CameraState, MovieItem, ThemeMode } from "../types/movie";

interface MovieCanvasProps {
  atlases: HTMLImageElement[];
  movies: MovieItem[];
  targetFocusCell: { gx: number; gy: number } | null;
  selectedMovie: MovieItem | null;
  theme: ThemeMode;
  onCenterMovieChange: (movie: MovieItem) => void;
  onLensActiveChange: (active: boolean, focusUv: { x: number; y: number }) => void;
  onSelectMovie: (movie: MovieItem) => void;
  onCloseDetail: () => void;
}

type Renderer = WebGL2LensRenderer | Canvas2DFallback;

export function MovieCanvas({
  atlases,
  movies,
  targetFocusCell,
  selectedMovie,
  theme,
  onCenterMovieChange,
  onLensActiveChange,
  onSelectMovie,
  onCloseDetail,
}: MovieCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);

  const initW = typeof window !== "undefined" ? window.innerWidth : 1440;
  const initH = typeof window !== "undefined" ? window.innerHeight : 900;
  const initialSpanX = computeViewSpanX(initW, initH);
  const initialFixX = computeFocalAspectFixX(initW, initH, initialSpanX);

  const cameraRef = useRef<CameraState>({
    camX: 0.5,
    camY: 0.5,
    focusX: 0.5,
    focusY: 0.5,
    zoom: 1.24,
    bulge: 0.0,
    lensRadius: BROWSE_RADIUS,
    viewSpanX: initialSpanX,
    aspectFixX: initialFixX,
  });
  const targetRef = useRef<CameraState>({
    camX: 0.5,
    camY: 0.5,
    focusX: 0.5,
    focusY: 0.5,
    zoom: BROWSE_ZOOM,
    bulge: 0.0,
    lensRadius: BROWSE_RADIUS,
    viewSpanX: initialSpanX,
    aspectFixX: initialFixX,
  });

  const focusBlendRef = useRef(0);
  const detailDimRef = useRef(0);
  const lastSlotRef = useRef<number>(-1);
  const loadedPosterIdRef = useRef<number>(-1);
  const pointerActiveRef = useRef(false);

  const selectedRef = useRef(selectedMovie);
  selectedRef.current = selectedMovie;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const moviesRef = useRef(movies);
  moviesRef.current = movies;
  const onCenterChangeRef = useRef(onCenterMovieChange);
  onCenterChangeRef.current = onCenterMovieChange;
  const onLensActiveRef = useRef(onLensActiveChange);
  onLensActiveRef.current = onLensActiveChange;

  useEffect(() => {
    if (!targetFocusCell) return;
    const uv = cellToNormalizedUv(targetFocusCell.gx, targetFocusCell.gy);
    pointerActiveRef.current = true;
    targetRef.current.focusX = uv.x;
    targetRef.current.focusY = uv.y;
    const w = canvasRef.current?.clientWidth || window.innerWidth;
    const h = canvasRef.current?.clientHeight || window.innerHeight;
    const spanX = computeViewSpanX(w, h);
    if (spanX < 0.99 && !selectedRef.current) {
      targetRef.current.camX = Math.max(spanX * 0.5, Math.min(1 - spanX * 0.5, uv.x));
    }
    if (!selectedRef.current) {
      targetRef.current.bulge = BROWSE_BULGE;
      onLensActiveRef.current(true, uv);
    }
  }, [targetFocusCell]);

  useEffect(() => {
    const w = canvasRef.current?.clientWidth || window.innerWidth;
    const h = canvasRef.current?.clientHeight || window.innerHeight;
    const isPortraitMobile = w < 640 || w / Math.max(h, 1) < 0.85;
    const spanX = computeViewSpanX(w, h);

    if (selectedMovie) {
      const uv = cellToNormalizedUv(selectedMovie.gx, selectedMovie.gy);
      const detailZoom = isPortraitMobile ? DETAIL_ZOOM_MOBILE : DETAIL_ZOOM;
      targetRef.current.camX = uv.x;
      targetRef.current.camY = isPortraitMobile ? uv.y - 0.19 / detailZoom : uv.y;
      targetRef.current.focusX = uv.x;
      targetRef.current.focusY = uv.y;
      targetRef.current.zoom = detailZoom;
      targetRef.current.bulge = DETAIL_BULGE;
      targetRef.current.lensRadius = DETAIL_RADIUS;
    } else {
      targetRef.current.camX =
        spanX < 0.99
          ? Math.max(spanX * 0.5, Math.min(1 - spanX * 0.5, targetRef.current.focusX))
          : 0.5;
      targetRef.current.camY = 0.5;
      targetRef.current.zoom = BROWSE_ZOOM;
      targetRef.current.bulge = pointerActiveRef.current ? BROWSE_BULGE : 0.0;
      targetRef.current.lensRadius = BROWSE_RADIUS;
    }
  }, [selectedMovie]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || atlases.length === 0) return;

    let renderer: Renderer;
    try {
      renderer = new WebGL2LensRenderer(canvas, atlases);
    } catch {
      renderer = new Canvas2DFallback(canvas, atlases);
    }
    rendererRef.current = renderer;

    let rafId = 0;

    const frame = () => {
      const cur = cameraRef.current;
      const tgt = targetRef.current;
      const camEase = 0.16;
      const lensEase = 0.24;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || window.innerWidth;
      const cssH = canvas.clientHeight || window.innerHeight;
      const spanX = computeViewSpanX(cssW, cssH);
      tgt.viewSpanX = spanX;
      tgt.aspectFixX = computeFocalAspectFixX(cssW, cssH, spanX);

      cur.camX += (tgt.camX - cur.camX) * camEase;
      cur.camY += (tgt.camY - cur.camY) * camEase;
      cur.focusX += (tgt.focusX - cur.focusX) * lensEase;
      cur.focusY += (tgt.focusY - cur.focusY) * lensEase;
      cur.zoom += (tgt.zoom - cur.zoom) * camEase;
      cur.bulge += (tgt.bulge - cur.bulge) * 0.18;
      cur.lensRadius += (tgt.lensRadius - cur.lensRadius) * camEase;
      cur.viewSpanX += (tgt.viewSpanX - cur.viewSpanX) * camEase;
      cur.aspectFixX += (tgt.aspectFixX - cur.aspectFixX) * camEase;

      const wantDim = selectedRef.current ? 1.0 : 0.0;
      detailDimRef.current += (wantDim - detailDimRef.current) * 0.14;
      focusBlendRef.current += (1.0 - focusBlendRef.current) * 0.16;

      const pxW = Math.max(1, Math.round(cssW * dpr));
      const pxH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      renderer.render(pxW, pxH, cur, themeRef.current, focusBlendRef.current, detailDimRef.current);

      const focusedMovie = focusedMovieFromCamera(cur, moviesRef.current);
      if (focusedMovie && focusedMovie.slot !== lastSlotRef.current) {
        lastSlotRef.current = focusedMovie.slot;
        onCenterChangeRef.current(focusedMovie);

        if (focusedMovie.id !== loadedPosterIdRef.current) {
          loadedPosterIdRef.current = focusedMovie.id;
          if (focusedMovie.posterPath) {
            focusBlendRef.current = 0;
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              if (loadedPosterIdRef.current === focusedMovie.id) {
                renderer.setFocusedTexture(img);
              }
            };
            img.onerror = () => {
              if (loadedPosterIdRef.current === focusedMovie.id) {
                renderer.setFocusedTexture(null);
              }
            };
            img.src = `https://image.tmdb.org/t/p/w500${focusedMovie.posterPath}`;
          } else {
            renderer.setFocusedTexture(null);
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [atlases]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let isPointerDown = false;
    let dragLastX = 0;
    let dragTotalDist = 0;
    let ignoreNextClick = false;

    const mapClientToGridUv = (clientX: number, clientY: number, rect: DOMRect) => {
      const spanX = computeViewSpanX(rect.width, rect.height);
      const uvX = (clientX - rect.left) / Math.max(rect.width, 1);
      const uvY = (clientY - rect.top) / Math.max(rect.height, 1);
      const gx = targetRef.current.camX + (uvX - 0.5) * spanX;
      const gy = targetRef.current.camY + (uvY - 0.5);
      return {
        nx: Math.max(0.005, Math.min(0.995, gx)),
        ny: Math.max(0.005, Math.min(0.995, gy)),
        screenUvX: Math.max(0.02, Math.min(0.98, uvX)),
        screenUvY: Math.max(0.02, Math.min(0.98, uvY)),
      };
    };

    const activateAtPointer = (clientX: number, clientY: number, pointerType: string) => {
      if (selectedRef.current) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const edgeMargin = pointerType === "touch" ? 0 : 2;
      const inside =
        clientX >= rect.left + edgeMargin &&
        clientX <= rect.right - edgeMargin &&
        clientY >= rect.top + edgeMargin &&
        clientY <= rect.bottom - edgeMargin;

      if (!inside) {
        deactivateLens();
        return;
      }

      const adjustedY = pointerType === "touch" ? Math.max(rect.top + 48, clientY - 36) : clientY;
      const { nx, ny, screenUvX, screenUvY } = mapClientToGridUv(clientX, adjustedY, rect);
      pointerActiveRef.current = true;
      targetRef.current.focusX = nx;
      targetRef.current.focusY = ny;
      targetRef.current.bulge = BROWSE_BULGE;
      onLensActiveRef.current(true, { x: screenUvX, y: screenUvY });
    };

    const deactivateLens = () => {
      pointerActiveRef.current = false;
      if (!selectedRef.current) {
        targetRef.current.bulge = 0.0;
      }
      onLensActiveRef.current(false, { x: 0.5, y: 0.5 });
    };

    const onWindowMouseOut = (e: MouseEvent) => {
      if (!e.relatedTarget) {
        deactivateLens();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch" && e.button !== 0) return;
      isPointerDown = true;
      dragLastX = e.clientX;
      dragTotalDist = 0;
      if (!selectedRef.current) {
        activateAtPointer(e.clientX, e.clientY, e.pointerType);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const spanX = computeViewSpanX(rect.width, rect.height);

      // Horizontal panning works seamlessly for both touch swipe and narrow-window mouse drag
      if (isPointerDown && !selectedRef.current && spanX < 0.99) {
        const dx = e.clientX - dragLastX;
        dragLastX = e.clientX;
        dragTotalDist += Math.abs(dx);
        const minCamX = spanX * 0.5;
        const maxCamX = 1.0 - spanX * 0.5;
        const panDelta = (dx / Math.max(rect.width, 1)) * spanX * 1.15;
        targetRef.current.camX = Math.max(minCamX, Math.min(maxCamX, targetRef.current.camX - panDelta));
      }

      if (e.pointerType === "touch" && !isPointerDown) return;
      activateAtPointer(e.clientX, e.clientY, e.pointerType);
    };

    const handleSelectionTap = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const hit = hitTestMovie(
        clientX - rect.left,
        clientY - rect.top,
        rect.width,
        rect.height,
        cameraRef.current,
        moviesRef.current,
      );
      if (!hit) return;

      if (selectedRef.current && hit.id === selectedRef.current.id) {
        const { nx, ny, screenUvX, screenUvY } = mapClientToGridUv(clientX, clientY, rect);
        pointerActiveRef.current = true;
        targetRef.current.focusX = nx;
        targetRef.current.focusY = ny;
        onLensActiveRef.current(true, { x: screenUvX, y: screenUvY });
        onCloseDetail();
      } else {
        onSelectMovie(hit);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isPointerDown) return;
      isPointerDown = false;
      const wasDrag = dragTotalDist >= 8;
      if (wasDrag) {
        ignoreNextClick = true;
        setTimeout(() => {
          ignoreNextClick = false;
        }, 250);
        return;
      }
      if (e.pointerType === "touch") {
        ignoreNextClick = true;
        setTimeout(() => {
          ignoreNextClick = false;
        }, 350);
        handleSelectionTap(e.clientX, e.clientY);
      }
    };

    const onWheel = (e: WheelEvent) => {
      const rect = canvas.getBoundingClientRect();
      const spanX = computeViewSpanX(rect.width, rect.height);
      if (!selectedRef.current && spanX < 0.99) {
        e.preventDefault();
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const minCamX = spanX * 0.5;
        const maxCamX = 1.0 - spanX * 0.5;
        targetRef.current.camX = Math.max(
          minCamX,
          Math.min(maxCamX, targetRef.current.camX + (delta / 800) * spanX),
        );
      }
    };

    const onPointerLeaveCanvas = (e: PointerEvent) => {
      isPointerDown = false;
      if (e.pointerType === "touch") return;
      deactivateLens();
    };

    const onClick = (e: MouseEvent) => {
      if (ignoreNextClick) return;
      handleSelectionTap(e.clientX, e.clientY);
    };

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeaveCanvas);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("mouseleave", deactivateLens);
    window.addEventListener("mouseout", onWindowMouseOut);
    window.addEventListener("blur", deactivateLens);
    canvas.addEventListener("click", onClick);

    return () => {
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeaveCanvas);
      canvas.removeEventListener("wheel", onWheel);
      document.removeEventListener("mouseleave", deactivateLens);
      window.removeEventListener("mouseout", onWindowMouseOut);
      window.removeEventListener("blur", deactivateLens);
      canvas.removeEventListener("click", onClick);
    };
  }, [onSelectMovie, onCloseDetail]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 h-full w-full block cursor-crosshair touch-none select-none"
    />
  );
}
