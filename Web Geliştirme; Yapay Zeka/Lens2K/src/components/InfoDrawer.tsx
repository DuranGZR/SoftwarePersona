import { X } from "lucide-react";
import { UI_COPY } from "../i18n/uiText";
import type { Language } from "../types/movie";

interface InfoDrawerProps {
  open: boolean;
  lang: Language;
  catalogMode: "tmdb" | "demo";
  onClose: () => void;
}

export function InfoDrawer({ open, lang, catalogMode, onClose }: InfoDrawerProps) {
  if (!open) return null;
  const copy = UI_COPY[lang];

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-xs" onClick={onClose}>
      <aside
        role="dialog"
        aria-label={copy.infoTitle}
        className="w-full max-w-md h-full bg-zinc-950/95 border-l border-white/15 text-white flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold tracking-tight">{copy.infoTitle}</h2>
            <p className="text-[11px] font-mono text-white/50">
              {copy.subtitle} · {catalogMode === "tmdb" ? "TMDB Verified 2K" : "Demo Seed (2K Layout)"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.close}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white/75 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 text-sm">
          <section className="space-y-2">
            <h3 className="text-xs font-mono uppercase tracking-wider text-white/50">{copy.aboutHeading}</h3>
            <p className="text-white/85 leading-relaxed">{copy.aboutBody}</p>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-xs font-mono uppercase tracking-wider text-white/50">{copy.controlsHeading}</h3>
            <div className="divide-y divide-white/10 border-y border-white/10">
              {copy.controlsItems.map(([key, desc]) => (
                <div key={key} className="py-2 flex items-baseline justify-between gap-4">
                  <span className="font-mono text-xs text-white font-semibold shrink-0">{key}</span>
                  <span className="text-xs text-white/70 text-right">{desc}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-xs font-mono uppercase tracking-wider text-white/50">{copy.techHeading}</h3>
            <div className="space-y-2">
              {copy.techItems.map(([label, desc]) => (
                <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="text-xs font-mono font-semibold text-white">{label}</div>
                  <div className="text-xs text-white/70 mt-0.5 leading-relaxed">{desc}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-2 pt-2 border-t border-white/10">
            <h3 className="text-xs font-mono uppercase tracking-wider text-white/50">{copy.attributionHeading}</h3>
            <p className="text-xs text-white/65 leading-relaxed">{copy.attributionBody}</p>
            <div className="inline-flex items-center gap-2 pt-1 text-[11px] font-mono text-sky-400">
              <span>TMDB · The Movie Database</span>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
