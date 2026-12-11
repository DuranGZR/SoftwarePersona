# AI Modellerinde Ölçeklenme Yasaları ve FLOP Tahmini

**Basitleştirilmiş Python · Veri analizi ve regresyon**

Bir yapay zekâ modelini eğitmek için ne kadar hesaplama gerekir? Bu proje, Epoch AI verilerinden parametre sayısı, veri büyüklüğü ve modelin bağlamını birlikte kullanarak eğitim hesaplama gücünü tahmin eder.

[Notebook](Duran_Gezer_AI_Scaling_Laws.ipynb) · [PDF rapor](Duran_Gezer_AI_Scaling_Laws_Rapor.pdf) · [PDF sunum](Duran_Gezer_AI_Scaling_Laws_Sunum.pdf) · [Portföye dön](../README.md)

![795 modelde parametre sayısı ve eğitim FLOP ilişkisi](grafikler/grafik_1_scaling_law.png)

## Problem ve yaklaşım

Parametre sayısı, eğitim maliyetini tek başına açıklamaz. Eğitim verisinin ölçeği, modelin alanı ve donanım bilgisi de hesaplama gereksinimiyle ilişkilidir. Çalışma, bu değişkenleri `log10(FLOP)` hedefinde birleştiren yorumlanabilir bir `LinearRegression` modeli kurar; sonucu FLOP ve varsayımsal H100 GPU-gün karşılığıyla sunar.

## Veri ve yöntem

| Aşama | Uygulama |
| --- | --- |
| Kaynak | Epoch AI, `all_ai_models.csv`; depoda ham veri yedeği bulunur |
| Ham veri | Raporlanan çalışma anında 3.734 kayıt, 58 sütun |
| Temiz küme | Sayısal çekirdeği tam, pozitif değerli, 2012 ve sonrası 795 model |
| Ön işleme | Sayısal eksiklerin elenmesi, kategorik eksiklerin doldurulması, logaritmik dönüşüm |
| Girdiler | Parametre, eğitim verisi, yıl, alan, donanım grubu, kurum türü, açık ağırlık bilgisi |
| Kodlama | Kategorik değişkenlerle toplam 15 açıklayıcı sütun |
| Bölünme | 636 eğitim / 159 test; `random_state=42` |
| Model | scikit-learn `LinearRegression` |

Notebook; veri yükleme, temizleme, keşifçi analiz, modelleme, değerlendirme ve etkileşimli tahmin adımlarını içerir. `tahmin_et()` aracı `70B`, `15T` gibi girişleri yorumlar, hatalı girişleri doğrular ve eğitim aralığı dışındaki yıllar için uyarı üretir.

## Sonuçlar

| Ölçüt | Eğitim | Test |
| --- | ---: | ---: |
| R² | 0,8484 | **0,8560** |
| MAE, log10 FLOP | 0,705 | **0,705** |
| Model sayısı | 636 | 159 |

Bu değerler depodaki çalıştırılmış notebook ve raporun veri anlık görüntüsüne aittir. MAE logaritmik ölçektedir; yüzde hata olarak yorumlanmamalıdır.

![Görülmemiş 159 modelde gerçek ve tahmin edilen log10 FLOP](grafikler/grafik_4_gercek_vs_tahmin.png)

<details>
<summary><strong>Diğer keşif grafikleri</strong></summary>

![Açık ağırlıklı ve kapalı modellerin yıllara göre dağılımı](grafikler/grafik_2_acik_kapali_trend.png)

![Yapay zekâ alanlarına göre eğitim hesaplama gücü](grafikler/grafik_3_alan_karsilastirma.png)

</details>

## Çalıştırma

Python 3 ve Jupyter ile proje klasöründe:

```bash
python -m pip install jupyter pandas numpy matplotlib scikit-learn
jupyter notebook Duran_Gezer_AI_Scaling_Laws.ipynb
```

Hücreleri yukarıdan aşağıya çalıştırın. Veri yükleyici önce Epoch AI adresini dener; erişim yoksa aynı klasördeki `epoch_ai_ham.csv` dosyasını kullanır. Canlı veri güncellenirse satır sayıları ve sonuçlar rapordaki değerlerden farklılaşabilir. Etkileşimli tahmin hücresi kullanıcı girdisi bekler.

## Dosyalar

| Dosya | İçerik |
| --- | --- |
| [Notebook](Duran_Gezer_AI_Scaling_Laws.ipynb) | Analiz, kayıtlı çıktılar ve tahmin aracı |
| [epoch_ai_ham.csv](epoch_ai_ham.csv) | Ham veri yedeği |
| [ai_models_temiz.csv](ai_models_temiz.csv) | Analizde kullanılan temiz veri |
| [grafikler/](grafikler/) | Raporda ve sunumda kullanılan dört grafik |
| [Rapor PDF](Duran_Gezer_AI_Scaling_Laws_Rapor.pdf) · [DOCX](Duran_Gezer_AI_Scaling_Laws_Rapor.docx) | Tek sayfalık çalışma özeti |
| [Sunum PDF](Duran_Gezer_AI_Scaling_Laws_Sunum.pdf) · [PPTX](Duran_Gezer_AI_Scaling_Laws_Sunum.pptx) | Bulgular ve tahmin örnekleri |

## Yorumlama sınırları

- Sonuçlar gözlemsel ilişkilerdir; regresyon katsayıları nedensellik kanıtlamaz.
- Rastgele test bölünmesi, gelecekteki model ailelerine genellemeyi tek başına doğrulamaz.
- H100 GPU-gün hesabı yaklaşık 400 TFLOP/s etkin verim varsayımına dayanır; bir bulut fiyat teklifi değildir.
- MoE modellerindeki aktif/toplam parametre ayrımı ve 2030 gibi eğitim aralığı dışındaki senaryolar ek belirsizlik taşır.

**Kaynaklar:** [Epoch AI model veritabanı](https://epoch.ai/data/ai-models), rapordaki kaynakça ve notebook içindeki veri yükleme adımları.
