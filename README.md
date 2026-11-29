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

### Deploy to Hugging Face Spaces (free, no credit card)

1. Create an account at https://huggingface.co, then **New Space** → SDK **Docker** → template **Blank** → hardware **CPU basic (free)** → **Public**.
2. Create an access token with **Write** permission at https://huggingface.co/settings/tokens.
3. From the repo root, run (Git Bash on Windows):

   ```bash
   bash scripts/deploy_hf.sh <hf-username>/<space-name>
   ```

   When git asks, enter your HF username and paste the token as the password.
4. The Space builds the `Dockerfile`; when it shows **Running**, the site is live at `https://<hf-username>-<space-name>.hf.space`.

Re-run the script after every change you want to publish. Free Spaces sleep after ~48 h without visitors and wake on the next visit.
Each run is limited to 60 s and 2 simultaneous runs (`MAX_RUN_SECONDS`, `MAX_CONCURRENT_RUNS` environment variables; set them under the Space's **Settings → Variables**).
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
