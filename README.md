# Software Persona — Proje Portföyü

**Geliştirici:** [Duran Gezer](https://durangezer.com)

Bu depo, Software Persona programı kapsamında geliştirilen dört ana modülün kaynak kodlarını, veri hazırlama boru hatlarını, raporlarını, sunumlarını ve görsel/video üretim çıktılarını içerir.

---

## Modüller

| Modül | Proje | Temel Çıktılar & Teknoloji Yığını |
| :--- | :--- | :--- |
| [Basitleştirilmiş Python](Basitle%C5%9Ftirilmi%C5%9F%20Python/) | **AI Modellerinin Ölçeklenme Yasaları & FLOP Tahmini** | Python, Pandas, NumPy, Matplotlib, scikit-learn · `Duran_Gezer_AI_Scaling_Laws.ipynb`, rapor (`.pdf`/`.docx`), sunum (`.pdf`/`.pptx`), `grafikler/` |
| [Makine ve Derin Öğrenme Uygulamaları](Makine%20ve%20Derin%20%C3%96%C4%9Frenme%20Uygulamalar%C4%B1/) | **DocLayNet PDF Sayfa Düzeni Analizi & Sütun-Duyarlı Okuma Sırası** | `layout_extractor.py` (`onnxruntime` + XY-Cut okuma sırası), `test_layout_extractor.py`, Colab notebook, 5 sayfa R3 rapor (`.pdf`/`.docx`), sunum (`.pdf`/`.pptx`) |
| [Web Geliştirme; Yapay Zeka](Web%20Geli%C5%9Ftirme%3B%20Yapay%20Zeka/) | **[Lens2K](Web%20Geli%C5%9Ftirme%3B%20Yapay%20Zeka/Lens2K/) — WebGL2 Balık Gözü Mercek Üzerinde En İyi 2.000 Film** ([Canlı Demo](https://lens2k.vercel.app)) | React 19, TypeScript (`strict`), Tailwind CSS v4, Saf WebGL2 (`GLSL ES 3.00`), 2D Canvas yedek motoru, Python TMDB kürasyon & WebP atlas boru hattı, 2 sayfa R3 Ekran Vitrini PDF'i |
| [Yapay Zeka ile İçerik Üretimi](Yapay%20Zeka%20ile%20%C4%B0%C3%A7erik%20%C3%9Cretimi/) | **WeDo — Birlikte Kaydet, Birlikte Planla** (`WeDo_ContentFlow`) | Strateji (`01_strateji`), takvim (`02_takvim`), Türkçe Instagram/LinkedIn/blog içerikleri (`03_icerikler`), görseller (`04_gorseller`) ve kısa video üretimleri (`05_video`) |

---

## Güvenlik ve Depo Hijyeni

- `.env` dosyaları, önbellek dizinleri (`__pycache__/`, `node_modules/`, `dist/`) ve yerel çalışma artıkları (`tmp/`) `.gitignore` ile sürüm kontrolü dışında tutulmaktadır.
- `Lens2K` projesini yerel olarak çalıştırmak ve API kurulum detaylarını incelemek için [Lens2K README](Web%20Geli%C5%9Ftirme%3B%20Yapay%20Zeka/Lens2K/README.md) dosyasına bakabilirsiniz.
