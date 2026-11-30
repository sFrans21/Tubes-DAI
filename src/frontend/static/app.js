import { Cube3D, coords } from "./cube3d.js";
import { t, locale, lang, translatePage, switchLanguage } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const fmt = (n) => (n == null ? "–" : Number(n).toLocaleString(locale));

// ------------------------------------------------------------------ //
// Algorithm definitions (defaults mirror the original scripts)
// ------------------------------------------------------------------ //
const ALGOS = {
  hill_climbing: {
    desc: "Each iteration evaluates all 7,750 possible two-number swaps and takes the one that lowers the score most. Stops when no neighbour is better (local optimum).",
    iterLabel: "Iterations",
    extraLabel: "Sideways / restarts",
    params: [
      { key: "max_iterations", label: "Max iterations", value: 1000, min: 1, max: 2000, step: 1 },
      { key: "max_sideways", label: "Sideways moves (equal score)", value: 0, min: 0, max: 500, step: 1 },
      { key: "max_restarts", label: "Random restarts", value: 0, min: 0, max: 20, step: 1 },
    ],
  },
  simulated_annealing: {
    desc: "Swaps two random numbers. Worse moves can still be accepted with probability e^(−ΔE/T), and the temperature T drops every iteration (T ← T × cooling rate).",
    iterLabel: "Iterations",
    extraLabel: "Stuck in local optima",
    params: [
      { key: "initial_temperature", label: "Initial temperature T₀", value: 1000, min: 0.001, max: 1000000, step: "any" },
      { key: "cooling_rate", label: "Cooling rate", value: 0.99, min: 0.5, max: 0.99999, step: "any", help: "0.99 ≈ 1.4k iterations, 0.9995 ≈ 28k iterations" },
      { key: "temperature_threshold", label: "Minimum temperature", value: 0.001, min: 0.000001, max: 1000, step: "any" },
      { key: "stagnation_threshold", label: "Stuck threshold (iterations)", value: 50, min: 1, max: 100000, step: 1 },
    ],
  },
  genetic: {
    desc: "A population of cubes evolves: tournament selection (20 candidates), order crossover, and swap mutation. The best cube so far is shown.",
    iterLabel: "Generations",
    extraLabel: "Population average",
    params: [
      { key: "population_size", label: "Population size", value: 50, min: 2, max: 300, step: 1 },
      { key: "generations", label: "Generations", value: 1000, min: 1, max: 2000, step: 1 },
      { key: "mutation_rate", label: "Mutation rate", value: 0.05, min: 0, max: 1, step: "any" },
    ],
  },
};

const REASONS = {
  solved: "Solved!",
  local_optimum: "Local optimum",
  max_iterations: "Iteration limit",
  max_generations: "Generation limit",
  temperature: "Minimum temperature",
  timeout: "Time limit",
  stopped: "Stopped",
};

// ------------------------------------------------------------------ //
// State
// ------------------------------------------------------------------ //
let META = null;
let CELL_LINES = [];       // for each cell: indices of lines through it
let algo = "hill_climbing";
let cube = [];
let colorMode = "heat";
let runStart = 0;
let timer = null;
let running = false;

// ------------------------------------------------------------------ //
// Theme
// ------------------------------------------------------------------ //
const root = document.documentElement;
try {
  const saved = localStorage.getItem("theme");
  if (saved) root.dataset.theme = saved;
} catch {}
$("theme-toggle").addEventListener("click", () => {
  const dark = root.dataset.theme
    ? root.dataset.theme === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  refreshChartTheme();
});
const cssVar = (name) => getComputedStyle(root).getPropertyValue(name).trim();

// ------------------------------------------------------------------ //
// Cube maths (client side, for colouring and sums)
// ------------------------------------------------------------------ //
function lineSums(values) {
  return META.lines.map((line) => line.reduce((s, c) => s + values[c], 0));
}

function cellColors(values, sums) {
  const M = META.magic_number;
  return values.map((v, c) => {
    // comma syntax: THREE.Color only parses hsl(h, s%, l%)
    if (colorMode === "value") return `hsl(${Math.round(215 - (v / 125) * 215)}, 60%, 62%)`;
    let err = 0;
    for (const l of CELL_LINES[c]) err = Math.max(err, Math.abs(sums[l] - M));
    if (err === 0) return "hsl(165, 45%, 70%)";
    // pale grey → cobalt as the worst line through this cell drifts from 315
    const t = Math.min(err / 150, 1);
    return `hsl(${Math.round(220 + 8 * t)}, ${Math.round(25 + 47 * t)}%, ${Math.round(90 - 32 * t)}%)`;
  });
}

// ------------------------------------------------------------------ //
// 3D view + tooltip
// ------------------------------------------------------------------ //
const viewerEl = $("cube3d");
const tooltip = $("tooltip");
const cube3d = new Cube3D(viewerEl, { onHover: showTooltip });

function showTooltip(hit) {
  if (!hit || !cube.length) { tooltip.hidden = true; return; }
  const { k, j, i } = coords(hit.idx);
  const sums = lineSums(cube);
  const M = META.magic_number;
  const parts = CELL_LINES[hit.idx].map((l) => {
    const kind = META.line_kinds[l].replace("plane-diagonal", "plane diag.").replace("space-diagonal", "space diag.")
      ;
    return `<span class="${sums[l] === M ? "ok" : ""}">${t(kind)}: ${sums[l]}</span>`;
  });
  tooltip.innerHTML = `<b>${cube[hit.idx]}</b> · ${t("layer {0}, row {1}, column {2}", k + 1, j + 1, i + 1)}<br>${parts.join("<br>")}`;
  tooltip.hidden = false;
  const x = viewerEl.offsetLeft + hit.x + 14;
  const y = viewerEl.offsetTop + hit.y + 14;
  const maxX = viewerEl.offsetLeft + viewerEl.clientWidth - tooltip.offsetWidth - 4;
  tooltip.style.left = `${Math.min(x, maxX)}px`;
  tooltip.style.top = `${y}px`;
}

$("explode").addEventListener("input", (e) => cube3d.setExplode(Number(e.target.value)));
$("layer-focus").addEventListener("change", (e) => cube3d.setFocus(Number(e.target.value)));
$("autorotate").addEventListener("change", (e) => cube3d.setAutoRotate(e.target.checked));
$("color-mode").addEventListener("change", (e) => { colorMode = e.target.value; render(cube, { flash: false }); });

// ------------------------------------------------------------------ //
// Layer grids
// ------------------------------------------------------------------ //
const gridCells = [];
const gridRowSums = [];
const gridColSums = [];
(function buildGrids() {
  const wrap = $("layer-grids");
  for (let k = 0; k < 5; k++) {
    const layer = document.createElement("div");
    layer.className = "layer";
    layer.innerHTML = `<h3>${t("Layer {0}", k + 1)}${k === 0 ? t(" (bottom)") : k === 4 ? t(" (top)") : ""}</h3>`;
    const grid = document.createElement("div");
    grid.className = "grid";
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 5; i++) {
        const d = document.createElement("div");
        d.className = "cell";
        gridCells[25 * k + 5 * j + i] = d;
        grid.appendChild(d);
      }
      const s = document.createElement("div");
      s.className = "sum";
      gridRowSums[5 * k + j] = s;
      grid.appendChild(s);
    }
    for (let i = 0; i < 5; i++) {
      const s = document.createElement("div");
      s.className = "sum";
      gridColSums[5 * k + i] = s;
      grid.appendChild(s);
    }
    grid.appendChild(document.createElement("div"));
    layer.appendChild(grid);
    wrap.appendChild(layer);
  }
})();

function renderGrids(values, colors, prev) {
  const M = META.magic_number;
  values.forEach((v, c) => {
    const el = gridCells[c];
    if (el.textContent !== String(v)) {
      el.textContent = v;
      if (prev.length) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
    }
    el.style.backgroundColor = colors[c];
  });
  for (let k = 0; k < 5; k++) {
    for (let t = 0; t < 5; t++) {
      let r = 0, col = 0;
      for (let u = 0; u < 5; u++) { r += values[25 * k + 5 * t + u]; col += values[25 * k + 5 * u + t]; }
      setSum(gridRowSums[5 * k + t], r, M);
      setSum(gridColSums[5 * k + t], col, M);
    }
  }
}
function setSum(el, v, M) { el.textContent = v; el.classList.toggle("ok", v === M); }

function render(values, { flash = true } = {}) {
  if (!values.length) return;
  const prev = cube;
  cube = values.slice();
  const sums = lineSums(values);
  const colors = cellColors(values, sums);
  cube3d.update(values, colors, { flash });
  renderGrids(values, colors, flash ? prev : []);
  const solved = sums.filter((s) => s === META.magic_number).length;
  $("s-lines").textContent = `${solved} / ${sums.length}`;
}

// ------------------------------------------------------------------ //
// Charts
// ------------------------------------------------------------------ //
const chartOpts = (yTitle, extra = {}) => ({
  animation: false,
  responsive: true,
  maintainAspectRatio: false,
  parsing: false,
  normalized: true,
  interaction: { mode: "nearest", axis: "x", intersect: false },
  plugins: { legend: { labels: { boxWidth: 12 } } },
  scales: {
    x: { type: "linear", title: { display: true, text: t("Iterations") } },
    y: { title: { display: true, text: yTitle } },
    ...extra,
  },
  elements: { point: { radius: 0 }, line: { borderWidth: 2, tension: 0 } },
});

const scoreChart = new Chart($("chart-score"), {
  type: "line",
  data: {
    datasets: [
      { label: t("Current score"), data: [] },
      { label: t("Best score"), data: [] },
      { label: t("Population average"), data: [], hidden: true },
    ],
  },
  options: chartOpts(t("Objective (lower is better)")),
});

const probChart = new Chart($("chart-prob"), {
  type: "line",
  data: {
    datasets: [
      { label: t("Acceptance probability e^(−ΔE/T)"), data: [], yAxisID: "y" },
      { label: t("Temperature T"), data: [], yAxisID: "y1" },
    ],
  },
  options: chartOpts(t("Probability"), {
    y: { min: 0, max: 1, title: { display: true, text: t("Probability") } },
    y1: { type: "logarithmic", position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: t("Temperature") } },
  }),
});

function refreshChartTheme() {
  const text = cssVar("--muted"), grid = cssVar("--border");
  const palette = [cssVar("--muted"), cssVar("--accent"), cssVar("--good")];
  for (const ch of [scoreChart, probChart]) {
    Chart.defaults.color = text;
    for (const s of Object.values(ch.options.scales)) {
      s.ticks = { ...(s.ticks || {}), color: text };
      s.grid = { ...(s.grid || {}), color: grid };
      if (s.title) s.title.color = text;
    }
    ch.options.plugins.legend.labels.color = text;
    ch.data.datasets.forEach((d, i) => { d.borderColor = palette[i]; d.backgroundColor = palette[i]; });
    ch.update("none");
  }
  probChart.data.datasets[0].borderWidth = 1;
}
refreshChartTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", refreshChartTheme);

function resetCharts() {
  for (const ch of [scoreChart, probChart]) ch.data.datasets.forEach((d) => (d.data = []));
  const isGA = algo === "genetic";
  scoreChart.data.datasets[2].hidden = !isGA;
  scoreChart.data.datasets[0].label = isGA ? t("Best in generation") : t("Current score");
  scoreChart.options.scales.x.title.text = t(ALGOS[algo].iterLabel);
  $("chart-prob-box").hidden = algo !== "simulated_annealing";
  scoreChart.update("none");
  probChart.update("none");
}

function addPoints(points) {
  const [cur, best, avg] = scoreChart.data.datasets;
  const [prob, temp] = probChart.data.datasets;
  for (const p of points) {
    cur.data.push({ x: p.i, y: p.s });
    best.data.push({ x: p.i, y: p.b });
    if (p.a != null) avg.data.push({ x: p.i, y: p.a });
    if (p.p != null) prob.data.push({ x: p.i, y: p.p });
    if (p.t != null) temp.data.push({ x: p.i, y: p.t });
  }
}

// ------------------------------------------------------------------ //
// Controls
// ------------------------------------------------------------------ //
function buildParams() {
  const form = $("params");
  form.innerHTML = "";
  for (const p of ALGOS[algo].params) {
    const label = document.createElement("label");
    label.className = "field";
    label.innerHTML = `<span>${t(p.label)}${p.help ? ` <small>· ${t(p.help)}</small>` : ""}</span>`;
    const input = document.createElement("input");
    Object.assign(input, { type: "number", name: p.key, value: p.value, min: p.min, max: p.max, step: p.step, required: true });
    label.appendChild(input);
    form.appendChild(label);
  }
  $("algo-desc").textContent = t(ALGOS[algo].desc);
  $("s-iter-label").textContent = t(ALGOS[algo].iterLabel);
  $("s-extra-label").textContent = t(ALGOS[algo].extraLabel);
}

document.querySelectorAll("#algo-tabs button").forEach((btn) =>
  btn.addEventListener("click", () => {
    if (running) return;
    document.querySelectorAll("#algo-tabs button").forEach((b) => b.classList.toggle("active", b === btn));
    algo = btn.dataset.algo;
    buildParams();
    resetCharts();
  })
);
$("params").addEventListener("submit", (e) => { e.preventDefault(); start(); });

function setStatus(text, kind = "") {
  const el = $("status");
  el.textContent = text;
  el.className = `status ${kind}`;
}

function setRunning(on) {
  running = on;
  $("run").disabled = on;
  $("shuffle").disabled = on;
  $("lang-toggle").disabled = on;
  $("stop").disabled = !on;
  document.querySelectorAll("#algo-tabs button, #params input, #seed").forEach((el) => (el.disabled = on));
  clearInterval(timer);
  if (on) {
    runStart = performance.now();
    timer = setInterval(() => ($("s-time").textContent = `${((performance.now() - runStart) / 1000).toFixed(1)} s`), 100);
  }
}

function resetStats() {
  for (const id of ["s-initial", "s-current", "s-best", "s-iter", "s-time", "s-extra", "s-reason"]) $(id).textContent = "–";
}

function readSeed() {
  const raw = $("seed").value.trim();
  if (raw !== "") return Number(raw);
  const s = Math.floor(Math.random() * 2 ** 31);
  return s;
}


// ------------------------------------------------------------------ //
// Python solvers run in a Web Worker (Pyodide), no server needed
// ------------------------------------------------------------------ //
const worker = new Worker("static/solver-worker.js");
let runId = 0;        // id of the run whose messages we still show
let readyResolve;
const workerReady = new Promise((r) => (readyResolve = r));
let randomResolve = null;

function shuffle() {
  const seed = Math.floor(Math.random() * 2 ** 31);
  $("seed").value = seed;
  return new Promise((resolve) => {
    randomResolve = (data) => {
      resetStats();
      resetCharts();
      $("s-initial").textContent = fmt(data.score);
      $("s-current").textContent = fmt(data.score);
      render(data.cube, { flash: false });
      setStatus(t("New random cube (seed {0}). Press Run.", seed));
      resolve();
    };
    worker.postMessage({ cmd: "random", seed });
  });
}
$("shuffle").addEventListener("click", shuffle);

function start() {
  const form = $("params");
  if (!form.reportValidity()) return;
  const params = {};
  for (const p of ALGOS[algo].params) {
    const v = form.elements[p.key].value;
    params[p.key] = p.step === 1 ? parseInt(v, 10) : parseFloat(v);
  }
  params.seed = readSeed();
  $("seed").value = params.seed;

  resetStats();
  resetCharts();
  setRunning(true);
  setStatus(t("Running…"));
  worker.postMessage({ cmd: "solve", run: ++runId, algo, params });
}

function onInit(d) {
  $("s-initial").textContent = fmt(d.score);
  $("s-current").textContent = fmt(d.score);
  $("s-best").textContent = fmt(d.score);
  render(d.cube, { flash: false });
}

function onProgress(d) {
  addPoints(d.points);
  scoreChart.update("none");
  if (algo === "simulated_annealing") probChart.update("none");
  $("s-current").textContent = fmt(d.score);
  $("s-best").textContent = fmt(d.best);
  $("s-iter").textContent = fmt(d.iter);
  if (algo === "genetic") {
    const last = d.points[d.points.length - 1];
    if (last?.a != null) $("s-extra").textContent = fmt(Math.round(last.a));
  } else if (algo === "simulated_annealing") {
    // stuck count arrives with "done"; show accepted swaps meanwhile
    $("s-extra").textContent = t("{0} swaps", fmt(d.swaps));
  }
  render(d.cube, { flash: !d.restart });
}

function onDone(d) {
  setRunning(false);
  render(d.cube, { flash: false });
  $("s-best").textContent = fmt(d.final_score);
  $("s-iter").textContent = fmt(d.iterations);
  $("s-time").textContent = `${d.duration.toFixed(2)} s`;
  $("s-reason").textContent = t(REASONS[d.reason] || d.reason);
  if (algo === "simulated_annealing") $("s-extra").textContent = fmt(d.stuck_count);
  if (algo === "hill_climbing") $("s-extra").textContent = `${d.sideways_moves} / ${d.restarts}`;
  const pct = (d.initial_score ? 100 * (1 - d.final_score / d.initial_score) : 0)
    .toLocaleString(locale, { maximumFractionDigits: 1 });
  setStatus(
    d.reason === "solved"
      ? t("Found a perfect magic cube!")
      : t("Done: score down {0}% ({1} → {2}). Showing the best cube.", pct, fmt(d.initial_score), fmt(d.final_score)),
    "ok"
  );
}

worker.onmessage = ({ data: d }) => {
  if (d.type === "ready") return readyResolve(d.meta);
  if (d.type === "random") return randomResolve?.(d);
  if (d.type === "error" && d.run == null) {
    return setStatus(t("Could not load Python in this browser.") + ` (${d.message})`, "error");
  }
  if (d.run !== runId || !running) return; // stale message from a stopped run
  if (d.type === "init") onInit(d);
  else if (d.type === "progress") onProgress(d);
  else if (d.type === "done") onDone(d);
  else if (d.type === "error") {
    setRunning(false);
    setStatus(d.message, "error");
  }
};

function stop() {
  if (!running) return;
  worker.postMessage({ cmd: "stop" });
  setRunning(false);
  $("s-reason").textContent = t(REASONS.stopped);
  setStatus(t("Stopped. Showing the last state."));
}

$("run").addEventListener("click", start);
$("stop").addEventListener("click", stop);

// ------------------------------------------------------------------ //
// Boot
// ------------------------------------------------------------------ //
(async function boot() {
  translatePage();
  $("lang-toggle").dataset.lang = lang;
  $("lang-toggle").addEventListener("click", switchLanguage);
  buildParams();
  resetCharts();
  $("run").disabled = $("shuffle").disabled = true;
  setStatus(t("Loading Python… (the first visit downloads ~15 MB)"));
  META = await workerReady;
  CELL_LINES = Array.from({ length: 125 }, () => []);
  META.lines.forEach((line, l) => line.forEach((c) => CELL_LINES[c].push(l)));
  await shuffle();
  $("run").disabled = $("shuffle").disabled = false;
})();
