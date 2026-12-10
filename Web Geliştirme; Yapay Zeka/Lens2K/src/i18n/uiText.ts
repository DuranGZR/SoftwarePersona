import type { Language } from "../types/movie";

export const UI_COPY: Record<
  Language,
  {
    appTitle: string;
    subtitle: string;
    loading: string;
    searchPlaceholder: string;
    allGenres: string;
    noMatches: string;
    searchCountHint: (shown: number, total: number) => string;
    watchlistTitle: string;
    watchlistEmpty: string;
    addToWatchlist: string;
    inWatchlist: string;
    favorite: string;
    close: string;
    tmdbScore: string;
    minutesUnit: string;
    rankPrefix: string;
    infoTitle: string;
    aboutHeading: string;
    aboutBody: string;
    controlsHeading: string;
    controlsItems: [string, string][];
    techHeading: string;
    techItems: [string, string][];
    attributionHeading: string;
    attributionBody: string;
    hintBrowse: string;
    ariaSearch: string;
    ariaWatchlist: string;
    ariaInfo: string;
    ariaTheme: string;
    ariaLang: string;
    ariaGithub: string;
    jumpToFilm: string;
    removeFilm: string;
  }
> = {
  tr: {
    appTitle: "Lens2K",
    subtitle: "En İyi 2.000 Film",
    loading: "En iyi 2.000 film galaksisi hazırlanıyor...",
    searchPlaceholder: "2.000 seçkin film içinde ara (başlık veya yıl)...",
    allGenres: "Tümü",
    noMatches: "Bu kürasyonda eşleşen film bulunamadı.",
    searchCountHint: (shown, total) => `${total.toLocaleString("tr-TR")} film içinden ilk ${shown} sonuç`,
    watchlistTitle: "İzleme Listem",
    watchlistEmpty: "Henüz listenize film eklemediniz. Herhangi bir postere tıklayıp + simgesiyle kaydedebilirsiniz.",
    addToWatchlist: "Listeye Ekle",
    inWatchlist: "Listede",
    favorite: "Favori",
    close: "Kapat",
    tmdbScore: "TMDB Puanı",
    minutesUnit: "dk",
    rankPrefix: "Sıra #",
    infoTitle: "Lens2K Hakkında",
    aboutHeading: "Seçki Felsefesi",
    aboutBody:
      "Lens2K, rastgele binlerce kayıt yerine yüksek oy sayısına ve IMDb Bayesian ağırlıklı puanına sahip en iyi 2.000 filmi tek bir akıcı küresel galakside sunar.",
    controlsHeading: "Kontroller",
    controlsItems: [
      ["İmleç / Dokunma", "İmleci götürdüğünüz yerdeki posterler anında büyür"],
      ["Tıklama / Enter", "Filme tıkla: detay aç · Ortadaki filme tekrar tıkla: uzaklaş"],
      ["Ok Tuşları", "Komşu filmler arasında hücre bazlı geçiş"],
      ["Ctrl / Cmd + K", "2.000 film içinde anında ara ve odaklan"],
      ["Esc", "Açık kartı veya paneli kapat"],
    ],
    techHeading: "Teknik Özet (TL;DR)",
    techItems: [
      ["Render Motoru", "Saf WebGL2 GLSL fisheye shader (1 Draw Call, 60 FPS) + 2D Canvas otomatik yedek"],
      ["Doku Paketi", "3 × 2048×2048 WebP poster atlası + odaktaki film için canlı w500/w780 netleştirme"],
      ["Kürasyon", "TMDB Discover + Bayesian Weighted Rating + çift dil (TR/EN) meta veri"],
      ["Kalıcılık", "İzleme listesi, favoriler, dil ve tema tercihleri tamamen LocalStorage üzerinde"],
    ],
    attributionHeading: "Veri Kaynağı ve Lisans",
    attributionBody:
      "Bu uygulama TMDB API verilerini ve görsellerini ticari olmayan portföy/eğitim amacıyla kullanır; TMDB tarafından resmi olarak onaylanmamış veya sertifikalandırılmamıştır.",
    hintBrowse: "İmleci gezdirerek yakınlaştır · Seçmek için tıkla · Ara: Ctrl+K",
    ariaSearch: "2.000 film içinde ara",
    ariaWatchlist: "İzleme Listem",
    ariaInfo: "Proje bilgisi ve teknik detaylar",
    ariaTheme: "Tema değiştir (Koyu / Açık)",
    ariaLang: "Dili değiştir (TR / EN)",
    ariaGithub: "GitHub deposunu aç",
    jumpToFilm: "Filme Git",
    removeFilm: "Listeden çıkar",
  },
  en: {
    appTitle: "Lens2K",
    subtitle: "Top 2,000 Curated Films",
    loading: "Preparing the top 2,000 curated films...",
    searchPlaceholder: "Search within the 2,000 curated films (title or year)...",
    allGenres: "All",
    noMatches: "No matching films found in this curated collection.",
    searchCountHint: (shown, total) => `Showing ${shown} of ${total.toLocaleString("en-US")} curated films`,
    watchlistTitle: "Watchlist",
    watchlistEmpty: "Your watchlist is empty. Click any poster and press + to save films locally.",
    addToWatchlist: "Watchlist",
    inWatchlist: "Saved",
    favorite: "Favorite",
    close: "Close",
    tmdbScore: "TMDB Score",
    minutesUnit: "min",
    rankPrefix: "Rank #",
    infoTitle: "About Lens2K",
    aboutHeading: "Curated Discovery",
    aboutBody:
      "Instead of overwhelming feeds, Lens2K curates the top 2,000 films ranked by IMDb-style Bayesian weighted rating into a continuous 60 FPS spherical lens.",
    controlsHeading: "Controls",
    controlsItems: [
      ["Move Cursor", "Magnify any region of the 2,000-film grid smoothly"],
      ["Click / Enter", "Click to zoom in · Click centered poster again to zoom out"],
      ["Arrow Keys", "Step directly between neighboring films"],
      ["Ctrl / Cmd + K", "Search inside the 2,000 films & fly to result"],
      ["Esc", "Close active card or drawer"],
    ],
    techHeading: "Technical TL;DR",
    techItems: [
      ["Renderer", "Pure WebGL2 GLSL fisheye shader (1 Draw Call, 60 FPS) + 2D Canvas fallback"],
      ["Textures", "3 × 2048×2048 WebP poster atlases + on-focus w500/w780 HD poster swap"],
      ["Curation", "TMDB Discover + Bayesian Weighted Rating + bilingual TR/EN metadata"],
      ["Persistence", "Watchlist, favorites, language & theme persisted in browser LocalStorage"],
    ],
    attributionHeading: "Data Attribution",
    attributionBody:
      "This product uses the TMDB API for non-commercial educational portfolio purposes but is not endorsed or certified by TMDB.",
    hintBrowse: "Move cursor to magnify · Click poster for details · Search: Ctrl+K",
    ariaSearch: "Search inside 2,000 films",
    ariaWatchlist: "Open Watchlist",
    ariaInfo: "Project info & technical details",
    ariaTheme: "Toggle Dark / Bright mode",
    ariaLang: "Switch language (TR / EN)",
    ariaGithub: "Open GitHub repository",
    jumpToFilm: "Fly to Film",
    removeFilm: "Remove",
  },
};
