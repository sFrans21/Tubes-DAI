# Tubes-DAI

Implementation of machine learning algorithms to find the optimal configuration of a **5×5×5 Magic Cube**.

## Table of Contents
- [Brief Description](#brief-description)
- [Setup and Run Instructions](#setup-and-run-instructions)
- [Task Distribution](#task-distribution)

## Brief Description
The main component of this repository is the **`src`** directory. This folder contains all code implementations of the algorithms used in this project.

- The **`cube`** directory contains the implementation of the Magic Cube structure.
- The **`algorithms`** directory contains the implementations of the three algorithms used in this project:
  - Simulated Annealing
  - Steepest Ascent Hill-Climbing
  - Genetic Algorithm

These algorithms are used to search for the best configuration of a **5×5×5 Magic Cube**.

## Web App (live solver + 3D visualisation)

The `src/backend` + `src/frontend` folders contain a website where anyone can pick an
algorithm, tune its parameters and watch it solve the cube live: a rotatable 3D cube
coloured by line error, the five layers as grids with row/column sums, and live charts
of the objective (plus acceptance probability/temperature for SA and population average for GA).

- `src/core/magic_cube.py`: the 109 lines (25 rows, 25 columns, 25 pillars, 30 plane diagonals, 4 space diagonals) and a vectorised/incremental objective function.
- `src/core/solvers.py`: Steepest-Ascent Hill-Climbing, Simulated Annealing and the Genetic Algorithm as generators that stream progress.
- `src/backend/main.py`: FastAPI app; `GET /api/solve/{hill_climbing|simulated_annealing|genetic}` streams progress with Server-Sent Events.

### Run locally

```bash
python -m venv .venv
```

```bash
.venv/Scripts/activate    # Windows; use `source .venv/bin/activate` on macOS/Linux
```

```bash
pip install -r requirements-dev.txt
```

```bash
uvicorn src.backend.main:app --reload
```

Open http://localhost:8000. Run the tests with `pytest`.

### Deploy to Render (free)

1. Push this repository to GitHub.
2. In the Render dashboard choose **New → Blueprint** and select the repository. Render reads `render.yaml` and builds the `Dockerfile`.
3. When the build finishes, the site is live at `https://<service-name>.onrender.com`.

Free instances sleep after ~15 minutes without traffic, so the first request can take ~30–60 s.
Each run is limited to 60 s and 2 simultaneous runs (`MAX_RUN_SECONDS`, `MAX_CONCURRENT_RUNS` in `render.yaml`).
Any other Docker host works too: `docker build -t magic-cube . && docker run -p 8000:8000 magic-cube`.

## Setup and Run Instructions (CLI scripts)

1. Clone this repository to your computer manually, or open a terminal/command prompt and run:

```bash
git clone https://github.com/sFrans21/Tubes-DAI.git
```

2. Navigate to the cloned project directory.

3. Move to the **`algorithms`** folder.

4. Run each algorithm using the following command:

```bash
python [algorithm_filename].py
```

Example:

```bash
python genetic.py
```

## Task Distribution

| Team Member | Responsibilities |
|-------------|------------------|
| **Hanan Fitra Salam / 18222133** | Implementation of the **Simulated Annealing plotting component**; Report: Experimental results of Simulated Annealing; Conclusion and recommendations |
| **Salsabila Azzahra / 18222139** | Implementation of the **Simulated Annealing algorithm process**; Report: Explanation of the Simulated Annealing implementation |
| **Samuel Franciscus T.H / 18222131** | Implementation of **genetic.py** and **gencube.py** (Magic Cube for Genetic Algorithm); Report: Objective function selection; Explanation of the Genetic Algorithm; Experimental results and analysis of the Genetic Algorithm; README.md |
| **M. Reffy Haykal / 18222103** | Implementation of **Magiccube.py** (for Steepest Ascent Hill-Climbing and Simulated Annealing), **SteepestHillClimb.py**, and **visual.py**; Report: Explanation of the Magic Cube implementation; Explanation of the Steepest Ascent Hill-Climbing implementation |
