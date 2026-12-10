import { Bookmark, Github, Info, Moon, Search, Sun } from "lucide-react";
import { UI_COPY } from "../i18n/uiText";
import type { Language, ThemeMode } from "../types/movie";

interface TopRightBarProps {
  lang: Language;
  theme: ThemeMode;
  watchlistCount: number;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenWatchlist: () => void;
  onOpenInfo: () => void;
}

export function TopRightBar({
  lang,
  theme,
  watchlistCount,
  onToggleLang,
  onToggleTheme,
  onOpenSearch,
  onOpenWatchlist,
  onOpenInfo,
}: TopRightBarProps) {
  const copy = UI_COPY[lang];
  const isDark = theme === "dark";
  const btnClass = isDark
    ? "text-white/75 hover:text-white hover:bg-white/10"
    : "text-zinc-900/80 hover:text-black hover:bg-black/10";

  return (
    <header className="fixed top-3.5 right-4 z-30 flex items-center gap-0.5 rounded-full px-1.5 py-1 backdrop-blur-sm">
      <button
        type="button"
        onClick={onOpenSearch}
        aria-label={copy.ariaSearch}
        title={copy.ariaSearch}
        className={`h-8 px-2 rounded-full inline-flex items-center gap-1.5 text-xs font-medium transition cursor-pointer ${btnClass}`}
      >
        <Search className="w-[18px] h-[18px]" strokeWidth={1.75} />
        <span className="hidden sm:inline font-mono text-[10px] opacity-65">Ctrl+K</span>
      </button>

      <button
        type="button"
        onClick={onOpenWatchlist}
        aria-label={copy.ariaWatchlist}
        title={copy.ariaWatchlist}
        className={`relative h-8 w-8 rounded-full inline-flex items-center justify-center transition cursor-pointer ${btnClass}`}
      >
        <Bookmark className="w-[18px] h-[18px]" strokeWidth={1.75} />
        {watchlistCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-blue-600 text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
            {watchlistCount}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={onToggleLang}
        aria-label={copy.ariaLang}
        title={copy.ariaLang}
        className={`h-8 px-2 rounded-full inline-flex items-center justify-center text-[11px] font-mono font-semibold tracking-wider transition cursor-pointer ${btnClass}`}
      >
        <span className={lang === "tr" ? "underline underline-offset-4" : "opacity-50"}>TR</span>
        <span className="mx-1 opacity-30">/</span>
        <span className={lang === "en" ? "underline underline-offset-4" : "opacity-50"}>EN</span>
      </button>

      <button
        type="button"
        onClick={onOpenInfo}
        aria-label={copy.ariaInfo}
        title={copy.ariaInfo}
        className={`h-8 w-8 rounded-full inline-flex items-center justify-center transition cursor-pointer ${btnClass}`}
      >
        <Info className="w-[18px] h-[18px]" strokeWidth={1.75} />
      </button>

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={copy.ariaTheme}
        title={copy.ariaTheme}
        className={`h-8 w-8 rounded-full inline-flex items-center justify-center transition cursor-pointer ${btnClass}`}
      >
        {isDark ? <Sun className="w-[18px] h-[18px]" strokeWidth={1.75} /> : <Moon className="w-[18px] h-[18px]" strokeWidth={1.75} />}
      </button>

      <a
        href="https://github.com/DuranGZR/SoftwarePersona"
        target="_blank"
        rel="noreferrer"
        aria-label={copy.ariaGithub}
        title={copy.ariaGithub}
        className={`h-8 w-8 rounded-full inline-flex items-center justify-center transition ${btnClass}`}
      >
        <Github className="w-[18px] h-[18px]" strokeWidth={1.75} />
      </a>
    </header>
  );
}
