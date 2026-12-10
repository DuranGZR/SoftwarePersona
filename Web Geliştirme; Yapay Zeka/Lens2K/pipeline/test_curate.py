"""Unit tests for Lens2K pipeline Bayesian rating and center-spiral slot allocation."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from curate_top_2000 import (  # noqa: E402
    GRID_COLS,
    GRID_ROWS,
    TOTAL_SLOTS,
    assign_spiral_slots,
    bayesian_weighted_rating,
    spiral_grid_order,
)


class TestCuratePipeline(unittest.TestCase):
    def test_bayesian_penalizes_low_vote_counts(self) -> None:
        high_votes = bayesian_weighted_rating(8.7, 25000, 7.2, min_votes=2500)
        low_votes = bayesian_weighted_rating(9.2, 500, 7.2, min_votes=2500)
        self.assertGreater(high_votes, low_votes)

    def test_spiral_covers_all_2000_cells_starting_near_center(self) -> None:
        coords = spiral_grid_order()
        self.assertEqual(len(coords), TOTAL_SLOTS)
        self.assertEqual(len(set(coords)), TOTAL_SLOTS)
        first_x, first_y = coords[0]
        self.assertIn(first_x, (39, 40))
        self.assertIn(first_y, (11, 12, 13))

    def test_assign_spiral_slots_orders_by_slot_index(self) -> None:
        dummy = [{"id": i + 1} for i in range(TOTAL_SLOTS)]
        slotted = assign_spiral_slots(dummy)
        self.assertEqual(len(slotted), TOTAL_SLOTS)
        self.assertEqual([m["slot"] for m in slotted], list(range(TOTAL_SLOTS)))
        center_item = next(m for m in slotted if m["rank"] == 1)
        self.assertEqual(center_item["gx"] + center_item["gy"] * GRID_COLS, center_item["slot"])
        self.assertLess(abs(center_item["gx"] - GRID_COLS / 2), 1.5)
        self.assertLess(abs(center_item["gy"] - GRID_ROWS / 2), 1.5)


if __name__ == "__main__":
    unittest.main()
