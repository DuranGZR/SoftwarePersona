"""PDF Sayfa Düzeni (Document Layout) Tespiti ve Okuma Sırası Çıkarıcısı.

AskDocs (CoreRAG-Engine) boru hattıyla doğrudan uyumlu çalışacak şekilde
tasarlanmıştır. Üretim ortamında PyTorch/Ultralytics bağımlılığı olmadan saf
`onnxruntime + numpy + Pillow` ile çıkarım yapabilir; ayrıca sınıf bağımsız
IoU temizliği, sütun koruyan Recursive XY-Cut okuma sırası, tablo tekilleştirme
ve bölüm başlığı (`section_title`) takibi sağlar.
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np


DOCLAYNET_CLASSES: tuple[str, ...] = (
    "Caption",
    "Footnote",
    "Formula",
    "List-item",
    "Page-footer",
    "Page-header",
    "Picture",
    "Section-header",
    "Table",
    "Text",
    "Title",
)

DEFAULT_NOISE_LABELS: frozenset[str] = frozenset({"Page-header", "Page-footer"})

# Kutular çakıştığında yapısal blokları korumak için öncelik sırası
LABEL_PRIORITY: dict[str, int] = {
    "Table": 5,
    "Formula": 5,
    "Title": 4,
    "Section-header": 4,
    "Picture": 3,
    "Caption": 3,
    "List-item": 2,
    "Footnote": 2,
    "Text": 1,
    "Page-header": 0,
    "Page-footer": 0,
}


@dataclass(frozen=True, slots=True)
class LayoutBox:
    """Görüntü piksel koordinatlarında tespit edilen sayfa bölgesi."""

    x1: float
    y1: float
    x2: float
    y2: float
    class_id: int
    label: str
    confidence: float = 1.0

    @property
    def xyxy(self) -> tuple[float, float, float, float]:
        return (self.x1, self.y1, self.x2, self.y2)

    @property
    def width(self) -> float:
        return max(0.0, self.x2 - self.x1)

    @property
    def height(self) -> float:
        return max(0.0, self.y2 - self.y1)

    @property
    def area(self) -> float:
        return self.width * self.height


@dataclass(frozen=True, slots=True)
class TextSpan:
    """PDF sayfasından çıkarılıp görüntü piksel koordinatlarına ölçeklenmiş satır."""

    x1: float
    y1: float
    x2: float
    y2: float
    text: str
    font_size: float = 0.0

    @property
    def xyxy(self) -> tuple[float, float, float, float]:
        return (self.x1, self.y1, self.x2, self.y2)

    @property
    def area(self) -> float:
        return max(0.0, self.x2 - self.x1) * max(0.0, self.y2 - self.y1)

    @property
    def center(self) -> tuple[float, float]:
        return ((self.x1 + self.x2) / 2.0, (self.y1 + self.y2) / 2.0)


@dataclass(frozen=True, slots=True)
class ExtractedTable:
    """PyMuPDF tablo algılayıcısından çıkarılan koordinatlı Markdown tablosu."""

    x1: float
    y1: float
    x2: float
    y2: float
    markdown: str

    @property
    def xyxy(self) -> tuple[float, float, float, float]:
        return (self.x1, self.y1, self.x2, self.y2)


@dataclass(slots=True)
class StructuredBlock:
    """AskDocs chunking aşamasına hazır, sıralanmış ve bağlam etiketli metin bloğu."""

    order_idx: int
    label: str
    confidence: float
    bbox: tuple[float, float, float, float]
    text: str
    section_title: str | None = None
    is_orphan: bool = False
    spans: list[TextSpan] = field(default_factory=list, repr=False)


@dataclass(frozen=True, slots=True)
class ExtractedPageResult:
    """Tek bir PDF sayfasının yapılandırılmış layout ve temiz metin çıktısı."""

    page_number: int
    image: Any
    raw_boxes: list[LayoutBox]
    blocks: list[StructuredBlock]
    filtered_noise_spans: list[TextSpan]
    markdown: str
    used_fallback: bool = False


def box_intersection_area(
    a: tuple[float, float, float, float],
    b: tuple[float, float, float, float],
) -> float:
    """İki xyxy kutu arasındaki kesişim alanını hesaplar."""
    ix1 = max(a[0], b[0])
    iy1 = max(a[1], b[1])
    ix2 = min(a[2], b[2])
    iy2 = min(a[3], b[3])
    if ix2 <= ix1 or iy2 <= iy1:
        return 0.0
    return (ix2 - ix1) * (iy2 - iy1)


def compute_iou_xyxy(
    a: tuple[float, float, float, float],
    b: tuple[float, float, float, float],
) -> float:
    """İki xyxy koordinat demeti arasındaki IoU değerini hesaplar."""
    inter = box_intersection_area(a, b)
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    union = area_a + area_b - inter
    return inter / union if union > 0.0 else 0.0


def box_iou(a: LayoutBox, b: LayoutBox) -> float:
    """İki LayoutBox nesnesi arasındaki IoU değerini döndürür."""
    return compute_iou_xyxy(a.xyxy, b.xyxy)


def containment_ratio(inner: LayoutBox, outer: LayoutBox) -> float:
    """İçteki kutunun (`inner`) dış kutu (`outer`) tarafından kapsanma oranını döndürür."""
    if inner.area <= 0.0:
        return 0.0
    return box_intersection_area(inner.xyxy, outer.xyxy) / inner.area


def deduplicate_boxes(
    boxes: Sequence[LayoutBox],
    iou_threshold: float = 0.65,
    table_containment_threshold: float = 0.80,
) -> list[LayoutBox]:
    """Farklı sınıflar arasındaki çakışan ve tablo içi tekrar eden kutuları temizler."""
    ordered = sorted(
        boxes,
        key=lambda b: (b.confidence, LABEL_PRIORITY.get(b.label, 0)),
        reverse=True,
    )
    kept: list[LayoutBox] = []
    for cand in ordered:
        suppress = False
        for existing in kept:
            if box_iou(cand, existing) >= iou_threshold:
                suppress = True
                break
            if (
                existing.label == "Table"
                and cand.label in {"Text", "List-item", "Section-header"}
                and containment_ratio(cand, existing) >= table_containment_threshold
            ):
                suppress = True
                break
            if (
                cand.label == existing.label
                and containment_ratio(cand, existing) >= 0.85
            ):
                suppress = True
                break
        if suppress:
            continue

        # Tablo kutusu içindeki bir metin kutusundan sonra geldiyse bile tabloyu koru
        if cand.label == "Table":
            kept = [
                existing
                for existing in kept
                if not (
                    existing.label in {"Text", "List-item", "Section-header"}
                    and containment_ratio(existing, cand) >= table_containment_threshold
                )
            ]
        kept.append(cand)
    return kept


def _merge_intervals(
    intervals: Sequence[tuple[float, float]],
    gap_tolerance: float,
) -> list[tuple[float, float]]:
    """`gap_tolerance` değerinden yakın koordinat aralıklarını birleştirir."""
    if not intervals:
        return []
    sorted_iv = sorted(intervals, key=lambda pair: (pair[0], pair[1]))
    merged: list[tuple[float, float]] = [sorted_iv[0]]
    for start, end in sorted_iv[1:]:
        prev_start, prev_end = merged[-1]
        if start <= prev_end + gap_tolerance:
            merged[-1] = (prev_start, max(prev_end, end))
        else:
            merged.append((start, end))
    return merged


def _find_best_x_split(
    boxes: Sequence[LayoutBox],
    intervals: Sequence[tuple[float, float]],
    merge_tolerance: float,
    min_gap: float,
    max_cross: float,
) -> tuple[list[LayoutBox], list[LayoutBox]] | None:
    """Koordinat aralıkları arasındaki en geniş geçerli dikey sütun boşluğundan böler."""
    x_bands = _merge_intervals(intervals, merge_tolerance)
    if len(x_bands) <= 1:
        return None

    gaps = sorted(
        (
            (x_bands[i + 1][0] - x_bands[i][1], (x_bands[i][1] + x_bands[i + 1][0]) / 2.0)
            for i in range(len(x_bands) - 1)
        ),
        key=lambda item: item[0],
        reverse=True,
    )
    for gap_w, split_x in gaps:
        if gap_w < min_gap:
            break
        crosses_badly = any(
            min(split_x - b.x1, b.x2 - split_x) > max_cross
            for b in boxes
            if b.x1 < split_x < b.x2
        )
        if crosses_badly:
            continue
        left = [b for b in boxes if (b.x1 + b.x2) / 2.0 < split_x]
        right = [b for b in boxes if (b.x1 + b.x2) / 2.0 >= split_x]
        if left and right:
            return left, right
    return None


def _binary_split_largest_x_gap(
    boxes: Sequence[LayoutBox],
    x_gap_tolerance: float,
    page_width: float | None = None,
) -> tuple[list[LayoutBox], list[LayoutBox]] | None:
    """Kutuları en geniş dikey sütun boşluğundan (gutter) ikiye böler."""
    strict = _find_best_x_split(
        boxes,
        [(b.x1, b.x2) for b in boxes],
        merge_tolerance=x_gap_tolerance,
        min_gap=x_gap_tolerance,
        max_cross=0.0,
    )
    if strict is not None:
        return strict

    # Yoğun çift sütunlu sayfalarda (ör. 8-14 px boşluk) küçük kutu taşmalarını tolere et
    width_ref = page_width or max((b.x2 for b in boxes), default=1000.0)
    max_inset = max(2.0, width_ref * 0.004)
    max_cross = max(4.0, width_ref * 0.008)
    trimmed: list[tuple[float, float]] = []
    for box in boxes:
        inset = min(box.width * 0.025, max_inset)
        if box.x2 - box.x1 > 2.0 * inset:
            trimmed.append((box.x1 + inset, box.x2 - inset))
        else:
            trimmed.append((box.x1, box.x2))
    return _find_best_x_split(
        boxes,
        trimmed,
        merge_tolerance=0.0,
        min_gap=x_gap_tolerance,
        max_cross=max_cross,
    )


def _split_y_bands_preserving_columns(
    boxes: Sequence[LayoutBox],
    x_gap_tolerance: float,
    y_gap_tolerance: float,
    page_width: float | None = None,
) -> list[list[LayoutBox]]:
    """Kutuları yatay Y-bantlarına ayırırken bitişik çok sütunlu blokları bütün tutar."""
    y_bands = _merge_intervals([(b.y1, b.y2) for b in boxes], y_gap_tolerance)
    if len(y_bands) <= 1:
        return [list(boxes)]

    raw_groups: list[list[LayoutBox]] = [[] for _ in y_bands]
    for box in boxes:
        cy = (box.y1 + box.y2) / 2.0
        for idx, (band_start, band_end) in enumerate(y_bands):
            if band_start - y_gap_tolerance <= cy <= band_end + y_gap_tolerance:
                raw_groups[idx].append(box)
                break
    raw_groups = [g for g in raw_groups if g]
    if len(raw_groups) <= 1:
        return raw_groups

    merged_groups: list[list[LayoutBox]] = [raw_groups[0]]
    for nxt in raw_groups[1:]:
        candidate = merged_groups[-1] + nxt
        if _binary_split_largest_x_gap(candidate, x_gap_tolerance, page_width) is not None:
            merged_groups[-1] = candidate
        else:
            merged_groups.append(nxt)
    return merged_groups


def sort_reading_order_xy_cut(
    boxes: Sequence[LayoutBox],
    page_width: float,
    page_height: float,
    x_gap_ratio: float = 0.005,
    y_gap_ratio: float = 0.005,
) -> list[LayoutBox]:
    """Kutuları sütun-duyarlı Recursive XY-Cut algoritmasıyla okuma sırasına dizer."""
    if len(boxes) <= 1:
        return list(boxes)

    x_gap_tol = max(2.0, page_width * x_gap_ratio)
    y_gap_tol = max(2.0, page_height * y_gap_ratio)

    def _recurse(group: list[LayoutBox]) -> list[LayoutBox]:
        if len(group) <= 1:
            return group

        x_split = _binary_split_largest_x_gap(group, x_gap_tol, page_width)
        if x_split is not None:
            left, right = x_split
            return _recurse(left) + _recurse(right)

        y_groups = _split_y_bands_preserving_columns(group, x_gap_tol, y_gap_tol, page_width)
        if len(y_groups) > 1:
            result: list[LayoutBox] = []
            for sub in y_groups:
                result.extend(_recurse(sub))
            return result

        # Hafif kutu taşmaları kesimi engellerse en üstteki öğeyi ayırıp devam et
        ordered = sorted(group, key=lambda b: (round(b.y1 / max(4.0, y_gap_tol)), b.x1))
        head, tail = ordered[0], ordered[1:]
        return [head] + _recurse(tail)

    return _recurse(list(boxes))


def _format_table_as_markdown(rows: Sequence[Sequence[object]]) -> str:
    """Tablo hücrelerini temizleyip AskDocs standardında Markdown tablosuna dönüştürür."""
    cleaned_rows: list[list[str]] = []
    for row in rows:
        cleaned_cells = [
            " ".join(str(cell if cell is not None else "").split()).replace("|", "\\|")
            for cell in row
        ]
        if any(cleaned_cells):
            cleaned_rows.append(cleaned_cells)

    if len(cleaned_rows) < 2:
        return ""

    col_count = max(len(row) for row in cleaned_rows)
    padded_rows = [row + [""] * (col_count - len(row)) for row in cleaned_rows]
    active_cols = [col for col in range(col_count) if any(row[col] for row in padded_rows)]
    if len(active_cols) < 2:
        return ""

    projected = [[row[col] for col in active_cols] for row in padded_rows]
    if sum(1 for cell in projected[0] if cell) < 2:
        return ""

    header = "| " + " | ".join(projected[0]) + " |"
    divider = "| " + " | ".join("---" for _ in active_cols) + " |"
    body = ["| " + " | ".join(row) + " |" for row in projected[1:]]
    return "\n".join([header, divider, *body])


def _extract_page_tables_with_bbox(
    page: Any,
    scale_x: float,
    scale_y: float,
) -> list[ExtractedTable]:
    """PyMuPDF `find_tables()` çıktısını koordinatlarıyla birlikte fail-open olarak alır."""
    find_tables_fn = getattr(page, "find_tables", None)
    if not callable(find_tables_fn):
        return []

    try:
        finder = find_tables_fn()
        raw_tables = getattr(finder, "tables", finder) or ()
        extracted: list[ExtractedTable] = []
        for table in raw_tables:
            bbox = getattr(table, "bbox", None)
            extract_fn = getattr(table, "extract", None)
            if not bbox or len(bbox) != 4 or not callable(extract_fn):
                continue
            rows = extract_fn()
            if not isinstance(rows, Sequence):
                continue
            md = _format_table_as_markdown(rows)
            if md:
                extracted.append(
                    ExtractedTable(
                        x1=float(bbox[0]) * scale_x,
                        y1=float(bbox[1]) * scale_y,
                        x2=float(bbox[2]) * scale_x,
                        y2=float(bbox[3]) * scale_y,
                        markdown=md,
                    )
                )
        return extracted
    except Exception:
        return []


def _extract_spans_from_page(
    page: Any,
    scale_x: float,
    scale_y: float,
) -> list[TextSpan]:
    """Açık bir PyMuPDF sayfa nesnesinden satır düzeyinde TextSpan listesi çıkarır."""
    spans: list[TextSpan] = []
    text_dict = page.get_text("dict")
    for block in text_dict.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            line_spans = line.get("spans", [])
            if not line_spans:
                continue
            line_text = "".join(str(s.get("text", "")) for s in line_spans).strip()
            if not line_text:
                continue
            bbox = line.get("bbox")
            if not bbox or len(bbox) != 4:
                continue
            avg_font = sum(float(s.get("size", 0.0)) for s in line_spans) / len(line_spans)
            spans.append(
                TextSpan(
                    x1=float(bbox[0]) * scale_x,
                    y1=float(bbox[1]) * scale_y,
                    x2=float(bbox[2]) * scale_x,
                    y2=float(bbox[3]) * scale_y,
                    text=line_text,
                    font_size=avg_font,
                )
            )
    return spans


def extract_pymupdf_spans(
    pdf_bytes: bytes,
    page_index: int = 0,
    target_size: tuple[int, int] | None = None,
) -> tuple[list[TextSpan], tuple[int, int]]:
    """PDF baytlarından satır düzeyinde TextSpan listesi ve ölçekli boyut döndürür."""
    import fitz

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        page = doc[page_index]
        page_w, page_h = float(page.rect.width), float(page.rect.height)
        if target_size is None:
            img_w, img_h = int(round(page_w)), int(round(page_h))
        else:
            img_w, img_h = int(target_size[0]), int(target_size[1])

        scale_x = img_w / page_w if page_w > 0 else 1.0
        scale_y = img_h / page_h if page_h > 0 else 1.0
        spans = _extract_spans_from_page(page, scale_x, scale_y)
        return spans, (img_w, img_h)
    finally:
        doc.close()


def _span_matches_box(span: TextSpan, box: LayoutBox) -> float:
    """Bir metin satırının ilgili layout kutusu içindeki kapsanma oranını hesaplar."""
    if span.area <= 0.0:
        cx, cy = span.center
        return 1.0 if (box.x1 <= cx <= box.x2 and box.y1 <= cy <= box.y2) else 0.0
    return box_intersection_area(span.xyxy, box.xyxy) / span.area


def _match_table_markdown(
    table_box: LayoutBox,
    tables: Sequence[ExtractedTable],
    used_indices: set[int],
    min_overlap: float = 0.40,
) -> str | None:
    """Tespit edilen `Table` kutusunu PyMuPDF tablosuyla eşleyip çiftlemeyi önler."""
    if not tables or table_box.area <= 0.0:
        return None
    best_idx = -1
    best_score = 0.0
    for idx, tbl in enumerate(tables):
        if idx in used_indices:
            continue
        inter = box_intersection_area(table_box.xyxy, tbl.xyxy)
        tbl_area = max(1e-6, (tbl.x2 - tbl.x1) * (tbl.y2 - tbl.y1))
        overlap = max(inter / table_box.area, inter / tbl_area)
        if overlap >= min_overlap and overlap > best_score:
            best_score = overlap
            best_idx = idx
    if best_idx >= 0:
        used_indices.add(best_idx)
        return tables[best_idx].markdown
    return None


def build_structured_blocks(
    boxes: Sequence[LayoutBox],
    spans: Sequence[TextSpan],
    page_width: float,
    page_height: float,
    noise_labels: Iterable[str] = DEFAULT_NOISE_LABELS,
    min_span_overlap: float = 0.35,
    extracted_tables: Sequence[ExtractedTable] = (),
    initial_section_title: str | None = None,
) -> tuple[list[StructuredBlock], list[TextSpan]]:
    """Gürültüyü eler, okuma sırasını kurar, tabloları eşler ve bölüm başlığı taşır."""
    noise_set = set(noise_labels)
    deduped = deduplicate_boxes(boxes)
    noise_boxes = [b for b in deduped if b.label in noise_set]
    content_boxes = [b for b in deduped if b.label not in noise_set]

    ordered_boxes = sort_reading_order_xy_cut(content_boxes, page_width, page_height)

    box_spans: list[list[TextSpan]] = [[] for _ in ordered_boxes]
    filtered_noise_spans: list[TextSpan] = []
    orphan_spans: list[TextSpan] = []

    for span in spans:
        noise_score = max(
            (_span_matches_box(span, nb) for nb in noise_boxes),
            default=0.0,
        )
        best_idx = -1
        best_key = (0.0, -1)
        for idx, box in enumerate(ordered_boxes):
            score = _span_matches_box(span, box)
            if score >= min_span_overlap:
                key = (round(score, 3), LABEL_PRIORITY.get(box.label, 0))
                if key > best_key:
                    best_key = key
                    best_idx = idx

        if noise_score >= min_span_overlap and noise_score > best_key[0]:
            filtered_noise_spans.append(span)
        elif best_idx >= 0:
            box_spans[best_idx].append(span)
        else:
            orphan_spans.append(span)

    used_table_indices: set[int] = set()
    blocks: list[StructuredBlock] = []
    for box, matched in zip(ordered_boxes, box_spans):
        matched_sorted = sorted(matched, key=lambda s: (round(s.y1 / 4.0), s.x1))
        joined = "\n".join(s.text for s in matched_sorted).strip()
        if box.label == "Table":
            md_table = _match_table_markdown(box, extracted_tables, used_table_indices)
            if md_table:
                joined = md_table
        if not joined and box.label not in {"Picture", "Table", "Formula"}:
            continue
        blocks.append(
            StructuredBlock(
                order_idx=len(blocks),
                label=box.label,
                confidence=box.confidence,
                bbox=box.xyxy,
                text=joined,
                is_orphan=False,
                spans=matched_sorted,
            )
        )

    # Kutu dışında kalan satırları (orphan span) kaybetmek yerine okuma sırasına dahil et
    if orphan_spans:
        for span in orphan_spans:
            blocks.append(
                StructuredBlock(
                    order_idx=len(blocks),
                    label="Text",
                    confidence=0.0,
                    bbox=span.xyxy,
                    text=span.text,
                    is_orphan=True,
                    spans=[span],
                )
            )
        proxy_boxes = [
            LayoutBox(
                x1=blk.bbox[0],
                y1=blk.bbox[1],
                x2=blk.bbox[2],
                y2=blk.bbox[3],
                class_id=idx,
                label=blk.label,
                confidence=blk.confidence,
            )
            for idx, blk in enumerate(blocks)
        ]
        reordered_proxies = sort_reading_order_xy_cut(proxy_boxes, page_width, page_height)
        blocks = [blocks[proxy.class_id] for proxy in reordered_proxies]

    # AskDocs Qdrant metadata'sı için son görülen Title / Section-header bilgisini bloklara işle
    active_section = initial_section_title
    for idx, blk in enumerate(blocks):
        blk.order_idx = idx
        if blk.label in {"Title", "Section-header"} and blk.text.strip():
            active_section = " ".join(blk.text.split())
        blk.section_title = active_section

    return blocks, filtered_noise_spans


def blocks_to_markdown(blocks: Sequence[StructuredBlock]) -> str:
    """Sıralanmış StructuredBlock listesini AskDocs chunking için Markdown metnine çevirir."""
    parts: list[str] = []
    for blk in blocks:
        text = blk.text.strip()
        if blk.label == "Title" and text:
            parts.append(f"# {text}")
        elif blk.label == "Section-header" and text:
            parts.append(f"## {text}")
        elif blk.label == "List-item" and text:
            prefix = "" if text.startswith(("-", "*", "•")) else "- "
            parts.append(f"{prefix}{text}")
        elif blk.label == "Table":
            if text.startswith("| "):
                parts.append(text)
            else:
                parts.append(f"[TABLE]\n{text}" if text else "[TABLE]")
        elif blk.label == "Formula":
            parts.append(f"[FORMULA]\n{text}" if text else "[FORMULA]")
        elif blk.label == "Picture":
            parts.append(f"[FIGURE]\n{text}" if text else "[FIGURE]")
        elif blk.label == "Caption" and text:
            parts.append(f"*{text}*")
        elif blk.label == "Footnote" and text:
            parts.append(f"> [Footnote] {text}")
        elif text:
            parts.append(text)
    return "\n\n".join(parts)


# ---------------------------------------------------------------------------
# Saf ONNX Runtime + NumPy Çıkarım Yardımcıları (PyTorch / Ultralytics yok)
# ---------------------------------------------------------------------------

def letterbox_image(
    image: Any,
    target_size: int,
    fill_value: int = 114,
) -> tuple[np.ndarray, float, float, float, int, int]:
    """PIL/NumPy görselini en-boy oranını koruyarak kare tuvale yerleştirir."""
    from PIL import Image

    pil_img = image if isinstance(image, Image.Image) else Image.fromarray(np.asarray(image))
    if pil_img.mode != "RGB":
        pil_img = pil_img.convert("RGB")

    orig_w, orig_h = pil_img.size
    scale = min(target_size / max(1, orig_w), target_size / max(1, orig_h))
    new_w = int(round(orig_w * scale))
    new_h = int(round(orig_h * scale))
    pad_x = (target_size - new_w) / 2.0
    pad_y = (target_size - new_h) / 2.0

    resized = pil_img.resize((new_w, new_h), Image.Resampling.BILINEAR)
    left_pad = max(0, int(round(pad_x - 0.1)))
    top_pad = max(0, int(round(pad_y - 0.1)))
    canvas = Image.new("RGB", (target_size, target_size), (fill_value, fill_value, fill_value))
    canvas.paste(resized, (left_pad, top_pad))

    arr = np.asarray(canvas, dtype=np.float32) / 255.0
    blob = np.transpose(arr, (2, 0, 1))[None, ...]
    return np.ascontiguousarray(blob), scale, float(left_pad), float(top_pad), orig_w, orig_h


def nms_boxes_xyxy(
    boxes: np.ndarray,
    scores: np.ndarray,
    iou_threshold: float,
) -> list[int]:
    """Saf NumPy tabanlı Non-Maximum Suppression (OpenCV/PyTorch gerektirmez)."""
    if len(boxes) == 0:
        return []
    x1 = boxes[:, 0]
    y1 = boxes[:, 1]
    x2 = boxes[:, 2]
    y2 = boxes[:, 3]
    areas = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)
    order = scores.argsort()[::-1]

    keep: list[int] = []
    while order.size > 0:
        i = int(order[0])
        keep.append(i)
        if order.size == 1:
            break
        rest = order[1:]
        xx1 = np.maximum(x1[i], x1[rest])
        yy1 = np.maximum(y1[i], y1[rest])
        xx2 = np.minimum(x2[i], x2[rest])
        yy2 = np.minimum(y2[i], y2[rest])
        inter = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
        union = areas[i] + areas[rest] - inter
        ious = np.divide(inter, union, out=np.zeros_like(inter), where=union > 0.0)
        order = rest[ious <= iou_threshold]
    return keep


def _unscale_xyxy(
    boxes: np.ndarray,
    scale: float,
    pad_x: float,
    pad_y: float,
    orig_w: int,
    orig_h: int,
) -> np.ndarray:
    """Letterbox koordinatlarını orijinal sayfa piksel boyutuna geri döndürür."""
    out = boxes.copy()
    out[:, [0, 2]] = np.clip((out[:, [0, 2]] - pad_x) / scale, 0.0, float(orig_w))
    out[:, [1, 3]] = np.clip((out[:, [1, 3]] - pad_y) / scale, 0.0, float(orig_h))
    return out


def decode_onnx_detections(
    raw_output: np.ndarray,
    *,
    imgsz: int,
    scale: float,
    pad_x: float,
    pad_y: float,
    orig_w: int,
    orig_h: int,
    conf: float,
    iou: float,
    class_names: Sequence[str] = DOCLAYNET_CLASSES,
    is_rtdetr: bool = False,
    rtdetr_end2end: bool = False,
) -> list[LayoutBox]:
    """YOLO11 `[1, 4+C, N]` veya RT-DETR `[1, Q, 6/4+C]` ONNX çıktısını çözer."""
    nc = len(class_names)
    arr = np.squeeze(raw_output, axis=0) if raw_output.ndim == 3 else raw_output
    if arr.ndim != 2:
        return []

    # YOLO11 çıktısı (4+C, N) şeklindedir; satır bazlı işlem için transpoze et
    if not is_rtdetr and arr.shape[0] == 4 + nc and arr.shape[1] != 4 + nc:
        preds = arr.T
    else:
        preds = arr

    if preds.shape[1] == 6 and is_rtdetr:
        # Ultralytics RT-DETR (1, 300, 6): varsayılan (end2end=False) -> [cx, cy, w, h, score, cls]
        mask = preds[:, 4] >= conf
        filtered = preds[mask]
        if len(filtered) == 0:
            return []
        coords = filtered[:, :4].copy()
        if float(coords.max()) <= 2.0:
            coords *= float(imgsz)
        if rtdetr_end2end:
            xyxy = coords
        else:
            cx, cy, bw, bh = coords[:, 0], coords[:, 1], coords[:, 2], coords[:, 3]
            xyxy = np.column_stack(
                [cx - bw / 2.0, cy - bh / 2.0, cx + bw / 2.0, cy + bh / 2.0]
            )
        xyxy = _unscale_xyxy(xyxy, scale, pad_x, pad_y, orig_w, orig_h)
        scores = filtered[:, 4]
        cls_ids = filtered[:, 5].astype(int)
    else:
        if preds.shape[1] < 4 + nc:
            return []
        coords = preds[:, :4].copy()
        cls_scores = preds[:, 4 : 4 + nc]
        if is_rtdetr and (float(cls_scores.min()) < 0.0 or float(cls_scores.max()) > 1.0):
            cls_scores = 1.0 / (1.0 + np.exp(-np.clip(cls_scores, -50.0, 50.0)))

        cls_ids = np.argmax(cls_scores, axis=1)
        scores = cls_scores[np.arange(len(cls_scores)), cls_ids]
        mask = scores >= conf
        if not np.any(mask):
            return []

        coords = coords[mask]
        scores = scores[mask]
        cls_ids = cls_ids[mask]

        # RT-DETR kutuları [0, 1] normalize iken YOLO11 [0, imgsz] piksel uzayındadır
        if is_rtdetr or float(coords.max()) <= 2.0:
            coords *= float(imgsz)

        cx, cy, bw, bh = coords[:, 0], coords[:, 1], coords[:, 2], coords[:, 3]
        xyxy = np.column_stack([cx - bw / 2.0, cy - bh / 2.0, cx + bw / 2.0, cy + bh / 2.0])
        xyxy = _unscale_xyxy(xyxy, scale, pad_x, pad_y, orig_w, orig_h)

        # Sınıf bazlı NMS uygula (RT-DETR hariç)
        if not is_rtdetr:
            kept_indices: list[int] = []
            for cid in np.unique(cls_ids):
                cid_idx = np.where(cls_ids == cid)[0]
                sel = nms_boxes_xyxy(xyxy[cid_idx], scores[cid_idx], iou_threshold=iou)
                kept_indices.extend(int(cid_idx[s]) for s in sel)
            kept_indices.sort(key=lambda idx: float(scores[idx]), reverse=True)
            xyxy = xyxy[kept_indices]
            scores = scores[kept_indices]
            cls_ids = cls_ids[kept_indices]

    boxes: list[LayoutBox] = []
    for box_vals, cid_raw, score in zip(xyxy, cls_ids, scores):
        cid = int(cid_raw)
        label = class_names[cid] if 0 <= cid < nc else f"class_{cid}"
        boxes.append(
            LayoutBox(
                x1=float(box_vals[0]),
                y1=float(box_vals[1]),
                x2=float(box_vals[2]),
                y2=float(box_vals[3]),
                class_id=cid,
                label=label,
                confidence=float(score),
            )
        )
    return boxes


class DocumentLayoutExtractor:
    """Saf ONNX Runtime veya Ultralytics (.pt) destekli PDF sayfa düzeni çıkarıcısı."""

    def __init__(
        self,
        model_path: str | Path,
        imgsz: int = 1024,
        conf: float = 0.25,
        iou: float = 0.50,
        noise_labels: Iterable[str] = DEFAULT_NOISE_LABELS,
        use_rtdetr: bool = False,
        backend: str = "auto",
        providers: Sequence[str] = ("CPUExecutionProvider",),
    ) -> None:
        self.model_path = str(model_path)
        self.imgsz = imgsz
        self.conf = conf
        self.iou = iou
        self.noise_labels = frozenset(noise_labels)
        self.use_rtdetr = use_rtdetr
        self.providers = tuple(providers)
        if backend == "auto":
            self.backend = "onnx" if self.model_path.lower().endswith(".onnx") else "ultralytics"
        else:
            self.backend = backend
        self._model: Any = None
        self._onnx_input_name: str = ""
        self._rtdetr_end2end: bool = False

    def _load_model(self) -> Any:
        if self._model is not None:
            return self._model
        if self.backend == "onnx":
            import onnxruntime as ort

            sess = ort.InferenceSession(self.model_path, providers=list(self.providers))
            self._onnx_input_name = sess.get_inputs()[0].name
            meta_map = getattr(sess.get_modelmeta(), "custom_metadata_map", {}) or {}
            self._rtdetr_end2end = str(meta_map.get("end2end", "")).lower() == "true"
            self._model = sess
        else:
            from ultralytics import RTDETR, YOLO

            if self.use_rtdetr:
                self._model = RTDETR(self.model_path)
            else:
                self._model = YOLO(self.model_path, task="detect")
        return self._model

    def detect_image(self, image: Any) -> list[LayoutBox]:
        """Tek bir sayfa görüntüsü üzerinde layout kutularını tespit eder."""
        model = self._load_model()
        if self.backend == "onnx":
            blob, scale, pad_x, pad_y, orig_w, orig_h = letterbox_image(image, self.imgsz)
            raw_out = model.run(None, {self._onnx_input_name: blob})[0]
            return decode_onnx_detections(
                raw_out,
                imgsz=self.imgsz,
                scale=scale,
                pad_x=pad_x,
                pad_y=pad_y,
                orig_w=orig_w,
                orig_h=orig_h,
                conf=self.conf,
                iou=self.iou,
                is_rtdetr=self.use_rtdetr,
                rtdetr_end2end=self._rtdetr_end2end,
            )

        results = model.predict(
            source=image,
            imgsz=self.imgsz,
            conf=self.conf,
            iou=self.iou,
            verbose=False,
        )
        boxes: list[LayoutBox] = []
        if not results or results[0].boxes is None:
            return boxes
        res_boxes = results[0].boxes
        xyxy = res_boxes.xyxy.cpu().tolist()
        cls_ids = res_boxes.cls.cpu().tolist()
        confs = res_boxes.conf.cpu().tolist()
        for coords, cid_raw, score in zip(xyxy, cls_ids, confs):
            cid = int(cid_raw)
            label = (
                DOCLAYNET_CLASSES[cid]
                if 0 <= cid < len(DOCLAYNET_CLASSES)
                else f"class_{cid}"
            )
            boxes.append(
                LayoutBox(
                    x1=float(coords[0]),
                    y1=float(coords[1]),
                    x2=float(coords[2]),
                    y2=float(coords[3]),
                    class_id=cid,
                    label=label,
                    confidence=float(score),
                )
            )
        return boxes

    def _extract_loaded_page(
        self,
        page: Any,
        *,
        page_number: int,
        dpi: int = 150,
        initial_section_title: str | None = None,
        fail_open: bool = True,
    ) -> ExtractedPageResult:
        """Açık bir PyMuPDF sayfasını işler; fail_open=True iken hatada ham metne düşer."""
        from PIL import Image

        page_w = float(page.rect.width)
        page_h = float(page.rect.height)
        pix = page.get_pixmap(dpi=dpi)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        scale_x = img.width / page_w if page_w > 0 else 1.0
        scale_y = img.height / page_h if page_h > 0 else 1.0

        try:
            spans = _extract_spans_from_page(page, scale_x, scale_y)
            extracted_tables = _extract_page_tables_with_bbox(page, scale_x, scale_y)
            detected = self.detect_image(img)
            blocks, noise_spans = build_structured_blocks(
                detected,
                spans,
                page_width=float(img.width),
                page_height=float(img.height),
                noise_labels=self.noise_labels,
                extracted_tables=extracted_tables,
                initial_section_title=initial_section_title,
            )
            return ExtractedPageResult(
                page_number=page_number,
                image=img,
                raw_boxes=detected,
                blocks=blocks,
                filtered_noise_spans=noise_spans,
                markdown=blocks_to_markdown(blocks),
                used_fallback=False,
            )
        except Exception:
            if not fail_open:
                raise
            raw_text = str(page.get_text("text")).strip()
            fallback_blocks = (
                [
                    StructuredBlock(
                        order_idx=0,
                        label="Text",
                        confidence=0.0,
                        bbox=(0.0, 0.0, float(img.width), float(img.height)),
                        text=raw_text,
                        section_title=initial_section_title,
                        is_orphan=True,
                    )
                ]
                if raw_text
                else []
            )
            return ExtractedPageResult(
                page_number=page_number,
                image=img,
                raw_boxes=[],
                blocks=fallback_blocks,
                filtered_noise_spans=[],
                markdown=raw_text,
                used_fallback=True,
            )

    @staticmethod
    def _open_pdf_document(source: bytes | str | Path) -> Any:
        """Bellek baytları veya dosya yolundan PyMuPDF belgesi açar."""
        import fitz

        if isinstance(source, (bytes, bytearray)):
            return fitz.open(stream=bytes(source), filetype="pdf")
        return fitz.open(source)

    def extract_pdf_page(
        self,
        pdf_bytes: bytes | str | Path,
        page_index: int = 0,
        dpi: int = 150,
        fail_open: bool = True,
    ) -> ExtractedPageResult:
        """Tek bir PDF sayfasını render eder, layout tespit eder ve Markdown üretir."""
        doc = self._open_pdf_document(pdf_bytes)
        try:
            page = doc[page_index]
            return self._extract_loaded_page(
                page,
                page_number=page_index + 1,
                dpi=dpi,
                fail_open=fail_open,
            )
        finally:
            doc.close()

    def iter_pdf_pages(
        self,
        source: bytes | str | Path,
        dpi: int = 150,
        fail_open: bool = True,
    ) -> Iterator[ExtractedPageResult]:
        """AskDocs akışıyla uyumlu şekilde PDF'i belleği şişirmeden sayfa sayfa işler."""
        doc = self._open_pdf_document(source)
        active_section: str | None = None
        try:
            for idx in range(len(doc)):
                page = doc.load_page(idx)
                result = self._extract_loaded_page(
                    page,
                    page_number=idx + 1,
                    dpi=dpi,
                    initial_section_title=active_section,
                    fail_open=fail_open,
                )
                if result.blocks and result.blocks[-1].section_title:
                    active_section = result.blocks[-1].section_title
                yield result
        finally:
            doc.close()
