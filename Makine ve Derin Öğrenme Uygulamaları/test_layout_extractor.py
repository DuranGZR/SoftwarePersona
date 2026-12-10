"""layout_extractor modülü için birim testler (dedup, XY-Cut, tablo tekilleştirme, ONNX decode)."""

from __future__ import annotations

import unittest

import numpy as np
from PIL import Image

from layout_extractor import (
    DOCLAYNET_CLASSES,
    ExtractedTable,
    LayoutBox,
    TextSpan,
    blocks_to_markdown,
    build_structured_blocks,
    decode_onnx_detections,
    deduplicate_boxes,
    letterbox_image,
    nms_boxes_xyxy,
    sort_reading_order_xy_cut,
)


class TestLayoutExtractor(unittest.TestCase):
    def test_deduplicate_removes_cross_class_overlap_and_table_inner_text(self) -> None:
        boxes = [
            LayoutBox(100, 100, 500, 200, class_id=9, label="Text", confidence=0.88),
            LayoutBox(102, 102, 498, 198, class_id=3, label="List-item", confidence=0.61),
            LayoutBox(100, 250, 900, 600, class_id=8, label="Table", confidence=0.85),
            LayoutBox(120, 280, 450, 320, class_id=9, label="Text", confidence=0.90),
        ]
        deduped = deduplicate_boxes(boxes)
        labels = [b.label for b in deduped]
        self.assertEqual(labels.count("Text"), 1)
        self.assertEqual(labels.count("List-item"), 0)
        self.assertEqual(labels.count("Table"), 1)

    def test_xy_cut_two_column_with_spanning_title_and_aligned_gaps(self) -> None:
        title = LayoutBox(50, 50, 950, 140, class_id=10, label="Title", confidence=0.95)
        left_1 = LayoutBox(50, 155, 470, 420, class_id=9, label="Text", confidence=0.90)
        left_2 = LayoutBox(50, 460, 470, 850, class_id=9, label="Text", confidence=0.90)
        right_1 = LayoutBox(530, 155, 950, 420, class_id=7, label="Section-header", confidence=0.90)
        right_2 = LayoutBox(530, 460, 950, 850, class_id=9, label="Text", confidence=0.90)

        shuffled = [right_2, left_2, title, right_1, left_1]
        ordered = sort_reading_order_xy_cut(shuffled, page_width=1000, page_height=1000)
        self.assertEqual(ordered, [title, left_1, left_2, right_1, right_2])

    def test_xy_cut_spanning_table_between_columns(self) -> None:
        top_left = LayoutBox(50, 50, 470, 250, class_id=9, label="Text")
        top_right = LayoutBox(530, 50, 950, 250, class_id=9, label="Text")
        mid_table = LayoutBox(50, 300, 950, 550, class_id=8, label="Table")
        bot_left = LayoutBox(50, 600, 470, 900, class_id=9, label="Text")
        bot_right = LayoutBox(530, 600, 950, 900, class_id=9, label="Text")

        ordered = sort_reading_order_xy_cut(
            [bot_right, mid_table, top_right, bot_left, top_left],
            page_width=1000,
            page_height=1000,
        )
        self.assertEqual(ordered, [top_left, top_right, mid_table, bot_left, bot_right])

    def test_xy_cut_dense_financial_two_column_narrow_gutter_and_jitter(self) -> None:
        # Gerçek NYSE_HNI_2003 iki sütunlu finansal rapor geometrisi (~12 px boşluk + ±3 px kutu payı)
        left_boxes = [
            LayoutBox(113.0, 142.0, 215.0, 154.0, 7, "Section-header", 0.90),
            LayoutBox(111.0, 186.0, 509.0, 285.0, 8, "Table", 0.92),
            LayoutBox(114.0, 302.0, 506.0, 333.0, 9, "Text", 0.91),
            LayoutBox(113.0, 346.0, 511.0, 481.0, 8, "Table", 0.93),
            LayoutBox(113.0, 598.0, 512.0, 931.0, 8, "Table", 0.94),
        ]
        right_boxes = [
            LayoutBox(522.0, 142.0, 853.0, 154.0, 7, "Section-header", 0.90),
            LayoutBox(517.0, 168.0, 913.0, 261.0, 8, "Table", 0.92),
            LayoutBox(521.0, 278.0, 914.0, 367.0, 9, "Text", 0.91),
            LayoutBox(518.0, 434.0, 914.0, 593.0, 8, "Table", 0.93),
            LayoutBox(520.0, 790.0, 914.0, 898.0, 8, "Table", 0.94),
        ]
        interleaved = [
            right_boxes[0], left_boxes[0],
            right_boxes[2], left_boxes[1],
            right_boxes[1], left_boxes[3],
            right_boxes[4], left_boxes[2],
            right_boxes[3], left_boxes[4],
        ]
        ordered = sort_reading_order_xy_cut(interleaved, page_width=1025.0, page_height=1025.0)
        self.assertEqual(ordered, left_boxes + right_boxes)

    def test_build_structured_blocks_filters_noise_tracks_section_and_dedups_tables(self) -> None:
        boxes = [
            LayoutBox(50, 10, 950, 45, class_id=5, label="Page-header", confidence=0.95),
            LayoutBox(50, 80, 950, 150, class_id=10, label="Title", confidence=0.96),
            LayoutBox(50, 180, 470, 340, class_id=9, label="Text", confidence=0.90),
            LayoutBox(530, 180, 950, 300, class_id=7, label="Section-header", confidence=0.92),
            LayoutBox(530, 320, 950, 620, class_id=8, label="Table", confidence=0.91),
            LayoutBox(50, 940, 950, 990, class_id=4, label="Page-footer", confidence=0.94),
        ]
        spans = [
            TextSpan(60, 15, 300, 40, "Journal Header 2026"),
            TextSpan(60, 90, 600, 135, "Main Paper Title"),
            TextSpan(60, 200, 420, 230, "Left column paragraph."),
            TextSpan(60, 380, 420, 410, "Orphan missed line."),
            TextSpan(540, 200, 900, 240, "2. Experimental Results"),
            TextSpan(545, 350, 920, 380, "Model mAP"),
            TextSpan(545, 400, 920, 430, "YOLO11 0.81"),
            TextSpan(450, 950, 550, 980, "Page 12"),
        ]
        extracted_tables = [
            ExtractedTable(532, 322, 948, 618, "| Model | mAP |\n| --- | --- |\n| YOLO11 | 0.81 |"),
        ]
        blocks, noise = build_structured_blocks(
            boxes,
            spans,
            page_width=1000,
            page_height=1000,
            extracted_tables=extracted_tables,
        )

        self.assertEqual([s.text for s in noise], ["Journal Header 2026", "Page 12"])
        self.assertEqual(
            [b.text for b in blocks],
            [
                "Main Paper Title",
                "Left column paragraph.",
                "Orphan missed line.",
                "2. Experimental Results",
                "| Model | mAP |\n| --- | --- |\n| YOLO11 | 0.81 |",
            ],
        )
        self.assertEqual(blocks[1].section_title, "Main Paper Title")
        self.assertEqual(blocks[4].section_title, "2. Experimental Results")
        self.assertTrue(blocks[2].is_orphan)

        md = blocks_to_markdown(blocks)
        self.assertIn("## 2. Experimental Results", md)
        self.assertIn("| YOLO11 | 0.81 |", md)
        self.assertNotIn("Model mAP", md)
        self.assertNotIn("Journal Header 2026", md)

    def test_letterbox_and_decode_yolo_and_rtdetr_onnx(self) -> None:
        img = Image.new("RGB", (800, 1000), color=(255, 255, 255))
        blob, scale, pad_x, pad_y, orig_w, orig_h = letterbox_image(img, target_size=640)
        self.assertEqual(blob.shape, (1, 3, 640, 640))
        self.assertEqual((orig_w, orig_h), (800, 1000))
        self.assertAlmostEqual(scale, 0.64, places=4)

        # YOLO11 formatı [1, 4+11, 2]: aynı sınıftan örtüşen 2 kutu -> NMS ile 1'e düşmeli
        nc = len(DOCLAYNET_CLASSES)
        yolo_raw = np.zeros((1, 4 + nc, 2), dtype=np.float32)
        cx_lb = 400.0 * scale + pad_x
        cy_lb = 500.0 * scale + pad_y
        w_lb = 200.0 * scale
        h_lb = 100.0 * scale
        yolo_raw[0, 0:4, 0] = [cx_lb, cy_lb, w_lb, h_lb]
        yolo_raw[0, 4 + 8, 0] = 0.90  # Table
        yolo_raw[0, 0:4, 1] = [cx_lb + 2.0, cy_lb + 2.0, w_lb, h_lb]
        yolo_raw[0, 4 + 8, 1] = 0.60

        yolo_boxes = decode_onnx_detections(
            yolo_raw,
            imgsz=640,
            scale=scale,
            pad_x=pad_x,
            pad_y=pad_y,
            orig_w=orig_w,
            orig_h=orig_h,
            conf=0.25,
            iou=0.50,
            is_rtdetr=False,
        )
        self.assertEqual(len(yolo_boxes), 1)
        self.assertEqual(yolo_boxes[0].label, "Table")
        self.assertAlmostEqual(yolo_boxes[0].x1, 300.0, delta=2.0)
        self.assertAlmostEqual(yolo_boxes[0].y2, 550.0, delta=2.0)

        # RT-DETR formatı [1, 3, 4+11] (normalize [0,1] koordinatlar)
        rtdetr_raw = np.zeros((1, 3, 4 + nc), dtype=np.float32)
        rtdetr_raw[0, 0, 0:4] = [cx_lb / 640.0, cy_lb / 640.0, w_lb / 640.0, h_lb / 640.0]
        rtdetr_raw[0, 0, 4 + 10] = 0.88  # Title
        rtdetr_boxes = decode_onnx_detections(
            rtdetr_raw,
            imgsz=640,
            scale=scale,
            pad_x=pad_x,
            pad_y=pad_y,
            orig_w=orig_w,
            orig_h=orig_h,
            conf=0.25,
            iou=0.50,
            is_rtdetr=True,
        )
        self.assertEqual(len(rtdetr_boxes), 1)
        self.assertEqual(rtdetr_boxes[0].label, "Title")
        self.assertAlmostEqual(rtdetr_boxes[0].x1, 300.0, delta=2.0)

        # Ultralytics varsayılan RT-DETR ONNX export formatı [1, Q, 6]: [cx, cy, w, h, conf, cls]
        rtdetr_6 = np.zeros((1, 4, 6), dtype=np.float32)
        rtdetr_6[0, 0] = [cx_lb / 640.0, cy_lb / 640.0, w_lb / 640.0, h_lb / 640.0, 0.91, 8.0]
        rtdetr_6_boxes = decode_onnx_detections(
            rtdetr_6,
            imgsz=640,
            scale=scale,
            pad_x=pad_x,
            pad_y=pad_y,
            orig_w=orig_w,
            orig_h=orig_h,
            conf=0.25,
            iou=0.50,
            is_rtdetr=True,
            rtdetr_end2end=False,
        )
        self.assertEqual(len(rtdetr_6_boxes), 1)
        self.assertEqual(rtdetr_6_boxes[0].label, "Table")
        self.assertAlmostEqual(rtdetr_6_boxes[0].x1, 300.0, delta=2.0)
        self.assertAlmostEqual(rtdetr_6_boxes[0].x2, 500.0, delta=2.0)

    def test_nms_boxes_xyxy_keeps_non_overlapping(self) -> None:
        boxes = np.array([[0, 0, 10, 10], [1, 1, 10, 10], [50, 50, 70, 70]], dtype=np.float32)
        scores = np.array([0.9, 0.7, 0.8], dtype=np.float32)
        kept = nms_boxes_xyxy(boxes, scores, iou_threshold=0.5)
        self.assertEqual(kept, [0, 2])


if __name__ == "__main__":
    unittest.main()
