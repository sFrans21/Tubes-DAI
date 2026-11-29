// English is the source language; ID holds the Indonesian translations.
// Unknown strings fall back to English.
const ID = {
  // static page
  "Magic Cube 5×5×5": "Magic Cube 5×5×5",
  "Arrange the numbers 1–125 so every row, column, pillar and diagonal sums to":
    "Susun angka 1–125 supaya setiap baris, kolom, tiang, dan diagonal berjumlah",
  Algorithm: "Algoritma",
  Seed: "Seed",
  "(empty = random)": "(kosong = acak)",
  random: "acak",
  Run: "Jalankan",
  Stop: "Stop",
  Shuffle: "Acak ulang",
  "Generate a new random cube": "Buat kubus acak baru",
  "Ready.": "Siap.",
  Spread: "Renggang",
  Layer: "Layer",
  All: "Semua",
  "1 (bottom)": "1 (bawah)",
  "5 (top)": "5 (atas)",
  Color: "Warna",
  "Line error": "Error garis",
  Value: "Nilai angka",
  Rotate: "Putar",
  "hits 315": "sesuai 315",
  "far from 315": "jauh dari 315",
  "Initial score": "Skor awal",
  "Current score": "Skor sekarang",
  "Best score": "Skor terbaik",
  "Lines = 315": "Garis = 315",
  Iterations: "Iterasi",
  Duration: "Durasi",
  "Accepted swaps": "Swap diterima",
  Result: "Hasil",
  Layers: "Isi tiap layer",
  "(row sums on the right, column sums below)": "(jumlah baris di kanan, jumlah kolom di bawah)",
  "Toggle light/dark theme": "Ganti tema terang/gelap",
  "Switch language": "Ganti bahasa",
  // algorithms
  "Each iteration evaluates all 7,750 possible two-number swaps and takes the one that lowers the score most. Stops when no neighbour is better (local optimum).":
    "Setiap iterasi mengevaluasi semua 7.750 kemungkinan tukar dua angka dan memilih yang paling menurunkan skor. Berhenti saat tidak ada tetangga yang lebih baik (local optimum).",
  "Swaps two random numbers. Worse moves can still be accepted with probability e^(−ΔE/T), and the temperature T drops every iteration (T ← T × cooling rate).":
    "Menukar dua angka acak. Langkah yang lebih buruk tetap bisa diterima dengan peluang e^(−ΔE/T), dan suhu T turun tiap iterasi (T ← T × cooling rate).",
  "A population of cubes evolves: tournament selection (20 candidates), order crossover, and swap mutation. The best cube so far is shown.":
    "Populasi kubus berevolusi: tournament selection (20 kandidat), order crossover, dan mutasi berupa tukar posisi angka. Ditampilkan kubus terbaik sejauh ini.",
  Generations: "Generasi",
  "Sideways / restarts": "Sideways / restart",
  "Stuck in local optima": "Stuck di local optima",
  "Population average": "Rata-rata populasi",
  "Max iterations": "Maks. iterasi",
  "Sideways moves (equal score)": "Sideways move (skor sama)",
  "Random restarts": "Random restart",
  "Initial temperature T₀": "Suhu awal T₀",
  "0.99 ≈ 1.4k iterations, 0.9995 ≈ 28k iterations": "0.99 ≈ 1,4 rb iterasi, 0.9995 ≈ 28 rb iterasi",
  "Minimum temperature": "Suhu minimum",
  "Stuck threshold (iterations)": "Ambang stuck (iterasi)",
  "Population size": "Jumlah populasi",
  // results
  "Solved!": "Terpecahkan!",
  "Local optimum": "Local optimum",
  "Iteration limit": "Batas iterasi",
  "Generation limit": "Batas generasi",
  "Time limit": "Batas waktu",
  Stopped: "Dihentikan",
  // tooltip / grids / charts
  row: "baris",
  column: "kolom",
  pillar: "tiang",
  "plane diag.": "diag. bidang",
  "space diag.": "diag. ruang",
  "layer {0}, row {1}, column {2}": "layer {0}, baris {1}, kolom {2}",
  "Layer {0}": "Layer {0}",
  " (bottom)": " (bawah)",
  " (top)": " (atas)",
  "Objective (lower is better)": "Objective (lebih kecil lebih baik)",
  "Best in generation": "Terbaik di generasi",
  "Acceptance probability e^(−ΔE/T)": "Peluang terima e^(−ΔE/T)",
  "Temperature T": "Suhu T",
  Probability: "Peluang",
  Temperature: "Suhu",
  // status
  "New random cube (seed {0}). Press Run.": "Kubus acak baru (seed {0}). Tekan Jalankan.",
  "Could not reach the server.": "Gagal menghubungi server.",
  "Connecting… (the free server can take ~30 s to wake up)":
    "Menghubungkan… (server gratis bisa butuh ±30 detik untuk bangun)",
  "Running…": "Berjalan…",
  "{0} swaps": "{0} swap",
  "Found a perfect magic cube!": "Kubus ajaib sempurna ditemukan!",
  "Done: score down {0}% ({1} → {2}). Showing the best cube.":
    "Selesai: skor turun {0}% ({1} → {2}). Menampilkan kubus terbaik.",
  "The server is busy with other runs. Try again in a moment.":
    "Server sedang sibuk menjalankan solver lain. Coba lagi sebentar.",
  "Lost connection to the server, or invalid parameters.": "Koneksi ke server terputus atau parameter tidak valid.",
  "Stopped. Showing the last state.": "Dihentikan. Menampilkan state terakhir.",
  "Could not load data from the server.": "Tidak bisa memuat data dari server.",
};

let saved = null;
try { saved = localStorage.getItem("lang"); } catch {}
export const lang = saved === "id" ? "id" : "en";
export const locale = lang === "id" ? "id-ID" : "en-US";

export function t(text, ...args) {
  const s = (lang === "id" && ID[text]) || text;
  return s.replace(/\{(\d)\}/g, (_, i) => args[i]);
}

/** Translate the static page: text nodes plus placeholder/title/aria-label. */
export function translatePage() {
  document.documentElement.lang = lang;
  if (lang === "en") return;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const key = n.nodeValue.trim();
    if (key && ID[key]) n.nodeValue = n.nodeValue.replace(key, ID[key]);
  }
  for (const attr of ["placeholder", "title", "aria-label"]) {
    document.querySelectorAll(`[${attr}]`).forEach((el) => {
      const v = el.getAttribute(attr);
      if (ID[v]) el.setAttribute(attr, ID[v]);
    });
  }
}

export function switchLanguage() {
  try { localStorage.setItem("lang", lang === "id" ? "en" : "id"); } catch {}
  location.reload(); // shortcut: reload re-renders everything; drops a run in progress
}
