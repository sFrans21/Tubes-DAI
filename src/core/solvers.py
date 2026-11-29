"""Local-search solvers for the 5x5x5 diagonal magic cube.

Every solver is a generator. It yields:

* one ``{"type": "init", ...}`` event with the starting cube,
* one ``{"type": "step", ...}`` event per iteration / generation,
* one final ``{"type": "done", ...}`` event with summary statistics.

``"cube"`` in step events is a reference to the solver's live state array;
consumers that keep it must copy it. Stopping early is done by simply closing
the generator.
"""

from __future__ import annotations

import math
import time
from typing import Iterator

import numpy as np

from .magic_cube import (
    PAIR_A,
    PAIR_B,
    SIZE,
    all_swap_scores,
    line_sums,
    objective,
    objective_batch,
    random_cube,
    solved_lines,
    swapped_sums,
    MAGIC_NUMBER,
)

Event = dict


def _timed_out(start: float, limit: float | None) -> bool:
    return limit is not None and time.perf_counter() - start > limit


def _done(algorithm: str, start: float, initial_score: int, best: np.ndarray,
          best_score: int, iterations: int, reason: str, **extra) -> Event:
    return {
        "type": "done",
        "algorithm": algorithm,
        "reason": reason,
        "initial_score": int(initial_score),
        "final_score": int(best_score),
        "iterations": int(iterations),
        "duration": time.perf_counter() - start,
        "solved_lines": solved_lines(best),
        "cube": best.tolist(),
        **extra,
    }


# --------------------------------------------------------------------------- #
# Steepest-Ascent Hill-Climbing
# --------------------------------------------------------------------------- #
def steepest_hill_climb(max_iterations: int = 1000, max_sideways: int = 0,
                        max_restarts: int = 0, seed: int | None = None,
                        time_limit: float | None = None) -> Iterator[Event]:
    """Evaluates all 7,750 possible swaps each iteration and takes the best one.

    Stops at a local optimum, unless sideways moves (equal score) or random
    restarts are allowed.
    """
    rng = np.random.default_rng(seed)
    start = time.perf_counter()

    cube = random_cube(rng)
    sums = line_sums(cube)
    score = objective(cube)
    initial_score = score
    best, best_score = cube.copy(), score
    yield {"type": "init", "cube": cube.tolist(), "score": score}

    sideways = restarts = 0
    reason = "max_iterations"
    it = 0
    while it < max_iterations:
        if _timed_out(start, time_limit):
            reason = "timeout"
            break
        it += 1
        scores = all_swap_scores(cube, sums)
        k = int(np.argmin(scores))
        cand = int(scores[k])
        a, b = int(PAIR_A[k]), int(PAIR_B[k])

        restarted = False
        if cand < score or (cand == score and sideways < max_sideways):
            if cand == score:
                sideways += 1
            sums = swapped_sums(cube, sums, a, b)
            cube[a], cube[b] = cube[b], cube[a]
            score = cand
            swap = [a, b]
        elif restarts < max_restarts:
            restarts += 1
            sideways = 0
            cube = random_cube(rng)
            sums = line_sums(cube)
            score = objective(cube)
            swap = None
            restarted = True
        else:
            reason = "local_optimum"
            it -= 1
            break

        if score < best_score:
            best, best_score = cube.copy(), score
        yield {"type": "step", "iter": it, "score": score, "best": best_score,
               "swap": swap, "restart": restarted, "cube": cube}
        if score == 0:
            reason = "solved"
            break

    yield _done("hill_climbing", start, initial_score, best, best_score, it, reason,
                sideways_moves=sideways, restarts=restarts)


# --------------------------------------------------------------------------- #
# Simulated Annealing
# --------------------------------------------------------------------------- #
def simulated_annealing(initial_temperature: float = 1000.0, cooling_rate: float = 0.99,
                        temperature_threshold: float = 0.001, stagnation_threshold: int = 50,
                        max_iterations: int = 200_000,
                        seed: int | None = None,
                        time_limit: float | None = None) -> Iterator[Event]:
    """Random swap of two cells; worse moves accepted with probability e^(-dE/T)."""
    rng = np.random.default_rng(seed)
    start = time.perf_counter()

    cube = random_cube(rng)
    sums = line_sums(cube)
    score = objective(cube)
    initial_score = score
    best, best_score = cube.copy(), score
    yield {"type": "init", "cube": cube.tolist(), "score": score}

    T = float(initial_temperature)
    stagnation = stuck = 0
    reason = "temperature"
    it = 0
    while T > temperature_threshold:
        if it >= max_iterations:
            reason = "max_iterations"
            break
        if _timed_out(start, time_limit):
            reason = "timeout"
            break
        it += 1
        a, b = (int(x) for x in rng.choice(SIZE, size=2, replace=False))
        new_sums = swapped_sums(cube, sums, a, b)
        new_score = int(np.abs(new_sums - MAGIC_NUMBER).sum())
        delta = new_score - score

        probability = 1.0
        accepted = False
        if delta < 0:
            accepted = True
            stagnation = 0
        else:
            probability = math.exp(-delta / T)
            accepted = rng.random() < probability
            stagnation += 1
            if stagnation == stagnation_threshold:
                stuck += 1

        if accepted:
            sums = new_sums
            cube[a], cube[b] = cube[b], cube[a]
            score = new_score
            if score < best_score:
                best, best_score = cube.copy(), score

        yield {"type": "step", "iter": it, "score": score, "best": best_score,
               "swap": [a, b] if accepted else None, "temperature": T,
               "probability": probability, "cube": cube}
        if score == 0:
            reason = "solved"
            break
        T *= cooling_rate

    yield _done("simulated_annealing", start, initial_score, best, best_score, it, reason,
                stuck_count=stuck, last_score=int(score), final_temperature=T)


# --------------------------------------------------------------------------- #
# Genetic Algorithm
# --------------------------------------------------------------------------- #
def _order_crossover(p1: np.ndarray, p2: np.ndarray, start: int, end: int) -> np.ndarray:
    """Order crossover (OX), same scheme as ``crossover``/``fill_remaining`` in genetic.py."""
    child = np.empty(SIZE, dtype=np.int64)
    segment = p1[start:end + 1]
    child[start:end + 1] = segment
    in_segment = np.zeros(SIZE + 1, dtype=bool)
    in_segment[segment] = True
    order = np.roll(p2, -(end + 1))
    fill = order[~in_segment[order]]
    positions = np.arange(end + 1, end + 1 + fill.size) % SIZE
    child[positions] = fill
    return child


def _mutate(cube: np.ndarray, rate: float, rng: np.random.Generator) -> None:
    for _ in range(int(rng.integers(1, 4))):
        if rng.random() < rate:
            a, b = rng.choice(SIZE, size=2, replace=False)
            cube[a], cube[b] = cube[b], cube[a]


def genetic_algorithm(population_size: int = 50, generations: int = 1000,
                      mutation_rate: float = 0.05, tournament_size: int = 20,
                      seed: int | None = None,
                      time_limit: float | None = None) -> Iterator[Event]:
    """Tournament selection + order crossover + swap mutation (no elitism, as in genetic.py)."""
    rng = np.random.default_rng(seed)
    start = time.perf_counter()

    population = np.stack([random_cube(rng) for _ in range(population_size)])
    fitness = objective_batch(population)
    initial = population[int(rng.integers(population_size))].copy()
    initial_score = objective(initial)
    k0 = int(np.argmin(fitness))
    best, best_score = population[k0].copy(), int(fitness[k0])
    yield {"type": "init", "cube": initial.tolist(), "score": initial_score}

    t_size = min(tournament_size, population_size)

    def select() -> np.ndarray:
        cand = rng.choice(population_size, size=t_size, replace=False)
        return population[cand[np.argmin(fitness[cand])]]

    reason = "max_generations"
    gen = 0
    while gen < generations:
        if _timed_out(start, time_limit):
            reason = "timeout"
            break
        gen += 1
        children = []
        while len(children) < population_size:
            p1, p2 = select(), select()
            s, e = sorted(int(x) for x in rng.choice(SIZE, size=2, replace=False))
            c1 = _order_crossover(p1, p2, s, e)
            c2 = _order_crossover(p2, p1, s, e)
            _mutate(c1, mutation_rate, rng)
            _mutate(c2, mutation_rate, rng)
            children.extend((c1, c2))
        population = np.stack(children[:population_size])
        fitness = objective_batch(population)

        k = int(np.argmin(fitness))
        if fitness[k] < best_score:
            best, best_score = population[k].copy(), int(fitness[k])

        yield {"type": "step", "iter": gen, "score": int(fitness[k]), "best": best_score,
               "average": float(fitness.mean()), "swap": None, "cube": best}
        if best_score == 0:
            reason = "solved"
            break

    yield _done("genetic", start, initial_score, best, best_score, gen, reason,
                population_size=population_size)


SOLVERS = {
    "hill_climbing": steepest_hill_climb,
    "simulated_annealing": simulated_annealing,
    "genetic": genetic_algorithm,
}
