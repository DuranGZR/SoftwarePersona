import type { CameraState, ThemeMode } from "../types/movie";
import { GRID_COLS, GRID_ROWS, wrappedCellFromGrid } from "./gridMath";

/**
 * Software 2D Canvas fallback renderer automatically activated if a browser/GPU
 * lacks WebGL2 support. Shows the full 80x25 grid with cursor magnification.
 */
export class Canvas2DFallback {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly atlases: HTMLImageElement[];
  private focusedImg: HTMLImageElement | null = null;

  constructor(canvas: HTMLCanvasElement, atlases: HTMLImageElement[]) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D Canvas context unavailable");
    this.ctx = ctx;
    this.atlases = atlases;
  }

  public setFocusedTexture(img: HTMLImageElement | null): void {
    this.focusedImg = img;
  }

  public render(
    widthPx: number,
    heightPx: number,
    camera: CameraState,
    theme: ThemeMode,
    _focusBlend: number,
    detailDim: number,
  ): void {
    const ctx = this.ctx;
    ctx.fillStyle = theme === "dark" ? "#040406" : "#eae8e2";
    ctx.fillRect(0, 0, widthPx, heightPx);

    const spanX = camera.viewSpanX || 1;
    const cellW = ((widthPx / GRID_COLS) / spanX) * camera.zoom;
    const cellH = (heightPx / GRID_ROWS) * camera.zoom;
    const focused = wrappedCellFromGrid(camera.focusX * GRID_COLS, camera.focusY * GRID_ROWS);

    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const slot = row * GRID_COLS + col;
        const uvX = (col + 0.5) / GRID_COLS;
        const uvY = (row + 0.5) / GRID_ROWS;

        const screenX = (0.5 + ((uvX - camera.camX) / spanX) * camera.zoom) * widthPx;
        const screenY = (0.5 + (uvY - camera.camY) * camera.zoom) * heightPx;
        const dx = ((uvX - camera.focusX) / spanX) * (widthPx / Math.max(heightPx, 1)) * camera.zoom;
        const dy = (uvY - camera.focusY) * camera.zoom;
        const dist = Math.hypot(dx, dy);
        const mag = 1 + camera.bulge / (1 + (dist / camera.lensRadius) ** 2);

        const drawW = cellW * Math.min(mag, 6) * 0.9;
        const drawH = cellH * Math.min(mag, 6) * 0.9;
        const px = screenX - drawW / 2;
        const py = screenY - drawH / 2;

        if (px + drawW < 0 || py + drawH < 0 || px > widthPx || py > heightPx) continue;
        if (col === focused.col && row === focused.row) continue;

        ctx.globalAlpha = Math.max(0.32, 1 - dist * 1.1 - detailDim * 0.5);
        const atlasIdx = Math.floor(slot / 672);
        const local = slot % 672;
        const sx = (local % 32) * 64;
        const sy = Math.floor(local / 32) * 96;
        const img = this.atlases[atlasIdx] ?? this.atlases[0];
        if (img) ctx.drawImage(img, sx, sy, 64, 96, px, py, drawW, drawH);
      }
    }

    // Draw focused poster cleanly on top
    const fUvX = (focused.col + 0.5) / GRID_COLS;
    const fUvY = (focused.row + 0.5) / GRID_ROWS;
    const fx = (0.5 + (fUvX - camera.camX) * camera.zoom) * widthPx;
    const fy = (0.5 + (fUvY - camera.camY) * camera.zoom) * heightPx;
    const fMag = 1 + camera.bulge;
    const fw = cellW * fMag * 0.9;
    const fh = cellH * fMag * 0.9;
    ctx.globalAlpha = 1;
    if (this.focusedImg) {
      ctx.drawImage(this.focusedImg, fx - fw / 2, fy - fh / 2, fw, fh);
    } else {
      const atlasIdx = Math.floor(focused.slot / 672);
      const local = focused.slot % 672;
      const sx = (local % 32) * 64;
      const sy = Math.floor(local / 32) * 96;
      const img = this.atlases[atlasIdx] ?? this.atlases[0];
      if (img) ctx.drawImage(img, sx, sy, 64, 96, fx - fw / 2, fy - fh / 2, fw, fh);
    }
  }

  public dispose(): void {
    // Nothing unmanaged to release
  }
}
