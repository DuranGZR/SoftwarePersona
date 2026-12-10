# Lens2K — İnteraktif WebGL2 En İyi 2.000 Film Galaksisi

> **Software Persona · Web Geliştirme; Yapay Zeka Projesi**  
> **Canlı Demo:** [lens2k.vercel.app](https://lens2k.vercel.app) · **GitHub:** [DuranGZR/SoftwarePersona](https://github.com/DuranGZR/SoftwarePersona)  
> Kürasyonlu **En İyi 2.000 Film** seçkisini sıfır backend bağımlılığıyla **60 FPS** WebGL2 küresel balık gözü (`fisheye`) mercek evreninde keşfetmenizi sağlayan etkileşimli web uygulaması.

---

## Temel Özellikler

- **Soru Ekranı Yok, Anında Açılış:** Cihaz/kalite seçimi sormadan doğrudan 2.000 seçkin film posterinden oluşan küresel mercek sahnesine geçer.
- **Saf WebGL2 (`GLSL`) + Otomatik 2D Canvas Yedeği:** Özel `lens.frag.glsl` shader'ı sayesinde tek çizim çağrısında (`1 Draw Call`) küresel mercek bükülmesi, yuvarlatılmış squircle köşeler ve odaktaki film için yüksek çözünürlüklü `w500` doku yükseltmesi sunar; WebGL2 olmayan cihazlarda otomatik `Canvas2DFallback`'e geçer.
- **Gerçek "En İyi 2.000 Film" Kürasyonu (`pipeline/curate_top_2000.py`):** TMDB Discover üzerinden `include_adult=false`, minimum oy eşiği (`vote_count.gte=1500`) ve **IMDb Bayesian Ağırlıklı Puan** sıralaması uygulanarak kalitesiz kayıtlar elenir; başyapıtlar haritanın tam merkezine spiral düzende yerleştirilir.
- **Çift Dil Desteği (`TR / EN`):** Sağ üstteki dil anahtarı ile tüm film başlıkları, sloganlar, tür etiketleri, özetler ve arayüz metinleri anında Türkçe ve İngilizce arasında geçiş yapar.
- **Seçki İçi Anlık Arama (`Ctrl/Cmd + K`) & İzleme Listesi:** Yalnızca kürasyonlu 2.000 film arasında başlık, yıl ve tür filtrelemesi yapar; tıklanan filmin kamerasını uçurur. İzleme listesi, favoriler, tema (`Dark / Bright`) ve dil tercihi `LocalStorage` üzerinde saklanır.

---

## Proje Mimarisi ve Klasör Dizilimi

```text
Lens2K/
├── .env.example                 # Yalnızca çevrimdışı kürasyon için TMDB anahtar şablonu
├── index.html                   # DM Sans & JetBrains Mono tipografi kurulumu
├── package.json
├── pipeline/                    # [ÇEVRİMDIŞI] Python TMDB kürasyon & WebP atlas üreticisi
│   ├── curate_top_2000.py
│   ├── curate_overrides.json
│   └── test_curate.py
├── public/
│   ├── data/movies_2000.json    # Kürasyonlu 2.000 film (TR/EN)
│   └── atlases/atlas_0..2.webp  # 3 × 2048×2048px WebP poster atlası
└── src/
    ├── engine/                  # Saf WebGL2 & matematik çekirdeği (React'ten izole)
    │   ├── shaders/             # lens.vert.glsl & lens.frag.glsl
    │   ├── gridMath.ts          # 50×40 spiral yerleşim & ters fisheye hit-test
    │   ├── gridMath.test.ts     # Vitest birim testleri
    │   ├── WebGL2LensRenderer.ts
    │   └── Canvas2DFallback.ts
    ├── hooks/                   # useMovieCatalog, useLocalStorage, useKeyboardNav
    ├── i18n/                    # uiText.ts (TR / EN arayüz sözlüğü)
    └── components/              # MovieCanvas, CenterFocusHud, MovieDetailCard, SearchPalette vb.
```

---

## Ekran Görüntüleri

| İmleç Merceği Gezinme (`1440×900`) | Tek Tık Detay Kartı & `w500` Odak |
| :---: | :---: |
| ![Lens2K Gezinme](docs/screenshots/01_desktop_hover.png) | ![Lens2K Detay Kartı](docs/screenshots/02_desktop_detail.png) |

---

## Kurulum ve Çalıştırma

### 1. Ön Yüz Bağımlılıkları ve Geliştirme Sunucusu
```bash
npm install
npm run dev
```

### 2. Gerçek 2.000 TMDB Filmini ve WebP Atlaslarını Oluşturma (İsteğe Bağlı / Tek Seferlik)
```bash
cp .env.example .env
# `.env` dosyasına kendi TMDB Read Access Token (v4) değerinizi ekleyin
pip install -r pipeline/requirements.txt
npm run curate
```
*(API anahtarı yalnızca yerel veri hazırlığında kullanılır; canlı derleme çıktılarına `dist/` içine asla girmez.)*

### 3. Kalite Kontrolleri ve Yayın Derlemesi
```bash
npm run typecheck   # TypeScript strict kontrolü
npm test            # Vitest birim testleri
python -m unittest -v pipeline/test_curate.py
npm run build       # dist/ statik üretim derlemesi (Vercel / Netlify / GitHub Pages uyumlu)
```

---

## Kullanılan Teknolojiler

- **Ön Yüz:** React 19, TypeScript (`strict`), Vite 7, Tailwind CSS v4, Lucide Icons
- **Grafik Motoru:** Saf WebGL2 + GLSL ES 3.00 (`1 Draw Call` fisheye + SDF squircle) ve `CanvasRenderingContext2D` fallback
- **Veri & Varlık Boru Hattı:** Python 3, Pillow (`2048×2048` WebP atlas), TMDB v3 REST API
- **Test & Kalite:** Vitest + `jsdom`, Python `unittest`

---

## Yapay Zekâ Kullanım Kaydı (Yönerge Gereği)

Geliştirme sürecinde **Antigravity / AI Mühendislik Asistanı** aşağıdaki aşamalarda doğrudan kullanılmıştır:
1. **Mimari Planlama:** Sıfır backend'li statik WebP atlas + WebGL2 + `LocalStorage` mimarisinin ve klasör sınırlarının (`pipeline/` vs `src/engine/` vs `src/components/`) tasarlanması.
2. **Shader ve Matematik Üretimi:** `lens.frag.glsl` içindeki tekdüze (monotonik) radial balık gözü mercek formülü ile TypeScript tarafındaki `screenToGrid` ters hit-test matematiğinin birebir eşlenik kurulması.
3. **Bileşen & Çift Dil (TR/EN) Kodlaması:** `CenterFocusHud`, `MovieDetailCard`, `SearchPalette` ve `WatchlistDrawer` bileşenlerinin erişilebilir ve duyarlı (`responsive`) olarak kodlanması.
4. **Doğrulama ve Hata Ayıklama:** TypeScript `noUncheckedIndexedAccess` katı tip hatalarının giderilmesi, Vitest/Python birim testlerinin yazılması ve canlı tarayıcıda WebGL2/etkileşim testlerinin koşturulması.

---

## Veri Atfı
Bu uygulama TMDB API verilerini ve görsellerini ticari olmayan portföy/eğitim amacıyla kullanır; TMDB tarafından onaylanmamış veya sertifikalandırılmamıştır.
