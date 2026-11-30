import json

from fastapi.testclient import TestClient

from src.backend.main import app

client = TestClient(app)


def parse_sse(text):
    events = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((lines["event"], json.loads(lines["data"])))
    return events


def test_health_and_meta():
    assert client.get("/api/health").json() == {"status": "ok"}
    meta = client.get("/api/meta").json()
    assert meta["magic_number"] == 315 and len(meta["lines"]) == 109


def test_index_served():
    res = client.get("/")
    assert res.status_code == 200 and "Magic Cube Solver" in res.text
    assert client.get("/static/app.js").status_code == 200
    assert client.get("/static/solver-worker.js").status_code == 200
    assert "def steepest_hill_climb" in client.get("/py/solvers.py").text


def test_solve_streams_init_progress_done():
    res = client.get("/api/solve/genetic", params={"population_size": 10, "generations": 15, "seed": 3})
    assert res.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(res.text)
    kinds = [k for k, _ in events]
    assert kinds[0] == "init" and kinds[-1] == "done" and "progress" in kinds
    done = events[-1][1]
    assert done["iterations"] == 15 and sorted(done["cube"]) == list(range(1, 126))


def test_invalid_params_rejected():
    assert client.get("/api/solve/genetic", params={"population_size": 100000}).status_code == 422
    assert client.get("/api/solve/simulated_annealing", params={"cooling_rate": 1.5}).status_code == 422
