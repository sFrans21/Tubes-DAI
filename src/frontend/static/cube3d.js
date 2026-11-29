// 3D view of the 5x5x5 magic cube: 125 numbered blocks, orbit controls,
// layer explode/focus, heat colouring and swap highlights.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const N = 5;
const SIZE = N * N * N;

// flat index = 25*k + 5*j + i  (k = layer from the bottom, j = row, i = column)
export const coords = (idx) => ({ k: Math.floor(idx / 25), j: Math.floor(idx / 5) % 5, i: idx % 5 });

function makeLabelTexture(value) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(0,0,0,0.18)";
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  g.fillStyle = "#1c1b19";
  g.font = `500 ${String(value).length > 2 ? 46 : 58}px 'IBM Plex Mono', monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(value), 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class Cube3D {
  constructor(container, { onHover } = {}) {
    this.container = container;
    this.onHover = onHover;
    this.values = new Array(SIZE).fill(0);
    this.colors = new Array(SIZE).fill("#888");
    this.explode = 0.6;
    this.focus = -1;
    this.flashUntil = new Float64Array(SIZE);
    this.textures = new Map();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
    this.camera.position.set(7.5, 6.5, 9);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.8;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 40;

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const dir = new THREE.DirectionalLight(0xffffff, 1.4);
    dir.position.set(6, 12, 8);
    this.scene.add(dir);

    const geo = new THREE.BoxGeometry(0.88, 0.88, 0.88);
    this.meshes = [];
    for (let idx = 0; idx < SIZE; idx++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.55, metalness: 0.05, transparent: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.idx = idx;
      this.meshes.push(mesh);
      this.scene.add(mesh);
    }
    this.layout();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.renderer.domElement.addEventListener("pointermove", (e) => this.handleHover(e));
    this.renderer.domElement.addEventListener("pointerleave", () => this.onHover?.(null));

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  texture(value) {
    if (!this.textures.has(value)) this.textures.set(value, makeLabelTexture(value));
    return this.textures.get(value);
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  layout() {
    const gapXZ = 1 + this.explode * 0.35;
    const gapY = 1 + this.explode;
    for (const mesh of this.meshes) {
      const { k, j, i } = coords(mesh.userData.idx);
      mesh.userData.target = new THREE.Vector3((i - 2) * gapXZ, (k - 2) * gapY, (j - 2) * gapXZ);
    }
  }

  setExplode(v) { this.explode = v; this.layout(); }
  setFocus(layer) { this.focus = layer; this.applyColors(); }
  setAutoRotate(on) { this.controls.autoRotate = on; }

  /** values: array of 125 numbers; colors: array of 125 CSS colours. */
  update(values, colors, { flash = true } = {}) {
    const now = performance.now();
    for (let idx = 0; idx < SIZE; idx++) {
      if (this.values[idx] !== values[idx]) {
        if (flash && this.values[idx] !== 0) this.flashUntil[idx] = now + 650;
        this.values[idx] = values[idx];
        const mat = this.meshes[idx].material;
        mat.map = this.texture(values[idx]);
        mat.needsUpdate = true;
      }
    }
    this.colors = colors;
    this.applyColors();
  }

  applyColors() {
    for (let idx = 0; idx < SIZE; idx++) {
      const mat = this.meshes[idx].material;
      mat.color.set(this.colors[idx]);
      const dim = this.focus >= 0 && coords(idx).k !== this.focus;
      mat.opacity = dim ? 0.08 : 1;
      mat.depthWrite = !dim;
    }
  }

  tick() {
    const now = performance.now();
    for (let idx = 0; idx < SIZE; idx++) {
      const mesh = this.meshes[idx];
      mesh.position.lerp(mesh.userData.target, 0.15);
      const left = this.flashUntil[idx] - now;
      const mat = mesh.material;
      if (left > 0) {
        const t = left / 650;
        mat.emissive.setRGB(0.95 * t, 0.7 * t, 0.15 * t);
        mesh.scale.setScalar(1 + 0.22 * t);
      } else if (mesh.scale.x !== 1) {
        mat.emissive.setRGB(0, 0, 0);
        mesh.scale.setScalar(1);
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  handleHover(e) {
    if (!this.onHover) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const visible = this.meshes.filter((m) => m.material.opacity > 0.5);
    const hit = this.raycaster.intersectObjects(visible, false)[0];
    this.onHover(hit ? { idx: hit.object.userData.idx, x: e.clientX - rect.left, y: e.clientY - rect.top } : null);
  }
}
