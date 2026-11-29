"""Diagonal Magic Cube 5x5x5: line definitions and fast objective evaluation.

A cube is stored as a flat array of 125 numbers (a permutation of 1..125).
Flat index of cell (layer k, row j, column i) is ``25*k + 5*j + i``, the same
convention as ``src/cube/gencube.py``.

The objective is the sum over all 109 lines of ``|line_sum - 315|``:
25 rows + 25 columns + 25 pillars + 30 plane diagonals + 4 space diagonals.
A perfect diagonal magic cube has objective 0.
"""

from __future__ import annotations

import numpy as np

N = 5
SIZE = N ** 3
MAGIC_NUMBER = N * (N ** 3 + 1) // 2  # 315


def idx(k: int, j: int, i: int) -> int:
    return N * N * k + N * j + i


def _build_lines() -> tuple[np.ndarray, list[str]]:
    lines: list[list[int]] = []
    kinds: list[str] = []
    r = range(N)
    m = N - 1

    for k in r:
        for j in r:
            lines.append([idx(k, j, i) for i in r]); kinds.append("row")
    for k in r:
        for i in r:
            lines.append([idx(k, j, i) for j in r]); kinds.append("column")
    for j in r:
        for i in r:
            lines.append([idx(k, j, i) for k in r]); kinds.append("pillar")

    for t in r:
        # diagonals of the horizontal layer k = t
        lines.append([idx(t, s, s) for s in r]); kinds.append("plane-diagonal")
        lines.append([idx(t, s, m - s) for s in r]); kinds.append("plane-diagonal")
        # diagonals of the plane j = t
        lines.append([idx(s, t, s) for s in r]); kinds.append("plane-diagonal")
        lines.append([idx(s, t, m - s) for s in r]); kinds.append("plane-diagonal")
        # diagonals of the plane i = t
        lines.append([idx(s, s, t) for s in r]); kinds.append("plane-diagonal")
        lines.append([idx(s, m - s, t) for s in r]); kinds.append("plane-diagonal")

    lines.append([idx(s, s, s) for s in r]); kinds.append("space-diagonal")
    lines.append([idx(s, s, m - s) for s in r]); kinds.append("space-diagonal")
    lines.append([idx(s, m - s, s) for s in r]); kinds.append("space-diagonal")
    lines.append([idx(m - s, s, s) for s in r]); kinds.append("space-diagonal")

    return np.array(lines, dtype=np.int64), kinds


LINES, LINE_KINDS = _build_lines()          # (109, 5)
NUM_LINES = LINES.shape[0]

# MEMBERSHIP[c, l] == 1 when cell c lies on line l.
MEMBERSHIP = np.zeros((SIZE, NUM_LINES), dtype=np.int64)
for _l, _cells in enumerate(LINES):
    MEMBERSHIP[_cells, _l] = 1

# Every unordered pair of cells (a < b): the full swap neighbourhood.
PAIR_A, PAIR_B = np.triu_indices(SIZE, k=1)  # 7750 pairs
# Change in line membership when a value moves between a and b.
_PAIR_DIFF = MEMBERSHIP[PAIR_A] - MEMBERSHIP[PAIR_B]  # (7750, 109)


def random_cube(rng: np.random.Generator) -> np.ndarray:
    return rng.permutation(np.arange(1, SIZE + 1, dtype=np.int64))


def line_sums(flat: np.ndarray) -> np.ndarray:
    return np.asarray(flat, dtype=np.int64)[LINES].sum(axis=1)


def objective(flat: np.ndarray) -> int:
    return int(np.abs(line_sums(flat) - MAGIC_NUMBER).sum())


def objective_batch(population: np.ndarray) -> np.ndarray:
    """Objective of every cube in an (n, 125) array."""
    sums = population[:, LINES].sum(axis=2)
    return np.abs(sums - MAGIC_NUMBER).sum(axis=1)


def swapped_sums(flat: np.ndarray, sums: np.ndarray, a: int, b: int) -> np.ndarray:
    """Line sums after swapping cells a and b, without touching ``flat``."""
    delta = int(flat[b]) - int(flat[a])
    return sums + delta * (MEMBERSHIP[a] - MEMBERSHIP[b])


def all_swap_scores(flat: np.ndarray, sums: np.ndarray) -> np.ndarray:
    """Objective after each of the 7750 possible swaps (aligned with PAIR_A/PAIR_B)."""
    delta = (flat[PAIR_B] - flat[PAIR_A])[:, None]
    new_sums = sums[None, :] + delta * _PAIR_DIFF
    return np.abs(new_sums - MAGIC_NUMBER).sum(axis=1)


def solved_lines(flat: np.ndarray) -> int:
    return int((line_sums(flat) == MAGIC_NUMBER).sum())


def to_3d(flat: np.ndarray) -> np.ndarray:
    return np.asarray(flat).reshape(N, N, N)
