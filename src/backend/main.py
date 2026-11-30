"""FastAPI backend: runs the magic cube solvers and streams progress over SSE.

Run locally from the repo root:
    uvicorn src.backend.main:app --reload
"""

from __future__ import annotations

import json
import math
import os
import threading
import time
from pathlib import Path
from typing import Iterator

import numpy as np
from fastapi import Depends, FastAPI, Query
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from src.core.magic_cube import LINES, LINE_KINDS, MAGIC_NUMBER, N, objective, random_cube
from src.core.solvers import genetic_algorithm, simulated_annealing, steepest_hill_climb

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

MAX_CONCURRENT_RUNS = int(os.getenv("MAX_CONCURRENT_RUNS", "2"))
MAX_RUN_SECONDS = float(os.getenv("MAX_RUN_SECONDS", "60"))
EMIT_INTERVAL = 0.05     # seconds between progress events (~20/s)
MAX_HISTORY_POINTS = 2000  # chart points sent per run (downsampled)

_run_slots = threading.BoundedSemaphore(MAX_CONCURRENT_RUNS)

app = FastAPI(title="Magic Cube Solver", version="1.0.0")


# --------------------------------------------------------------------------- #
# Parameters (validated, with limits suitable for a free-tier server)
# --------------------------------------------------------------------------- #
class HillClimbParams(BaseModel):
    max_iterations: int = Field(1000, ge=1, le=2000)
    max_sideways: int = Field(0, ge=0, le=500)
    max_restarts: int = Field(0, ge=0, le=20)
    seed: int | None = Field(None, ge=0, le=2**32 - 1)


class AnnealingParams(BaseModel):
    initial_temperature: float = Field(1000.0, gt=0, le=1e6)
    cooling_rate: float = Field(0.99, gt=0.5, lt=1.0)
    temperature_threshold: float = Field(0.001, gt=0, le=1e3)
    stagnation_threshold: int = Field(50, ge=1, le=100_000)
    max_iterations: int = Field(200_000, ge=1, le=200_000)
    seed: int | None = Field(None, ge=0, le=2**32 - 1)


class GeneticParams(BaseModel):
    population_size: int = Field(50, ge=2, le=300)
    generations: int = Field(1000, ge=1, le=2000)
    mutation_rate: float = Field(0.05, ge=0, le=1)
    tournament_size: int = Field(20, ge=1, le=100)
    seed: int | None = Field(None, ge=0, le=2**32 - 1)


# --------------------------------------------------------------------------- #
# Streaming
# --------------------------------------------------------------------------- #
def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


def _stream(solver_events: Iterator[dict], expected_steps: int) -> Iterator[str]:
    """Throttle a solver's event stream into SSE messages.

    Progress messages carry the latest cube snapshot plus the chart points
    gathered since the previous message (downsampled to ~MAX_HISTORY_POINTS per
    run). The run slot is released when the generator finishes or is closed
    because the client disconnected.
    """
    stride = max(1, expected_steps // MAX_HISTORY_POINTS)
    try:
        last_emit = 0.0
        points: list[dict] = []
        last_step: dict | None = None
        swaps = 0

        for ev in solver_events:
            kind = ev["type"]
            if kind == "init":
                yield _sse("init", ev)
                continue
            if kind == "done":
                if last_step is not None:
                    _add_point(points, last_step)
                    yield _sse("progress", _progress(last_step, points, swaps))
                yield _sse("done", ev)
                return

            last_step = ev
            if ev.get("swap"):
                swaps += 1
            if ev["iter"] % stride == 0 or ev["iter"] == 1:
                _add_point(points, ev)

            now = time.monotonic()
            if now - last_emit >= EMIT_INTERVAL:
                _add_point(points, ev)
                yield _sse("progress", _progress(ev, points, swaps))
                points, last_emit = [], now
    finally:
        solver_events.close()
        _run_slots.release()


def _add_point(points: list[dict], ev: dict) -> None:
    if not points or points[-1]["i"] != ev["iter"]:
        points.append(_point(ev))

def _point(ev: dict) -> dict:
    p = {"i": ev["iter"], "s": ev["score"], "b": ev["best"]}
    for key, short in (("temperature", "t"), ("probability", "p"), ("average", "a")):
        if key in ev:
            p[short] = round(float(ev[key]), 6)
    return p


def _progress(ev: dict, points: list[dict], swaps: int) -> dict:
    return {
        "iter": ev["iter"],
        "score": ev["score"],
        "best": ev["best"],
        "swaps": swaps,
        "restart": ev.get("restart", False),
        "cube": np.asarray(ev["cube"]).tolist(),
        "points": points,
    }


def _run(solver, params: BaseModel, expected_steps: int) -> Iterator[str]:
    # The slot is taken lazily, when streaming starts, so it is always paired
    # with the release in _stream's ``finally``.
    if not _run_slots.acquire(blocking=False):
        yield _sse("busy", {"message": "The server is busy with other runs. Try again in a moment."})
        return
    events = solver(**params.model_dump(), time_limit=MAX_RUN_SECONDS)
    yield from _stream(events, expected_steps)


def _start(solver, params: BaseModel, expected_steps: int) -> StreamingResponse:
    return StreamingResponse(
        _run(solver, params, expected_steps),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# --------------------------------------------------------------------------- #
# API
# --------------------------------------------------------------------------- #
@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/meta")
def meta():
    return {
        "n": N,
        "magic_number": MAGIC_NUMBER,
        "lines": LINES.tolist(),
        "line_kinds": LINE_KINDS,
        "limits": {
            "max_run_seconds": MAX_RUN_SECONDS,
            "hill_climbing": HillClimbParams.model_json_schema()["properties"],
            "simulated_annealing": AnnealingParams.model_json_schema()["properties"],
            "genetic": GeneticParams.model_json_schema()["properties"],
        },
    }


@app.get("/api/random-cube")
def random_cube_endpoint(seed: int | None = Query(None, ge=0, le=2**32 - 1)):
    cube = random_cube(np.random.default_rng(seed))
    return {"cube": cube.tolist(), "score": objective(cube)}


@app.get("/api/solve/hill_climbing")
def solve_hill_climbing(p: HillClimbParams = Depends()):
    return _start(steepest_hill_climb, p, p.max_iterations * (p.max_restarts + 1))


@app.get("/api/solve/simulated_annealing")
def solve_simulated_annealing(p: AnnealingParams = Depends()):
    ratio = p.temperature_threshold / p.initial_temperature
    steps = math.log(ratio) / math.log(p.cooling_rate) if ratio < 1 else 1
    return _start(simulated_annealing, p, int(min(max(steps, 1), p.max_iterations)))


@app.get("/api/solve/genetic")
def solve_genetic(p: GeneticParams = Depends()):
    return _start(genetic_algorithm, p, p.generations)


# --------------------------------------------------------------------------- #
# Frontend
# --------------------------------------------------------------------------- #
app.mount("/static", StaticFiles(directory=FRONTEND_DIR / "static"), name="static")
# The page runs src/core in the browser (Pyodide); the worker fetches it from /py.
app.mount("/py", StaticFiles(directory=FRONTEND_DIR.parent / "core"), name="py")


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(FRONTEND_DIR / "index.html")
