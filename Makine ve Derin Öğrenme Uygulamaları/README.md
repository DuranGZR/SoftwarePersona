# PDF Sayfa Düzeni Analizi ve Sütun-Duyarlı Okuma Sırası

**Makine ve Derin Öğrenme Uygulamaları · DocLayNet · RT-DETR / YOLO11 · ONNX**

Çok sütunlu PDF’leri RAG sistemleri için doğru sırada, daha az üst/alt bilgi gürültüsüyle ve tabloları tekrar etmeden okumayı hedefleyen belge işleme projesi.

[Notebook](Duran_Gezer_Document_Layout_Reading_Order.ipynb) · [Colab](https://colab.research.google.com/drive/1vzPLOeMOX8PeFapOgxNoVBfkcbO_g1xw) · [Drive çıktı klasörü](https://drive.google.com/drive/folders/1KggZ3WlPA1u71Ruxl2gyu2j2Gkg_DDgl) · [PDF rapor](Duran_Gezer_Belge_Duzeni_Analizi_Raporu.pdf) · [Portföye dön](../README.md)

![Gerçek bir finansal PDF üzerinde ham PyMuPDF blokları ve ONNX ile XY-Cut okuma sırası](docs/images/reading-order-before-after.png)

*Rapordaki NYSE_HNI_2003.pdf, sayfa 48 örneği: sütun sırası, başlıklar ve tablo bölgeleri birlikte ele alınır.*

## Çözülen problem

Ham PDF metni, görsel olarak soldan sağa ve yukarıdan aşağıya okunacak yapıyı her zaman korumaz. Yan yana sütunlar karışabilir; üst/alt bilgiler metne sızabilir; ayrıca çıkarılan tabloyu metnin sonuna eklemek aynı içeriği iki kez üretebilir.

`layout_extractor.py`, görsel düzen tespitini PDF’nin vektör metin satırlarıyla birleştirir. AskDocs, bu çalışmanın kullanım senaryosudur; bu depodaki sonuçlar bağımsız deney ve pipeline simülasyonuna aittir. Canlı RAG entegrasyonu veya Recall@K iyileşmesi ölçülmüş gibi sunulmaz.

## Veri ve deney tasarımı

DocLayNet-v1.2’den altı belge kategorisinde **4.538 sayfa ve 64.389 kutu** kullanılmıştır. Bölünme belge düzeyindedir: 3.600 eğitim, 437 doğrulama ve 501 test sayfası. Sayfa düzeni 11 sınıfla temsil edilir.

| Deney | Giriş boyutu | mAP@50 | mAP@50–95 | T4 gecikmesi, ms/sayfa |
| --- | ---: | ---: | ---: | ---: |
| YOLO11s | 640 | 0,7979 | 0,6019 | **10,42** |
| YOLO11s | 1024 | 0,7739 | 0,5798 | 26,17 |
| RT-DETR-l | 640 | **0,8474** | **0,6490** | 38,08 |

*Kaynak: beş sayfalık proje raporu, 501 test sayfası üzerinde aynı T4 oturumundaki karşılaştırma. Eğitim ayarları ve batch boyutları deneyler arasında değiştiği için 640/1024 farkı yalnızca çözünürlüğün etkisi olarak yorumlanmamalıdır.*

![Test doğruluğu ve T4 çıkarım gecikmesi karşılaştırması](docs/images/model-benchmark.png)

## Çıkarım akışı

```text
PDF sayfası → Görüntü + koordinatlı metin satırları
           → ONNX / Ultralytics düzen tespiti
           → Çakışan kutuların temizlenmesi
           → Sütun koruyan Recursive XY-Cut
           → Tablo eşleştirme + üst/alt bilgi filtresi
           → Sıralı StructuredBlock listesi + Markdown
```

- **İki backend:** `.onnx` için ONNX Runtime; `.pt` için Ultralytics. ONNX çıkarım yolunda PyTorch gerekmez.
- **Sütun farkındalığı:** Dar sütun boşluklarını da ele alan deterministik XY-Cut sıralaması.
- **Tablo tekilleştirme:** PyMuPDF tablo çıktısının ilgili `Table` bölgesine yerleştirilmesi.
- **Bağlam:** Bloklarda `section_title`, koordinat ve güven bilgisi; sayfalar arasında başlık takibi.
- **Metin koruması:** Kutu dışında kalan satırlar için orphan yaklaşımı ve `fail_open` geri dönüşü.

## ONNX ve gerçek PDF değerlendirmesi

| Kontrol | Raporda ölçülen sonuç |
| --- | ---: |
| RT-DETR PyTorch–ONNX IoU paritesi, 20 sayfa | 0,9504 |
| RT-DETR ONNX CPU gecikmesi | 1.352,4 ms/sayfa |
| YOLO11s 640 ONNX CPU gecikmesi | 270,5 ms/sayfa |
| 60 PDF’te üst/alt bilgi temizliği | %78,82; 67/85 |
| Tablo çiftlemesi önlenen sayfa | 13/60 |
| `section_title` kapsama oranı | %64,68 |

Bu ölçümler rapordaki donanım ve örneklem kapsamındadır. RT-DETR doğruluğu ile YOLO11s’in CPU gecikmesi farklı kullanım gereksinimlerine karşılık gelir.

<details>
<summary><strong>Sınıf bazlı performans</strong></summary>

![11 sınıfta RT-DETR mAP dağılımı](docs/images/class-performance.png)

Caption ve Formula gibi nadir sınıflar gelişime açıktır. Tam hata analizi ve örnekler raporda yer alır.

</details>

## Yerel kullanım

Python 3.10+ ile bu klasörde:

```bash
python -m pip install numpy pillow pymupdf onnxruntime
python -m unittest -v test_layout_extractor.py
```

Model ağırlıkları Git deposuna dahil değildir. Notebook ve Drive çıktı klasörü üzerinden uygun ONNX modelini edindikten sonra:

```python
from layout_extractor import DocumentLayoutExtractor

extractor = DocumentLayoutExtractor(
    model_path="models/rtdetr.onnx",  # İndirdiğiniz dosyanın gerçek yolu
    imgsz=640,
    backend="onnx",
    use_rtdetr=True,
)

for page in extractor.iter_pdf_pages("ornek.pdf", fail_open=True):
    print(page.page_number, page.markdown)
    print("Geri dönüş kullanıldı:", page.used_fallback)
```

Eğitim ve veri hazırlığını yeniden çalıştırmak için Colab notebook’unu kullanın. Eğitim GPU, DocLayNet erişimi ve Drive depolaması gerektirir. Yerel birim testleri model ağırlığı gerektirmez; testlerin geçmesi model benchmark’ının yeniden çalıştırıldığı anlamına gelmez.

## Teslimler

| Dosya | İçerik |
| --- | --- |
| [layout_extractor.py](layout_extractor.py) | Düzen tespiti ve yapılandırılmış metin çıkarımı |
| [test_layout_extractor.py](test_layout_extractor.py) | Sıralama, tablo ve çıkarım yardımcılarının testleri |
| [Notebook](Duran_Gezer_Document_Layout_Reading_Order.ipynb) | Veri hazırlığı, eğitim, benchmark ve kayıtlı çıktılar |
| [Rapor PDF](Duran_Gezer_Belge_Duzeni_Analizi_Raporu.pdf) · [DOCX](Duran_Gezer_Belge_Duzeni_Analizi_Raporu.docx) | Yöntem, ölçümler ve hata analizi |
| [Sunum PDF](Duran_Gezer_Belge_Duzeni_Analizi_Sunumu.pdf) · [PPTX](Duran_Gezer_Belge_Duzeni_Analizi_Sunumu.pptx) | Deneylerin görsel anlatımı |

Görseller mevcut proje sunumundan değiştirilmeden çıkarılmıştır. Veri kaynağı ve akademik referanslar raporun kaynakça bölümündedir.
