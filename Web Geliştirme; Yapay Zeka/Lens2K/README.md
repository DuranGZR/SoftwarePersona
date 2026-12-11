# Lens2K

**2.000 filmlik bir seçkiyi balık gözü mercek üzerinde keşfet.**

React ve TypeScript arayüzünü özel bir WebGL2 çizim motoruyla birleştiren film keşif uygulaması. Film posterleri mercek üzerinde gezinirken arama, detay kartı ve izleme listesi aynı sahneyle birlikte çalışır.

[Canlı demo](https://lens2k.vercel.app) · [Ekran vitrini PDF](../Lens2K_Ekran_Goruntuleri_Vitrini.pdf) · [Eğitim modülü](../README.md) · [Portföye dön](../../README.md)

![Lens2K balık gözü mercek ve poster arayüzü](docs/screenshots/01_desktop_hover.png)

## Kullanıcı deneyimi

- **Doğrudan keşif:** Cihaz veya kalite seçimi istemeden film sahnesi açılır.
- **Mercekle gezinme:** WebGL2 çizimi, poster yerleşimi ve hit-test matematiği aynı koordinat modelini kullanır.
- **Film detayları:** Seçilen filmin puanı, türleri ve özeti; odakta daha yüksek çözünürlüklü poster.
- **Seçki içinde arama:** `Ctrl/Cmd + K` ile başlık, yıl ve tür üzerinden arama.
- **Kişisel liste:** Favoriler, izleme listesi, tema ve dil tercihi `localStorage` üzerinde saklanır.
- **Türkçe ve İngilizce:** Arayüz ve film meta verilerinde çift dil.
- **Yedek çizim yolu:** WebGL2 kullanılamadığında Canvas 2D.

## Ekranlar

| Film detay kartı | İngilizce arama |
| --- | --- |
| ![Film detay kartı](docs/screenshots/02_desktop_detail.png) | ![İngilizce arama paleti](docs/screenshots/03_desktop_en_search.png) |

<details>
<summary><strong>Mobil görünüm</strong></summary>

<img src="docs/screenshots/04_mobile_detail.png" width="340" alt="Lens2K mobil film detay görünümü" />

</details>

## Mimari

```text
TMDB → Python kürasyonu → çift dilli JSON + WebP atlasları
                                      ↓
                            Statik React uygulaması
                                      ↓
                   WebGL2 motoru / Canvas 2D yedeği
```

Tarayıcıdaki katalog için bir uygulama backend’i gerekmez. Veri hazırlığı yerelde çalışan Python pipeline’ında yapılır; API anahtarı bu aşamada kullanılır. Detayda yüksek çözünürlüklü poster gibi harici görsel istekleri yapılabilir.

| Katman | Teknoloji / dosya |
| --- | --- |
| Arayüz | React 19, TypeScript, Tailwind CSS v4, Lucide |
| Derleme | Vite 7 |
| Grafik motoru | `WebGL2LensRenderer.ts`, GLSL ES 3.00 shader’ları |
| Koordinat matematiği | `gridMath.ts`, 50×40 spiral yerleşim ve ters hit-test |
| Yedek motor | `Canvas2DFallback.ts` |
| Katalog | `public/data/movies_2000.json`, `genres.json` |
| Posterler | Üç WebP atlası ve odak posterleri |
| Yerel tercihler | `localStorage` |
| Testler | Vitest ve Python `unittest` |

## Yerel kurulum

Güncel Vite 7 ile uyumlu bir Node.js sürümü ve npm gerekir. Bu klasörde:

```bash
npm ci
npm run dev
```

Hazır katalog ve atlaslar depoda bulunur. Uygulamayı mevcut veriyle başlatmak için TMDB anahtarı gerekmez.

### Kontroller ve derleme

```bash
npm run typecheck
npm test
python -m unittest -v pipeline/test_curate.py
npm run build
npm run preview
```

### Kataloğu yeniden üretme

Bu adım mevcut katalog dosyalarını yeniden üretir ve TMDB erişimi gerektirir. `.env.example` dosyasını `.env` olarak kopyalayıp kendi `TMDB_READ_ACCESS_TOKEN` değerinizi ekleyin; ardından:

```bash
python -m pip install -r pipeline/requirements.txt
npm run curate
```

Pipeline; TMDB aday havuzunu toplar, oy sayısı filtreleri ve Bayesian ağırlıklı puan kullanır, çift dilli detayları hazırlar ve poster atlaslarını üretir. “En iyi 2.000” ifadesi bu kürasyon yöntemini tanımlar; resmî IMDb sıralaması anlamına gelmez.

## Klasör yapısı

```text
Lens2K/
├── pipeline/             # Veri kürasyonu, atlas üretimi ve Python testleri
├── public/data/          # Hazır film ve tür kataloğu
├── public/atlases/       # WebP poster atlasları
├── src/components/      # Sahne, detay, arama ve liste arayüzleri
├── src/engine/          # WebGL2, shader’lar, Canvas yedeği ve matematik
├── src/hooks/           # Katalog, klavye ve yerel tercih yönetimi
├── src/i18n/            # TR / EN arayüz metinleri
└── docs/screenshots/    # Uygulama ekran görüntüleri
```

## Geliştirme notları

Performans cihaz, çözünürlük ve tarayıcıya bağlıdır; sabit bir FPS garantisi verilmez. Tercihler tarayıcıya yereldir; hesaplar arasında eşitleme bulunmaz. Yapay zekâ desteği mimari planlama, shader/koordinat matematiği, bileşen geliştirme ve doğrulama çalışmalarında kullanılmıştır.

## Veri atfı

Film bilgileri ve posterler TMDB kaynaklıdır. Bu uygulama TMDB API’sini eğitim/portföy amacıyla kullanır; TMDB tarafından onaylanmış veya sertifikalandırılmış değildir. İlgili veri ve görsellerin hakları kendi sahiplerine aittir.
