import numpy as np
import pytest

from src.core import magic_cube as mc
from src.core.solvers import SOLVERS, _order_crossover


def naive_objective(flat):
    """Independent, loop-based reference implementation over a 3D array."""
    c = np.asarray(flat).reshape(5, 5, 5)  # c[k, j, i]
    M, r = 315, range(5)
    lines = []
    for a in r:
        for b in r:
            lines += [c[a, b, :].sum(), c[a, :, b].sum(), c[:, a, b].sum()]
    for t in r:
        lines += [sum(c[t, s, s] for s in r), sum(c[t, s, 4 - s] for s in r),
                  sum(c[s, t, s] for s in r), sum(c[s, t, 4 - s] for s in r),
                  sum(c[s, s, t] for s in r), sum(c[s, 4 - s, t] for s in r)]
    lines += [sum(c[s, s, s] for s in r), sum(c[s, s, 4 - s] for s in r),
              sum(c[s, 4 - s, s] for s in r), sum(c[4 - s, s, s] for s in r)]
    assert len(lines) == 109
    return int(sum(abs(x - M) for x in lines))


def test_lines_shape_and_coverage():
    assert mc.LINES.shape == (109, 5)
    assert len({tuple(sorted(line)) for line in mc.LINES.tolist()}) == 109
    assert mc.MAGIC_NUMBER == 315


@pytest.mark.parametrize("seed", range(5))
def test_objective_matches_reference(seed):
    cube = mc.random_cube(np.random.default_rng(seed))
    assert mc.objective(cube) == naive_objective(cube)
    assert mc.objective_batch(cube[None, :])[0] == naive_objective(cube)


def test_legacy_magiccube_fitness_matches():
    from src.cube.Magiccube import MagicCube

    cube = mc.random_cube(np.random.default_rng(7))
    assert MagicCube().fitness(cube.reshape(5, 5, 5)) == mc.objective(cube)


def test_swap_scores_match_full_recompute():
    rng = np.random.default_rng(1)
    cube = mc.random_cube(rng)
    sums = mc.line_sums(cube)
    scores = mc.all_swap_scores(cube, sums)
    for k in rng.choice(len(scores), size=50, replace=False):
        a, b = mc.PAIR_A[k], mc.PAIR_B[k]
        swapped = cube.copy()
        swapped[a], swapped[b] = swapped[b], swapped[a]
        assert scores[k] == mc.objective(swapped)
        assert np.array_equal(mc.swapped_sums(cube, sums, a, b), mc.line_sums(swapped))


def test_order_crossover_is_permutation():
    rng = np.random.default_rng(2)
    p1, p2 = mc.random_cube(rng), mc.random_cube(rng)
    child = _order_crossover(p1, p2, 10, 60)
    assert sorted(child.tolist()) == list(range(1, 126))
    assert np.array_equal(child[10:61], p1[10:61])


SMALL = {
    "hill_climbing": dict(max_iterations=30),
    "simulated_annealing": dict(max_iterations=3000, cooling_rate=0.999),
    "genetic": dict(population_size=20, generations=20),
}


@pytest.mark.parametrize("name", SOLVERS)
def test_solver_improves_and_is_deterministic(name):
    def run():
        events = list(SOLVERS[name](seed=42, **SMALL[name]))
        return events[0], events[-1]

    init, done = run()
    assert init["type"] == "init" and done["type"] == "done"
    assert done["final_score"] <= init["score"]
    assert done["final_score"] == mc.objective(np.array(done["cube"]))
    assert sorted(done["cube"]) == list(range(1, 126))
    assert run()[1]["final_score"] == done["final_score"]
