import { useEffect } from "react";

interface KeyboardNavOptions {
  isOverlayOpen: boolean;
  hasSelectedMovie: boolean;
  onToggleSearch: () => void;
  onStep: (dx: number, dy: number) => void;
  onSelectCenter: () => void;
  onEscape: () => void;
}

export function useKeyboardNav({
  isOverlayOpen,
  hasSelectedMovie,
  onToggleSearch,
  onStep,
  onSelectCenter,
  onEscape,
}: KeyboardNavOptions): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onToggleSearch();
        return;
      }

      if (e.key === "Escape") {
        onEscape();
        return;
      }

      const activeTag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (isOverlayOpen || activeTag === "input" || activeTag === "textarea") {
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onStep(-1, 0);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onStep(1, 0);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        onStep(0, -1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        onStep(0, 1);
      } else if (e.key === "Enter" && !hasSelectedMovie) {
        e.preventDefault();
        onSelectCenter();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOverlayOpen, hasSelectedMovie, onToggleSearch, onStep, onSelectCenter, onEscape]);
}
