// Runs the Python solvers (src/core) in the browser with Pyodide, off the main thread.
// Messages in:  {cmd: "random", seed} | {cmd: "solve", run, algo, params} | {cmd: "stop"}
// Messages out: {type: "ready", meta} | {type: "random", cube, score}
//               | {type: "init"|"progress"|"done", run, ...} | {type: "error", run?, message}
importScripts("https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js");

// Same throttling as the FastAPI backend's SSE stream, but async so a "stop"
// message can be handled between progress updates.
const RUNNER = `
import asyncio, json, math, time
import numpy as np
from core.magic_cube import LINES, LINE_KINDS, MAGIC_NUMBER, N, objective, random_cube
from core.solvers import SOLVERS

EMIT_INTERVAL = 0.05
MAX_HISTORY_POINTS = 2000
current_run = None

def meta():
    return json.dumps({"n": N, "magic_number": MAGIC_NUMBER,
                       "lines": LINES.tolist(), "line_kinds": LINE_KINDS})

def random_cube_json(seed):
    cube = random_cube(np.random.default_rng(seed))
    return json.dumps({"cube": cube.tolist(), "score": objective(cube)})

def stop():
    global current_run
    current_run = None

def expected_steps(algo, p):
    if algo == "hill_climbing":
        return p["max_iterations"] * (p["max_restarts"] + 1)
    if algo == "genetic":
        return p["generations"]
    ratio = p["temperature_threshold"] / p["initial_temperature"]
    steps = math.log(ratio) / math.log(p["cooling_rate"]) if ratio < 1 else 1
    return int(min(max(steps, 1), 200_000))

def _point(ev):
    p = {"i": ev["iter"], "s": ev["score"], "b": ev["best"]}
    for key, short in (("temperature", "t"), ("probability", "p"), ("average", "a")):
        if key in ev:
            p[short] = round(float(ev[key]), 6)
    return p

def _add(points, ev):
    if not points or points[-1]["i"] != ev["iter"]:
        points.append(_point(ev))

def _progress(ev, points, swaps):
    return {"type": "progress", "iter": ev["iter"], "score": ev["score"], "best": ev["best"],
            "swaps": swaps, "restart": ev.get("restart", False),
            "cube": np.asarray(ev["cube"]).tolist(), "points": points}

async def run(algo, params_json, run_id, emit):
    global current_run
    current_run = run_id
    params = json.loads(params_json)
    stride = max(1, expected_steps(algo, params) // MAX_HISTORY_POINTS)
    gen = SOLVERS[algo](**params)
    last_emit, points, last, swaps = 0.0, [], None, 0
    try:
        for ev in gen:
            if ev["type"] == "init":
                emit(json.dumps(ev))
                continue
            if ev["type"] == "done":
                if last is not None:
                    _add(points, last)
                    emit(json.dumps(_progress(last, points, swaps)))
                emit(json.dumps(ev))
                return
            last = ev
            if ev.get("swap"):
                swaps += 1
            if ev["iter"] % stride == 0 or ev["iter"] == 1:
                _add(points, ev)
            now = time.monotonic()
            if now - last_emit >= EMIT_INTERVAL:
                _add(points, ev)
                emit(json.dumps(_progress(ev, points, swaps)))
                points, last_emit = [], now
                await asyncio.sleep(0)  # let the worker receive "stop"
                if current_run != run_id:
                    return
    finally:
        gen.close()
`;

const ready = (async () => {
  const py = await loadPyodide();
  await py.loadPackage("numpy");
  py.FS.mkdirTree("/home/pyodide/core");
  for (const name of ["__init__.py", "magic_cube.py", "solvers.py"]) {
    const res = await fetch(new URL(`../py/${name}`, self.location.href));
    if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
    py.FS.writeFile(`/home/pyodide/core/${name}`, await res.text());
  }
  py.FS.writeFile("/home/pyodide/runner.py", RUNNER);
  py.runPython("import sys; sys.path.insert(0, '/home/pyodide')");
  return { py, runner: py.pyimport("runner") };
})();

ready.then(
  ({ runner }) => postMessage({ type: "ready", meta: JSON.parse(runner.meta()) }),
  (err) => postMessage({ type: "error", message: String(err) })
);

onmessage = async ({ data }) => {
  const { py, runner } = await ready;
  if (data.cmd === "random") {
    postMessage({ type: "random", ...JSON.parse(runner.random_cube_json(data.seed)) });
  } else if (data.cmd === "stop") {
    runner.stop();
  } else if (data.cmd === "solve") {
    const emit = (json) => postMessage({ ...JSON.parse(json), run: data.run });
    try {
      await runner.run(data.algo, JSON.stringify(data.params), data.run, emit);
    } catch (err) {
      postMessage({ type: "error", run: data.run, message: String(err) });
    }
  }
};
